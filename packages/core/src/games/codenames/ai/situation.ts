/**
 * The strategic read of a position, in plain sentences for an AI prompt —
 * pure, so it is tested here and the server agent only formats it. Shared by
 * Codenames and Duet.
 *
 * What a good player keeps in mind, beyond "link some words":
 *   - the number buys number + 1 guesses; the extra one is for leftovers
 *   - one leftover is covered by that +1, so it isn't worth a whole clue
 *   - ∞ is an agreement, not a size: WORD ∞ = "WORD's own number is (agents
 *     left − owed)" — owed counted from the public record, so both sides do
 *     the same sum — and that covers everything (`closesTheBoard`). It needs
 *     words owed: with none, the clue just carries its number
 *   - when the other side is about to win, a safe clue loses: go for it all —
 *     and "about to win" counts their words still owed from earlier clues
 *     as already clued (`effectiveOpponentNeed`)
 *   - what the other side's clue didn't find is probably theirs
 */
import { type ClueCount, formatClueCount } from "../clue-rules";
import type { ClueInput, GuessInput, PublicTurn, SpymasterCardKind } from "./agent";

const upper = (w: string) => w.toUpperCase();
const listWords = (words: readonly string[]) => words.map(upper).join(", ");
const clueText = (word: string, count: ClueCount) => `${upper(word)} ${formatClueCount(count)}`;

/** Your own clues' intended words that are still face down. */
export function pendingTargets(input: ClueInput): { clue: string; words: string[] }[] {
  const hidden = new Set(
    input.cards.filter((c) => !c.revealed && c.kind === "own").map((c) => c.word),
  );
  const seen = new Set<string>();
  const out: { clue: string; words: string[] }[] = [];
  for (const turn of input.history) {
    if (turn.by !== "us" || !turn.clue || !turn.intended) continue;
    const words = turn.intended.filter((w) => hidden.has(w) && !seen.has(w));
    for (const w of words) seen.add(w);
    if (words.length > 0) out.push({ clue: clueText(turn.clue.word, turn.clue.count), words });
  }
  return out;
}

/**
 * How many words the table counts as still owed by this side's earlier clues:
 * each clue's number minus the agents found on its turn (`unfinishedClues`),
 * at most the agents left. Public, so the spymaster and every operative get
 * the same k.
 */
export function publicOwed(input: { history: readonly PublicTurn[]; agentsLeft: number }): number {
  const k = unfinishedClues(input).reduce((n, c) => n + c.missing, 0);
  return Math.min(k, input.agentsLeft);
}

/**
 * The ∞ agreement, for both games and every guesser, AI or person. WORD X says
 * WORD describes X words. With k words still owed (`publicOwed`) and
 * X + k = every agent left, the clue may be WORD ∞ instead: the operatives
 * work out X = agents left − k themselves, get X + k guesses instead of
 * X + 1, and learn that everything is described. So ∞ needs k > 0 and
 * X ≥ 1 — a clue for the last agent with nothing owed is WORD 1, never ∞
 * (that would read as X = 0). The owed words must really be the rest of the
 * agents, too (the spymaster's own notes), or the sum would mislead.
 */
export function closesTheBoard(input: ClueInput, targets: readonly number[]): boolean {
  if (targets.length === 0) return false;
  const k = publicOwed(input);
  if (k === 0 || targets.length + k !== input.agentsLeft) return false;
  const hidden = new Set(
    input.cards.filter((c) => !c.revealed && c.kind === "own").map((c) => c.word),
  );
  // Clue by clue, what the table counts as missing must be exactly that
  // clue's own words still face down: GLASS 4 that found 3, whose 4th went in
  // another round, owes nothing — ∞ would send them looking for a 4th GLASS word.
  const owedWords = new Set<string>();
  for (const turn of input.history) {
    if (turn.by !== "us" || !turn.clue) continue;
    const count = turn.clue.count;
    if (typeof count !== "number" || count === 0) continue;
    const found = turn.guesses.filter((g) => g.result === "own").length;
    const missing = Math.max(0, count - found);
    if (missing === 0) continue;
    if (!turn.intended) return false;
    const still = turn.intended.filter((w) => hidden.has(w) && !owedWords.has(w));
    if (still.length !== missing) return false;
    for (const w of still) owedWords.add(w);
  }
  const byIndex = new Map(input.cards.map((c) => [c.index, c.word]));
  const own = new Set(targets.map((t) => byIndex.get(t)));
  // The clue's own words are the rest: none of them owed, together everything left.
  if ([...own].some((w) => w === undefined || owedWords.has(w))) return false;
  return [...hidden].every((w) => own.has(w) || owedWords.has(w));
}

