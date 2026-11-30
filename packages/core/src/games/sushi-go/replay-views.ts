import { z } from "zod";
import { applyRevealAndRotate, applySelection, createInitialState } from "./game-engine";
import { buildSushiGoPlayerView, type SushiGoPlayerView } from "./player-view";
import type { GameState, Selection } from "./types";

// ── Step-through replay ──────────────────────────────────────────────────
//
// The log (`getReplayLog`) holds the deal seed and the engine's own action log,
// which has one `reveal` entry per seat per turn with the card(s) it played.
// Re-dealing from the seed and replaying each turn's picks rebuilds every
// position; the round scores in the log check the rebuild.

const RevealSchema = z.object({
  round: z.number().int(),
  turn: z.number().int(),
  playerIndex: z.number().int().min(0),
  action: z.literal("reveal"),
  cards: z.array(z.object({ id: z.number().int() })).min(1),
});

const LogSchema = z.object({
  seed: z.number(),
  roundScores: z.array(z.array(z.number())),
  actionLog: z.array(z.object({ action: z.string() }).loose()),
});

/**
 * What `seat` saw at the start and after every turn's reveal, or null when the
 * log can't be rebuilt (malformed, or the deal no longer reproduces it).
 */
export function replayViews(
  log: unknown,
  seat: number,
  seatCount?: number,
): SushiGoPlayerView[] | null {
  const parsed = LogSchema.safeParse(log);
  if (!parsed.success) return null;
  const { seed, roundScores, actionLog } = parsed.data;

  // Each turn's picks, in order.
  const turns: { round: number; turn: number; picks: Map<number, Selection> }[] = [];
  for (const entry of actionLog) {
    if (entry.action !== "reveal") continue;
    const reveal = RevealSchema.safeParse(entry);
    if (!reveal.success) return null;
    const { round, turn, playerIndex, cards } = reveal.data;
    let last = turns.at(-1);
    if (!last || last.round !== round || last.turn !== turn) {
      last = { round, turn, picks: new Map() };
      turns.push(last);
    }
    last.picks.set(playerIndex, {
      cardId: cards[0].id,
      ...(cards[1] ? { secondCardId: cards[1].id } : {}),
    });
  }

  const playerCount = roundScores[0]?.length ?? seatCount;
  if (!playerCount || playerCount < 2 || playerCount > 5) return null;

  try {
    let state: GameState = createInitialState(playerCount, seed);
    const views = [buildSushiGoPlayerView(state, seat)];
    for (const { round, turn, picks } of turns) {
      if (state.phase === "game-over" || state.round !== round || state.turn !== turn) return null;
      for (const [player, selection] of picks) state = applySelection(state, player, selection);
      state = applyRevealAndRotate(state);
      views.push(buildSushiGoPlayerView(state, seat));
    }
    // The rebuild must land on the game that was saved.
    if (JSON.stringify(state.roundScores) !== JSON.stringify(roundScores)) return null;
    return views;
  } catch {
    return null;
  }
}
