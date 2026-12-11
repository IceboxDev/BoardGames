import { TOTAL_AGENTS } from "@boardgames/core/games/codenames-duet/manifest";
import type {
  DuetKeyEntry,
  DuetKeyPair,
  DuetResult,
  DuetTurn,
  DuetTurnEnd,
  Side,
} from "@boardgames/core/games/codenames-duet/types";
import {
  type CoverTone,
  type GridCard,
  guessParts,
  type Highlight,
  noteTargets,
  type RaceSeries,
  type ReviewGuess,
  type ReviewModel,
  type ReviewTurn,
  type TargetFate,
  tierName,
  type Verdict,
} from "../../codenames/table";
import { sideInitial, sideLabel } from "./labels";

// The debrief (the shared screen, `codenames/table/review/ReviewScreen.tsx`):
// the result line, the turn cards, the race and the board per turn — built
// from a finished game's record, for the game-over screen and replays alike.

/** The result line under a finished game — the same on the game-over screen and in a replay. */
export function duetDetail(result: DuetResult, campaignLine: string | null = null): string {
  const spare = `${result.tokensLeft} turn${result.tokensLeft === 1 ? "" : "s"} to spare`;
  return [
    campaignLine,
    DUET_REASON[result.reason] ?? result.reason,
    `${result.agentsFound} / ${TOTAL_AGENTS} agents`,
    spare,
  ]
    .filter(Boolean)
    .join(" · ");
}

export const DUET_REASON: Record<string, string> = {
  "all-found": "All fifteen agents found",
  assassin: "An assassin was contacted",
  "sudden-death": "A miss in sudden death",
};

export const END_TEXT: Record<DuetTurnEnd, string> = {
  bystander: "Hit a bystander",
  stopped: "Stopped guessing",
  assassin: "Hit an assassin",
  won: "Found the last agent",
  "clue-timeout": "Ran out of time for a clue",
  "guess-timeout": "Ran out of time guessing",
};

interface DuetGame {
  words: readonly string[];
  key: readonly DuetKeyPair[];
  turns: readonly DuetTurn[];
  tokensTotal: number;
  /** Each seat's AI tier id, or null for a person. */
  tiers: readonly (string | null)[];
  names: readonly (string | null)[];
}

const ENTRY_TONE: Record<DuetKeyEntry, CoverTone> = {
  agent: "green",
  bystander: "tan",
  assassin: "ink",
};

const VERDICT: Record<DuetKeyEntry, Verdict> = {
  agent: "hit",
  bystander: "bystander",
  assassin: "assassin",
};

/** One card's tint when no side is singled out: an agent on either side, else an assassin. */
function unionTone(pair: DuetKeyPair | undefined): CoverTone | null {
  if (!pair) return null;
  if (pair.includes("agent")) return "green";
  if (pair.includes("assassin")) return "ink";
  return null;
}

