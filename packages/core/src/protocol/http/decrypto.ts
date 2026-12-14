import { z } from "zod";

// A member's Decrypto record over their latest finished online games, read
// from the games' replay logs on the server (`core/games/decrypto/record.ts`).

const Count = z.number().int().min(0);

export const DecryptoRecordSchema = z.object({
  games: Count,
  wins: Count,
  losses: Count,
  shared: Count,
  sent: Count,
  sentDecoded: Count,
  sentIntercepted: Count,
  decodes: Count,
  decodesExact: Count,
  intercepts: Count,
  interceptsExact: Count,
});
export type DecryptoRecordResponse = z.infer<typeof DecryptoRecordSchema>;

// Encrypt drills — `POST /api/games/decrypto/encrypt-drill`: a position from a
// real game (your keywords, your team's public tape, this round's code) and
// the three clues the player wrote; back, how fixed AI readers took them —
// your teammate decoding with the keywords, an interceptor from the tape alone.

const Digit = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
const Word = z.string().trim().min(1).max(40);
const DrillClue = z.string().trim().min(1).max(40);

export const EncryptDrillRequestSchema = z
  .object({
    keywords: z.tuple([Word, Word, Word, Word]),
    /** Per keyword digit 1–4, the earlier clues that meant it (the public tape). */
    tape: z
      .array(z.array(z.object({ round: z.number().int().min(1).max(8), clue: DrillClue })).max(8))
      .length(4),
    round: z.number().int().min(1).max(8),
    code: z.tuple([Digit, Digit, Digit]),
    clues: z.tuple([DrillClue, DrillClue, DrillClue]),
  })
  .refine((v) => new Set(v.code).size === 3, {
    message: "the code repeats a digit",
    path: ["code"],
  });
export type EncryptDrillRequest = z.infer<typeof EncryptDrillRequestSchema>;

const DrillRead = z.object({
  /** The code the reader named. */
  code: z.tuple([Digit, Digit, Digit]),
  /** Per clue, why the reader put it where it did (empty when it gave no reason). */
  reasons: z.tuple([z.string(), z.string(), z.string()]),
});
export type EncryptDrillRead = z.infer<typeof DrillRead>;

export const EncryptDrillResponseSchema = z.object({
  /** The AI level that read the clues (both readers). */
  reader: z.string(),
  decode: DrillRead,
  intercept: DrillRead,
});
export type EncryptDrillResponse = z.infer<typeof EncryptDrillResponseSchema>;
