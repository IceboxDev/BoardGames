// Step-through replays for the online game: every action of a finished game,
// re-applied from the seed, and what one room seat saw after each.
//
// The log (`BotcReplayLog`) has always kept every applied action with its seat
// and time, so every saved game rebuilds: `createOnlineGame` from the seed,
// then per entry the vote's clock hand up to that moment (`tickVote`) and the
// action itself (`applyOnline`). What isn't logged — a seat's connection
// coming and going — never changes what the town knows, so the last step is
// the saved final state itself (exactly what the town saw when it ended).

import { z } from "zod";
import { BotcConfigSchema } from "./manifest.ts";
import { OnlineActionSchema } from "./online/actions.ts";
import { applyOnline, tickVote } from "./online/apply.ts";
import { createOnlineGame } from "./online/create.ts";
import { type BotcOnline, BotcOnlineSchema, LoggedActionSchema } from "./online/state.ts";
import { viewFor } from "./online/view.ts";

/** Only what the rebuild needs — `final` is read on its own, so an older state shape still steps. */
const ReplayInputSchema = z.object({
  formatVersion: z.literal(1),
  seed: z.number().int(),
  config: BotcConfigSchema,
  names: z.array(z.string()),
  actions: z.array(LoggedActionSchema),
  final: z.unknown(),
});

/**
 * What room seat `seat` saw after each step of a saved online game (the
 * Storyteller, seat 0, sees the Grimoire), first = the table before anyone
 * moved, last = the game as it ended. Steps that changed nothing for that
 * seat are folded together. `null` when the log can't be read.
 */
export function replayViews(log: unknown, seat: number, _seatCount?: number): unknown[] | null {
  const parsed = ReplayInputSchema.safeParse(log);
  if (!parsed.success) return null;
  const { seed, config, names, actions } = parsed.data;
  if (seat < 0 || seat >= names.length) return null;

  const views: unknown[] = [];
  let last = "";
  const push = (game: BotcOnline) => {
    const view = viewFor(game, seat);
    const key = JSON.stringify(view);
    if (key === last) return;
    last = key;
    views.push(view);
  };

  let game = createOnlineGame({ names, config, seed });
  push(game);
  for (const entry of actions) {
    const action = OnlineActionSchema.safeParse(entry.action);
    if (!action.success) continue;
    game = tickVote(game, entry.at);
    const result = applyOnline(game, entry.seat, action.data, entry.at);
    if (!result.ok) continue;
    game = result.game;
    push(game);
  }

  const final = BotcOnlineSchema.safeParse(parsed.data.final);
  if (final.success) push(final.data);
  return views;
}
