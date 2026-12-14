import { z } from "zod";

/**
 * One finished Connect 4 game, as stored: in the replay log (version 2) and
 * in a bridged BGA table's Match History record. Zod only, so the wire
 * protocol can import it without the rules.
 */

export const SeatSchema = z.union([z.literal(0), z.literal(1)]);
export const CellSchema = z.object({
  column: z.number().int().min(0),
  row: z.number().int().min(0),
});
export const END_REASONS = [
  "connect",
  "full",
  "repetition",
  "resign",
  "stalemate",
  "move-cap",
] as const;

export const MoveV1Schema = z.object({
  type: z.enum(["drop", "pop"]),
  column: z.number().int().min(0),
  row: z.number().int().min(0),
  player: SeatSchema,
});

export const Connect4GameRecordSchema = z.object({
  firstPlayer: SeatSchema,
  moves: z.array(MoveV1Schema.extend({ colour: SeatSchema })),
  winner: SeatSchema.nullable(),
  reason: z.enum(END_REASONS),
  resigned: SeatSchema.optional(),
  winningCells: z.array(CellSchema),
  opening: z.enum(["none", "pie", "swap"]),
  decision: z
    .object({ after: z.number().int().min(0), seat: SeatSchema, switched: z.boolean() })
    .optional(),
  seatColour: z.tuple([SeatSchema, SeatSchema]),
});
