// Step-through replays: a finished table rebuilt move by move from its log.
//
// Log v2 carries the deal (buildings, the 24 cards in the holder, the help
// deck), every applied move and every question set drawn. The replay deals
// a table with `createGame` from the saved config, lays the saved deal on it,
// and replays the moves with a question source made of the drawn sets alone —
// so it needs no question bank and rebuilds the same game even after the
// bank has changed. v1 logs kept only per-question summaries: null.

import { z } from "zod";
import { createRng } from "../../lib/rng.ts";
import { applyAction } from "./engine.ts";
import { SETS_PER_CARD } from "./ids.ts";
import { buildPlayerView } from "./player-view.ts";
import type { QuestionCard, QuestionSet, QuestionSource } from "./question-source.ts";
import { createGame } from "./setup.ts";
import {
  HelpCardIdSchema,
  QUIZTOPIA_DECKS,
  QuiztopiaActionSchema,
  type QuiztopiaGameState,
} from "./types.ts";

const BuildingStatusSchema = z.enum(["dark", "bright", "won", "lost"]);

const DrawSchema = z.object({
  cardRef: z.string(),
  questionId: z.string(),
  categoryIndex: z.number().int().min(0).max(11),
  en: z.string(),
  de: z.string(),
  answerEn: z.string(),
  answerDe: z.string(),
  notesEn: z.string(),
  notesDe: z.string(),
});

const ReplayLogV2Schema = z.object({
  slug: z.literal("quiztopia"),
  formatVersion: z.literal(2),
  config: z.object({
    playerCount: z.number().int().min(1).max(6),
    seats: z.array(z.number().int().min(0).max(5)),
    difficulty: z.number().int().min(0).max(3),
    expert: z.boolean(),
    deck: z.enum(QUIZTOPIA_DECKS),
    seed: z.number().int(),
    language: z.enum(["en", "de"]).nullable(),
  }),
  deal: z.object({
    buildings: z.array(BuildingStatusSchema),
    drawPile: z.array(z.string()),
    helpDeck: z.array(z.object({ id: HelpCardIdSchema, used: z.boolean() })),
  }),
  moves: z.array(z.object({ seat: z.number().int(), action: QuiztopiaActionSchema })),
  draws: z.array(DrawSchema),
});

/** A question source holding only the sets this game drew; the rest of a card is a blank. */
function drawnSource(
  drawPile: readonly string[],
  draws: readonly z.infer<typeof DrawSchema>[],
): QuestionSource {
  const cards = new Map<string, QuestionCard>();
  for (const d of draws) {
    const known = cards.get(d.cardRef);
    const sets = known
      ? [...known.sets]
      : Array.from(
          { length: SETS_PER_CARD },
          (_, i): QuestionSet => ({
            questionId: "",
            categoryIndex: i,
            en: "",
            de: "",
            answerEn: "",
            answerDe: "",
            notesEn: "",
            notesDe: "",
          }),
        );
    const { cardRef, ...set } = d;
    sets[d.categoryIndex] = set;
    cards.set(cardRef, { ref: cardRef, cardId: cardRef, sets });
  }
  return {
    listCardRefs: () => drawPile,
    getCard: (ref) => cards.get(ref) ?? null,
  };
}

/**
 * What seat `seat` saw after each move of a saved Quiztopia game (first = the
 * fresh table, last = the game over), the server's own `buildPlayerView`.
 * Moves that changed nothing for the seat are folded together. `null` for a
 * v1 log or one that doesn't replay.
 */
export function replayViews(log: unknown, seat: number, _seatCount?: number): unknown[] | null {
  const parsed = ReplayLogV2Schema.safeParse(log);
  if (!parsed.success) return null;
  const { config, deal, moves, draws } = parsed.data;
  if (!config.seats.includes(seat)) return null;
  try {
    const source = drawnSource(deal.drawPile, draws);
    let gs: QuiztopiaGameState = createGame(
      {
        playerCount: config.playerCount,
        seats: config.seats,
        difficulty: config.difficulty,
        expert: config.expert,
        deck: config.deck,
        seed: config.seed,
        ...(config.language ? { language: config.language } : {}),
      },
      { source, rng: createRng(config.seed) },
    );
    gs = {
      ...gs,
      buildings: [...deal.buildings],
      drawPile: [...deal.drawPile],
      helpDeck: deal.helpDeck.map((c) => ({ ...c })),
    };

    const views: unknown[] = [];
    let last = "";
    const push = (state: QuiztopiaGameState) => {
      const view = buildPlayerView(state, seat);
      const key = JSON.stringify(view);
      if (key === last) return;
      last = key;
      views.push(view);
    };
    push(gs);
    for (const move of moves) {
      gs = applyAction(gs, move.seat, move.action, { source });
      push(gs);
    }
    return views;
  } catch {
    return null;
  }
}
