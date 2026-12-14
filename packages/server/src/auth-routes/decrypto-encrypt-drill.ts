// Decrypto encrypt drills — `POST /api/games/decrypto/encrypt-drill`: the
// player's clues for a drill position in, two AI reads out
// (`lib/decrypto-encrypt-drill.ts`). Metered in `server.ts`: each answer is
// two paid model calls.

import { EncryptDrillRequestSchema, EncryptDrillResponseSchema } from "@boardgames/core/protocol";
import { authedApp } from "../auth/index.ts";
import { AiConfigError, aiAvailable } from "../lib/ai";
import { DrillClueProblem, readDrillClues } from "../lib/decrypto-encrypt-drill.ts";
import { errorResponse, zJsonBody } from "../lib/error-response.ts";

export const decryptoEncryptDrillRoutes = authedApp();

decryptoEncryptDrillRoutes.post("/", zJsonBody(EncryptDrillRequestSchema), async (c) => {
  if (!aiAvailable()) {
    return errorResponse(c, 503, "The AI readers aren't available right now", "AI_UNAVAILABLE");
  }
  try {
    const read = await readDrillClues(c.req.valid("json"));
    return c.json(EncryptDrillResponseSchema.parse(read));
  } catch (err) {
    if (err instanceof DrillClueProblem) return errorResponse(c, 422, err.message, "ILLEGAL_CLUE");
    if (err instanceof AiConfigError) return errorResponse(c, 503, err.message, "AI_UNAVAILABLE");
    console.error("[decrypto-encrypt-drill] failed:", err);
    return errorResponse(c, 502, "The readers didn't answer — try again", "READ_FAILED");
  }
});
