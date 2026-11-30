// Step-through replays for a PvP race: the seeded deal and every logged move
// (each card dealt, call, card picked, timeout, +3 ask, the end) re-applied with the
// machine's own steps (`replayContexts`), shown as the board both players saw.
// Log v1 kept only the seed and the result: null.

import { z } from "zod";
import { pvpView, replayContexts, type SetPvpMove } from "./pvp-machine";

const SeatSchema = z.union([z.literal(0), z.literal(1)]);

const MoveSchema: z.ZodType<SetPvpMove> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("deal"), at: z.number() }),
  z.object({ kind: z.literal("call"), seat: SeatSchema, duringDeal: z.boolean(), at: z.number() }),
  z.object({
    kind: z.literal("select"),
    seat: SeatSchema,
    cardId: z.number().int(),
    at: z.number(),
  }),
  z.object({ kind: z.literal("timeout"), at: z.number() }),
  z.object({ kind: z.literal("plus-three"), seat: SeatSchema, at: z.number() }),
  z.object({ kind: z.literal("end"), at: z.number() }),
]);

const ReplayLogV2Schema = z.object({
  formatVersion: z.literal(2),
  seed: z.number().int(),
  startedAt: z.number(),
  moves: z.array(MoveSchema),
});

/**
 * The board after each move of a saved PvP game, first = the empty table
 * before the deal, last = the game over. Both seats see the same board, so
 * `seat` only picks whose game this is. `null` for a v1 log.
 */
export function replayViews(log: unknown, _seat: number, _seatCount?: number): unknown[] | null {
  const parsed = ReplayLogV2Schema.safeParse(log);
  if (!parsed.success) return null;
  const { seed, startedAt, moves } = parsed.data;
  try {
    return replayContexts(seed, startedAt, moves).map(pvpView);
  } catch {
    return null;
  }
}