export type Urgency = "desperate" | "behind" | "even" | "ahead";

/**
 * The other team's words still owed by the public record, oldest clue first:
 * each of their clues adds its number minus the agents they found on its turn,
 * and a turn that found MORE than its number (the +1 spent on an old word),
 * or a 0 / ∞ clue, pays the debt down by what it found. At most the agents
 * they have left. The same public count as `publicOwed`, read for them.
 */
export function opponentOwed(input: {
  history: readonly PublicTurn[];
  opponentAgentsLeft?: number;
}): number {
  let owed = 0;
  for (const turn of input.history) {
    if (turn.by !== "them" || !turn.clue) continue;
    const found = turn.guesses.filter((g) => g.result === "opponent").length;
    const count = turn.clue.count;
    const number = typeof count === "number" ? count : 0;
    owed = Math.max(0, owed + number - found);
  }
  return Math.min(owed, input.opponentAgentsLeft ?? owed);
}

/**
 * How far the other team really is from winning: the agents they still have
 * to CLUE. Words their earlier clues still owe are already clued — the table
 * knows them, and the rules' unlimited clue (our ∞ agreement) lets them
 * collect every one next turn — so 3 left with a 3 still owed is a team one
 * turn from winning, not three agents away (game 83: the AI read 2 v 3 as
 * even, gave a 1, and lost to the people cashing their SCI-FI 3). At least 1
 * while they have anything left: they still need a turn.
 */
export function effectiveOpponentNeed(input: {
  history: readonly PublicTurn[];
  opponentAgentsLeft?: number;
}): number | undefined {
  const left = input.opponentAgentsLeft;
  if (left === undefined || left <= 0) return left;
  return Math.max(1, left - opponentOwed(input));
}

/** The race for the side about to play, classic: our need against theirs as it really is. */
export function raceUrgency(input: {
  agentsLeft: number;
  history: readonly PublicTurn[];
  opponentAgentsLeft?: number;
}): Urgency {
  return urgencyOf(input.agentsLeft, effectiveOpponentNeed(input));
}

/** The other team's owed words, as a SITUATION line (null when they owe none). */
function opponentOwedLine(input: {
  history: readonly PublicTurn[];
  opponentAgentsLeft?: number;
}): string | null {
  const left = input.opponentAgentsLeft;
  const owed = opponentOwed(input);
  if (left === undefined || owed === 0) return null;
  const toClue = left - owed;
  const words = `${owed} word${owed === 1 ? "" : "s"}`;
  return `But the other team's earlier clues still owe ${words} by the public record (each clue's number minus what it found): ${
    toClue === 0
      ? "every agent they have left is already clued — treat them as able to win on their next turn."
      : `those agents are already clued, so they have only ${toClue} more to clue — treat them as ${toClue === 1 ? "able to win on their next turn" : `${toClue} agents from winning`}.`
  }`;
}

/** How the race stands for the side about to play (classic). */
export function urgencyOf(need: number, opponentNeed: number | undefined): Urgency {
  if (opponentNeed === undefined) return "even";
  if (opponentNeed <= 1 && need > 0) return "desperate";
  if (opponentNeed <= 2 && need > opponentNeed) return "behind";
  if (need + 2 <= opponentNeed) return "ahead";
  return "even";
}

