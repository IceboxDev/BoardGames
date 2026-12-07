/**
 * Duet's calibrated pick rule (bench arm `fit`, `GuessProfile.duetPick`):
 * whether the guesser touches the next listed word, decided by expected
 * value instead of a hand-set confidence floor.
 *
 * Two logistic models, fitted offline by `scripts/codenames-duet-calibrate.ts`
 * on replayed bench games, give a listed word's chance of being the partner's
 * agent and of being their assassin from what the guesser knows at that
 * moment: its own confidence, the word's place in the list, the clue's number
 * and the exact key odds (`key-odds.ts`). A win table — P(win) by agents
 * still hidden and timer tokens left, read off the same games — prices the
 * two outcomes that matter. A bystander costs nothing: the turn ends, as it
 * would by stopping. So the guesser goes on while
 *
 *   P(agent) × (W(agents − 1) − W(agents)) ≥ P(assassin) × W(agents)
 *
 * where W is the win chance once this turn ends. Features are built here and
 * only here, so the fitter and the rule can never disagree on them.
 */

/** What the guesser knows about one listed word when it decides to touch it. */
export interface PickContext {
  /** The model's stated confidence that the word is the partner's agent. */
  confidence: number;
  /** 0-based place in the guesser's list this turn. */
  rank: number;
  /** The clue's number (0 / unlimited read as 0). */
  clueCount: number;
  /** Agents the pair has found this turn before this pick (the clue's words already taken). */
  foundThisTurn: number;
  /** The exact chance by the key that the word is the partner's agent / assassin. */
  agentChance: number;
  assassinChance: number;
  /** What the word is on the guesser's own side. */
  mine: "agent" | "bystander" | "assassin";
}

export const PICK_FEATURES = [
  "bias",
  "logit confidence",
  "logit key agent",
  "logit key assassin",
  "rank",
  "past the number",
  "mine agent",
  "mine assassin",
] as const;

const EPS = 0.01;
export const logit = (p: number) => {
  const q = Math.min(1 - EPS, Math.max(EPS, p));
  return Math.log(q / (1 - q));
};
export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/** The feature vector, in `PICK_FEATURES` order. */
export function pickFeatures(c: PickContext): number[] {
  return [
    1,
    logit(c.confidence),
    logit(c.agentChance),
    logit(c.assassinChance),
    c.rank,
    c.clueCount > 0 && c.foundThisTurn >= c.clueCount ? 1 : 0,
    c.mine === "agent" ? 1 : 0,
    c.mine === "assassin" ? 1 : 0,
  ];
}

export interface DuetPickModel {
  /** `PICK_FEATURES` at fitting time; a model fitted on other features is refused. */
  features: readonly string[];
  agent: number[];
  assassin: number[];
  /**
   * P(win) once a turn ends with `agents` hidden and `tokens` timer tokens
   * left, key `${agents}:${tokens}` (tokens 0 = sudden death next): each
   * observed cell shrunk toward `winModel`, then made non-increasing in
   * agents per token column. Raw cells are noisy near 100 % and could make
   * one more agent look WORSE (2 hidden 99 %, 1 hidden 95 % on 19 games),
   * which stopped every pick in the first fit (2026-12-04).
   */
  win: Record<string, number>;
  /** A smooth logistic model over `winFeatures`, for cells the games never reached. */
  winModel?: number[];
}

/**
 * Features of the win model: agents hidden, tokens left, the pace they make —
 * and sudden death (0 tokens) as its own regime: there each agent is one
 * more coin toss, not a share of a clue.
 */
export function winFeatures(agents: number, tokens: number): number[] {
  const sd = tokens === 0 ? 1 : 0;
  return [1, agents, tokens, agents / (tokens + 1), sd, sd * agents];
}

export function predict(model: DuetPickModel, c: PickContext) {
  const x = pickFeatures(c);
  const dot = (w: number[]) => w.reduce((s, wi, i) => s + wi * (x[i] ?? 0), 0);
  return { agent: sigmoid(dot(model.agent)), assassin: sigmoid(dot(model.assassin)) };
}

/** The smooth win model's P(win). */
export function winModelChance(w: readonly number[], agents: number, tokens: number): number {
  const x = winFeatures(agents, tokens);
  return sigmoid(w.reduce((s, wi, i) => s + wi * (x[i] ?? 0), 0));
}

/** W(agents, tokens): the table's cell, else the win model, else the nearest cell with as many tokens. */
export function winChance(model: DuetPickModel, agents: number, tokens: number): number {
  if (agents <= 0) return 1;
  const exact = model.win[`${agents}:${tokens}`];
  if (exact !== undefined) return exact;
  if (model.winModel) return winModelChance(model.winModel, agents, tokens);
  for (let d = 1; d <= 15; d++) {
    const up = model.win[`${agents + d}:${tokens}`];
    const down = model.win[`${agents - d}:${tokens}`];
    if (up !== undefined && down !== undefined) return (up + down) / 2;
    if (up !== undefined) return up;
    if (down !== undefined) return down;
  }
  return tokens > 0 ? 0.5 : 0;
}

/**
 * Whether touching the word is worth it: its agent gain against its assassin
 * loss, with `agents` hidden now and `tokensAfter` left once this turn ends.
 */
export function worthTouching(
  model: DuetPickModel,
  c: PickContext,
  agents: number,
  tokensAfter: number,
): { go: boolean; agent: number; assassin: number; gain: number; loss: number } {
  const p = predict(model, c);
  const now = winChance(model, agents, tokensAfter);
  const better = winChance(model, agents - 1, tokensAfter);
  const gain = p.agent * Math.max(0, better - now);
  const loss = p.assassin * now;
  return { go: gain >= loss, ...p, gain, loss };
}

/** Refuses a model fitted on a different feature list. */
export function checkModel(model: DuetPickModel): DuetPickModel {
  const ok =
    model.features.length === PICK_FEATURES.length &&
    model.features.every((f, i) => f === PICK_FEATURES[i]) &&
    model.agent.length === PICK_FEATURES.length &&
    model.assassin.length === PICK_FEATURES.length;
  if (!ok) throw new Error("duet pick model was fitted on other features: refit it");
  return model;
}