export function buildDuetReview(game: DuetGame): ReviewModel {
  const word = (card: number) => (game.words[card] ?? "?").toUpperCase();
  const foundAt = new Map<number, number>();
  game.turns.forEach((t, i) => {
    for (const g of t.guesses)
      if (g.result === "agent" && !foundAt.has(g.card)) foundAt.set(g.card, i);
  });

  const turns: ReviewTurn[] = game.turns.map((t, index) => {
    const side = t.giver;
    const toneOn = (card: number): CoverTone =>
      ENTRY_TONE[side === null ? "bystander" : (game.key[card]?.[side] ?? "bystander")];
    const notes = guessParts(t.guessNotes);
    const touched = new Set(t.guesses.map((g) => g.card));
    const guesserSeat = t.guesses[0]?.by ?? (side === null ? null : ((1 - side) as Side));
    const guesses: ReviewGuess[] = t.guesses.map((g) => {
      const pick = notes.pickNote(g.card);
      return {
        card: g.card,
        word: word(g.card),
        by: sideLabel(g.by, game.names),
        tone: ENTRY_TONE[g.result],
        verdict: VERDICT[g.result],
        confidence: pick?.confidence ?? null,
        why: pick?.why ?? null,
      };
    });
    return {
      index,
      tone: "green",
      side: side === null ? "Sudden death" : `${sideLabel(side, game.names)}'s clue`,
      giver: side === null ? null : sideLabel(side, game.names),
      giverAi: side === null ? null : tierName(game.tiers[side]),
      guesser: guesserSeat === null ? null : sideLabel(guesserSeat, game.names),
      guesserAi: guesserSeat === null ? null : tierName(game.tiers[guesserSeat]),
      clue: t.clue,
      reasoning: t.note?.reasoning ?? null,
      standIn: t.note?.standIn ?? false,
      ...noteTargets(t.note, game.words, toneOn, (card): TargetFate => {
        const at = foundAt.get(card);
        return at === undefined ? "never" : at === index ? "now" : "later";
      }),
      guesses,
      guessReasoning: notes.reasoning,
      guessStandIn: notes.standIn,
      unplayed: notes.planned
        .filter((p) => !touched.has(p.card))
        .map((p) => ({ word: word(p.card), confidence: p.confidence, why: p.why })),
      end: t.end ? END_TEXT[t.end] : "",
      hits: guesses.filter((g) => g.verdict === "hit").length,
    };
  });

  const points = [TOTAL_AGENTS];
  let left = TOTAL_AGENTS;
  for (const t of game.turns) {
    left -= t.guesses.filter((g) => g.result === "agent").length;
    points.push(left);
  }
  const series: RaceSeries[] = [{ label: "Agents", tone: "green", points, total: TOTAL_AGENTS }];

  return {
    turns,
    series,
    highlights: duetHighlights(turns, game.tokensTotal),
    boardAt: (shown) => {
      const before = shown === null ? game.turns : game.turns.slice(0, shown);
      const covered = new Set<number>();
      const bystanderFor = new Map<number, Side[]>();
      for (const t of before) {
        for (const g of t.guesses) {
          if (g.result === "agent") covered.add(g.card);
          else if (g.result === "bystander" && t.giver !== null) {
            const sides = bystanderFor.get(g.card) ?? [];
            if (!sides.includes(t.giver)) bystanderFor.set(g.card, [...sides, t.giver]);
          }
        }
      }
      const turn = shown === null ? null : game.turns[shown];
      const order = new Map(turn?.guesses.map((g, i) => [g.card, i + 1]) ?? []);
      const targets = new Set(turn?.note?.targets ?? []);
      const side = turn?.giver ?? null;
      return game.words.map((w, card): GridCard => {
        const pair = game.key[card];
        const thisTurn = turn?.guesses.find((g) => g.card === card);
        const cover: CoverTone | null = covered.has(card)
          ? "green"
          : thisTurn
            ? ENTRY_TONE[thisTurn.result]
            : (bystanderFor.get(card)?.length ?? 0) === 2
              ? "tan"
              : null;
        const keyTone =
          cover !== null
            ? null
            : side !== null
              ? ENTRY_TONE[pair?.[side] ?? "bystander"] === "tan"
                ? null
                : ENTRY_TONE[pair?.[side] ?? "bystander"]
              : unionTone(pair);
        const touch = order.get(card);
        const focus = touch !== undefined || targets.has(card);
        const sides = bystanderFor.get(card) ?? [];
        return {
          word: w,
          cover,
          keyTone,
          badges:
            cover === null
              ? sides.map((s) => ({ label: sideInitial(s, game.names), tone: "tan" }))
              : [],
          pickable: false,
          ...(shown !== null ? { emphasis: focus ? ("focus" as const) : ("fade" as const) } : {}),
          ...(targets.has(card) ? { target: true } : {}),
          ...(touch !== undefined ? { touch } : {}),
        };
      });
    },
  };
}

function duetHighlights(turns: readonly ReviewTurn[], tokensTotal: number): Highlight[] {
  const out: Highlight[] = [];
  const best = [...turns]
    .filter((t) => t.clue)
    .sort((a, b) => b.hits - a.hits || a.index - b.index)[0];
  if (best?.clue && best.hits > 0) {
    out.push({
      label: "Best clue",
      value: `${best.clue.word.toUpperCase()} ${best.clue.count === "unlimited" ? "∞" : best.clue.count}`,
      detail: `${best.giver ?? ""} · ${best.hits} agent${best.hits === 1 ? "" : "s"} in one turn`,
      tone: "green",
    });
  }
  const fatal = turns.flatMap((t) => t.guesses.filter((g) => g.verdict === "assassin"))[0];
  if (fatal) {
    out.push({
      label: "Fatal touch",
      value: fatal.word,
      detail: `${fatal.by} found an assassin`,
      tone: "ink",
    });
  }
  const touches = turns.flatMap((t) => t.guesses);
  if (touches.length > 0) {
    const hits = touches.filter((g) => g.verdict === "hit").length;
    out.push({
      label: "Accuracy",
      value: `${Math.round((hits / touches.length) * 100)}%`,
      detail: `${hits} agents in ${touches.length} touches`,
      tone: "neutral",
    });
  }
  const clueTurns = turns.filter((t) => t.giver !== null).length;
  out.push({
    label: "Timer",
    value: `${clueTurns} / ${tokensTotal}`,
    detail: turns.some((t) => t.giver === null) ? "Went to sudden death" : "Turns used",
    tone: "tan",
  });
  return out;
}