/** The spymaster's situation, one sentence per point. */
export function clueSituation(input: ClueInput): string[] {
  const lines: string[] = [];
  if (input.mode === "classic") {
    lines.push(
      `Score: your team needs ${input.agentsLeft} more agent${input.agentsLeft === 1 ? "" : "s"}; the other team needs ${input.opponentAgentsLeft ?? "?"}.`,
    );
    const owedLine = opponentOwedLine(input);
    if (owedLine) lines.push(owedLine);
    const urgency = raceUrgency(input);
    if (urgency === "desperate") {
      lines.push(
        `URGENT: the other team will very likely win on its next turn. A cautious clue loses the game. Aim at ALL ${input.agentsLeft} of your remaining agents if any link can carry them (give that number, or ∞), accepting more risk — only the assassin is still worth avoiding at all costs.`,
      );
    } else if (urgency === "behind") {
      lines.push(
        "The other team is close to winning. Be bold: link as many of your agents as you can this turn.",
      );
    } else if (urgency === "ahead") {
      lines.push(
        "You are well ahead: play safe. Small, precise clues win from here; never risk the assassin.",
      );
    }
  } else if (duetPace(input)) {
    const paced = duetPace(input) ?? { ownClues: 1, pace: input.agentsLeft };
    lines.push(
      `Agents still hidden on your side of the key: ${input.agentsLeft} (on both sides together: ${input.totalAgentsLeft}). Turns left on the timer: ${input.turnsLeft} — shared with your partner, who gives every other clue, so you give about ${paced.ownClues} more. To finish in time your clues need about ${paced.pace.toFixed(1)} agents each.`,
    );
    const urgency = clueUrgency(input);
    if (urgency === "desperate" || urgency === "behind") {
      lines.push(
        "You are behind the timer: be bold — link as many of your agents as one precise word truly carries. A clue for one word loses the race unless nothing else is safe.",
      );
    } else if (urgency === "ahead") {
      lines.push("You have time: a precise clue beats a risky big one.");
    }
    if (input.duetTuning?.plan && input.agentsLeft > 1) {
      lines.push(
        `Plan your whole side before you choose: split your ${input.agentsLeft} hidden agents into about ${paced.ownClues} groups (more words per group if fewer clues remain), so no word is left alone at the end — each lone word costs a whole turn of the shared timer. Give one group of that plan now, taking the hardest word into a group early while it still has partners; a group whose words your partner may also find is fine.`,
      );
    }
  } else {
    lines.push(
      `Agents still hidden on your side of the key: ${input.agentsLeft}. Turns left on the timer: ${input.turnsLeft ?? "?"}.`,
    );
    if (input.turnsLeft !== undefined && input.turnsLeft <= 2 && input.agentsLeft >= 3) {
      lines.push(
        "Time is short: be ambitious — a clue for one word won't finish the mission in time.",
      );
    }
  }

  const pending = pendingTargets(input);
  const total = pending.reduce((n, p) => n + p.words.length, 0);
  if (total > 0) {
    lines.push(
      `Still hidden from your earlier clues: ${pending.map((p) => `${p.clue} → ${listWords(p.words)}`).join("; ")}.`,
    );
    if (total === 1 && total < input.agentsLeft) {
      lines.push(
        duetPace(input)
          ? "Exactly one leftover: don't spend this clue on it. Clue other words — Duet has no guess limit, so your partner can take the leftover on any later turn."
          : "Exactly one leftover: don't spend this clue on it. Clue other words — your operatives get number + 1 guesses, and the extra one is for that leftover.",
      );
    }
  }
  const k = publicOwed(input);
  const x = input.agentsLeft - k;
  if (k > 0 && x > 0) {
    lines.push(
      `By the public record your team counts ${k} word${k === 1 ? "" : "s"} still owed (each earlier clue's number minus the agents found on its turn). A clue whose own words are exactly the other ${x} agent${x === 1 ? "" : "s"} — each clue's miss really being one of its own words still face down — is given as ∞, your team's agreement: they work out ${x} = ${input.agentsLeft} − ${k}, may guess all ${input.agentsLeft}, and know everything is described. Any other clue carries its number.`,
    );
  }
  return lines;
}

/** One earlier clue as the guessers can judge it from the public record. */
function clueTally(turn: GuessInput["history"][number]): {
  text: string;
  number: number | null;
  found: string[];
} | null {
  if (!turn.clue) return null;
  const mine = turn.by === "us" ? "own" : "opponent";
  return {
    text: clueText(turn.clue.word, turn.clue.count),
    number: typeof turn.clue.count === "number" ? turn.clue.count : null,
    found: turn.guesses.filter((g) => g.result === mine).map((g) => g.word),
  };
}

/**
 * Your own earlier clues that may still have words hidden, by the public
 * record: the number said, minus your agents touched on that turn. Their
 * words are what the extra (+1) guess is for.
 */
export function unfinishedClues(input: {
  history: readonly PublicTurn[];
}): { word: string; missing: number }[] {
  return input.history.flatMap((turn) => {
    if (turn.by !== "us") return [];
    const t = clueTally(turn);
    if (!t || t.number === null || t.number === 0 || !turn.clue) return [];
    const missing = t.number - t.found.length;
    return missing > 0 ? [{ word: turn.clue.word, missing }] : [];
  });
}

export interface GuessSituation {
  lines: string[];
  urgency: Urgency;
}

