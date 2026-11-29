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