/** The guessers' situation, from public information only. */
/**
 * `stopByScore`: the code decides where the turn stops (`stop-rule.ts`), so the
 * guesser gets no "be bold / play safe" advice — only honest probabilities are asked of it.
 */
export function guessSituation(input: GuessInput, stopByScore = false): GuessSituation {
  const lines: string[] = [];
  const urgency = input.mode === "classic" ? raceUrgency(input) : "even";

  if (input.mode === "classic") {
    lines.push(
      `Score: your team needs ${input.agentsLeft} more agent${input.agentsLeft === 1 ? "" : "s"}; the other team needs ${input.opponentAgentsLeft ?? "?"}.`,
    );
    const owedLine = opponentOwedLine(input);
    if (owedLine) lines.push(owedLine);
  } else if (input.turnsLeft !== undefined) {
    lines.push(
      `Agents still hidden on your partner's key: ${input.agentsLeft}. Turns left: ${input.turnsLeft}.`,
    );
  }
  if (stopByScore) {
    // No advice on boldness: the score decides from the probabilities.
  } else if (urgency === "desperate") {
    lines.push(
      "URGENT: the other team will very likely win on its next turn. Stopping early loses: use every guess you are allowed, including the +1, on your best remaining candidates.",
    );
  } else if (urgency === "ahead") {
    lines.push("You are ahead: touch only what you are confident in, and stop when unsure.");
  }

  if (input.clue.count === 0) {
    lines.push(
      `A 0 clue: NONE of your agents relate to ${upper(input.clue.word)} — avoid words that fit it. Spend your guesses on leftovers from earlier clues.`,
    );
  } else if (input.clue.count === "unlimited") {
    const owed = unfinishedClues(input);
    const owedTotal = publicOwed(input);
    const own = input.agentsLeft - owedTotal;
    lines.push(
      owedTotal === 0 || own < 1
        ? `${upper(input.clue.word)} ∞ with no words owed from earlier clues is not your team's ∞ agreement: it doesn't say how many words it points to. Guess the ones that fit it, best first.`
        : `∞ is your team's agreement: EVERYTHING left is covered. ${upper(input.clue.word)} plus the words still owed from earlier clues${owed.length > 0 ? ` (${owed.map((c) => `${upper(c.word)}: ${c.missing}`).join(", ")})` : ""} are ALL ${input.agentsLeft} of your remaining agents — so ${upper(input.clue.word)} itself points to ${own} (${input.agentsLeft} left − ${owedTotal} owed). ${stopByScore ? "List every word that could be one of them." : `Keep going until you have found all ${input.agentsLeft}; stop only when no candidate is left that you would really pick.`}`,
    );
  } else if (input.mode === "classic" && stopByScore) {
    lines.push(
      `You may touch up to ${input.clue.count + 1} words: the number + 1. ${upper(input.clue.word)} itself points to ${input.clue.count}; the extra touch may go to a word left over from an earlier clue of yours or to one more word for ${upper(input.clue.word)}.`,
    );
  } else if (input.mode === "classic") {
    lines.push(
      `You may guess up to the number + 1, but at most ${input.clue.count} for ${upper(input.clue.word)} itself — your spymaster said exactly ${input.clue.count}. The extra guess is ONLY for a word left over from an earlier clue of yours; with none open, stop after ${input.clue.count}.`,
    );
  }

  for (const turn of input.history) {
    const t = clueTally(turn);
    if (!t || t.number === null || t.number === 0) continue;
    const missing = t.number - t.found.length;
    if (missing <= 0) continue;
    if (turn.by === "us") {
      lines.push(
        `Your earlier clue ${t.text} found ${t.found.length}${t.found.length ? ` (${listWords(t.found)})` : ""}: up to ${missing} more word${missing === 1 ? "" : "s"} for it may still be hidden — good candidates for the extra guess.`,
      );
    } else if (input.mode === "classic") {
      lines.push(
        `The other team's clue ${t.text} found only ${t.found.length}: hidden words that fit ${t.text.split(" ")[0]} are probably THEIR agents — avoid them.`,
      );
    }
  }
  return { lines, urgency };
}

/** A reader's pick below this confidence is one a real operative wouldn't take. */
export const READ_CONFIDENCE = 0.5;

/** What each target the reader didn't confidently find costs a clue (an even game). */
const UNREAD_TARGET = 0.25;

/**
 * How the race shifts a clue's risks. Behind (or out of time), a big clue
 * that half-lands still beats a safe single, so a target the reader missed
 * costs less; ahead, a miss that hands the other side a turn or a point
 * costs more. The assassin is fatal whatever the score.
 */
const RISK: Record<Urgency, { unread: number; miss: number }> = {
  desperate: { unread: 0.05, miss: 0.6 },
  behind: { unread: 0.12, miss: 0.8 },
  even: { unread: UNREAD_TARGET, miss: 1 },
  ahead: { unread: 0.3, miss: 1.4 },
};

/**
 * The spymaster's race, Duet included: classic reads the score; Duet reads
 * the timer (agents still hidden on this side against the turns left).
 */
/**
 * Duet's timer is shared: the two players give clues in turn, so of `turns`
 * left this side gives about half (the first of them now), and every agent
 * still hidden on either side needs one of the same tokens. The pace is the
 * agents a clue of ours must find on average to finish in time — the harder
 * of the two counts.
 */
export function duetPace(input: ClueInput): { ownClues: number; pace: number } | null {
  const turns = input.turnsLeft;
  if (input.mode !== "duet" || turns === undefined || input.totalAgentsLeft === undefined)
    return null;
  if (turns <= 0) return null;
  const ownClues = Math.ceil(turns / 2);
  return {
    ownClues,
    pace: Math.max(input.agentsLeft / ownClues, input.totalAgentsLeft / turns),
  };
}

/**
 * A pace above this is behind (a careful 1–2 a clue won't finish); at or below
 * the lower, there's time. `behind` was 2 until 2026-12-07: every Fable run
 * since f1 (Analyst 92.5 %, Mastermind 80/80 in f12b) played the "bold" 1.4.
 */
export const DUET_PACE: Readonly<{ behind: number; ahead: number }> = { behind: 1.4, ahead: 1.2 };

export function clueUrgency(input: ClueInput): Urgency {
  if (input.mode === "classic") return raceUrgency(input);
  const turns = input.turnsLeft;
  if (turns === undefined) return "even";
  const paced = duetPace(input);
  if (paced) {
    if (turns <= 1) return "desperate";
    if (paced.pace > (input.duetTuning?.behind ?? DUET_PACE.behind)) return "behind";
    if (paced.pace <= DUET_PACE.ahead) return "ahead";
    return "even";
  }
  if (turns <= 1) return "desperate";
  if (input.agentsLeft > turns * 2) return "behind";
  if (input.agentsLeft <= turns) return "ahead";
  return "even";
}

/** One word of a keyless reader's ranking, with how sure it was. */
export interface ReadPick {
  card: number;
  confidence: number;
}

/**
 * How well a keyless reader's ranking serves a clue, read the way an
 * operative plays it: the first word is always touched, every later one
 * only while the reader is still sure of it (`READ_CONFIDENCE`), at most the
 * clue's number. +1 per own agent touched, until the first miss — priced by
 * what it hits: the assassin loses the game, an opponent's agent hands them a
 * point, a bystander only ends the turn (worse as the very first touch).
 *
 * A clue then pays for each of its `targets` the reader didn't confidently
 * find: its number promised a word the table won't see. So a long shot the
 * reader happened to rank (ICE at 25 % for CYCLONE) earns nothing, and a
 * 4-word stretch that lands one loses to the clean single — while a big
 * clue that reads cleanly still beats a small one.
 */
export function readScore(
  ranking: readonly ReadPick[],
  kindOf: (card: number) => SpymasterCardKind | undefined,
  count: ClueCount,
  targets: readonly number[],
  urgency: Urgency = "even",
  duetRead = false,
): number {
  // Duet's own pricing (bench tuning `read`): a bystander after a find only
  // ends a turn that ends anyway, and an unread target stays owed for a later +1.
  const risk = duetRead ? { unread: 0.05, miss: 0 } : RISK[urgency];
  const reach = typeof count === "number" && count > 0 ? count : ranking.length;
  const found = new Set<number>();
  let score = 0;
  for (const [i, pick] of ranking.slice(0, reach).entries()) {
    if (i > 0 && pick.confidence < READ_CONFIDENCE) break;
    const kind = kindOf(pick.card);
    if (kind === "own") {
      score += 1;
      found.add(pick.card);
      continue;
    }
    if (kind === "assassin") return score - 6;
    score -=
      (kind === "opponent" ? 1 : score === 0 ? 0.4 : 0.1) *
      (score === 0 ? Math.max(risk.miss, 0.6) : risk.miss);
    break;
  }
  return score - targets.filter((t) => !found.has(t)).length * risk.unread;
}
