// Encrypt drills: the player's three clues for a position from a real game,
// read by fixed AI readers exactly as a game would read them — the teammate
// decoding with the keywords, an interceptor from the public tape alone (its
// input never carries the keywords: `GuessInput.keywords` is null for an
// intercept). Two one-call reads, run side by side.

import type { GuessInput, RevealedClue } from "@boardgames/core/games/decrypto/ai/agent";
import { DECRYPTO_AI_MODELS } from "@boardgames/core/games/decrypto/ai/models";
import { checkClueLegality, normalizeClue } from "@boardgames/core/games/decrypto/rules";
import type { Code } from "@boardgames/core/games/decrypto/types";
import type {
  EncryptDrillRead,
  EncryptDrillRequest,
  EncryptDrillResponse,
} from "@boardgames/core/protocol";
import { guessAsNoted } from "../games/decrypto-agent.ts";

/** Both readers play at this level: one call each, the strongest one-call tier. */
export const DRILL_READER = "decrypto-hard";

/** The clues break a rule (the same check a game makes before sending). */
export class DrillClueProblem extends Error {}

/** The tape as the agent reads it: every revealed clue with its digit. */
export function drillRevealed(tape: EncryptDrillRequest["tape"]): RevealedClue[] {
  return tape.flatMap((lines, i) =>
    lines.map((l) => ({ round: l.round, clue: l.clue, digit: (i + 1) as 1 | 2 | 3 | 4 })),
  );
}

/** The two readers' inputs for a drill answer; throws `DrillClueProblem` on an illegal clue. */
export function drillInputs(drill: EncryptDrillRequest): {
  decode: GuessInput;
  intercept: GuessInput;
} {
  const used = drill.tape.flat().map((l) => normalizeClue(l.clue));
  const legality = checkClueLegality(drill.keywords, used, drill.clues, "en");
  if (!legality.ok) throw new DrillClueProblem(legality.reason);
  const base = {
    model: DRILL_READER,
    currentClues: drill.clues,
    targetRevealedClues: drillRevealed(drill.tape),
    pastDecodeMistakes: [],
    round: drill.round,
    language: "en" as const,
  };
  return {
    decode: { ...base, purpose: "decode", keywords: drill.keywords },
    // Type-level redaction as in a game: the interceptor never sees the keywords.
    intercept: { ...base, purpose: "intercept", keywords: null },
  };
}

function readOf(
  code: Code,
  picks: readonly { why: string | null }[] | undefined,
): EncryptDrillRead {
  const why = (i: number) => (picks?.[i]?.why ?? "").slice(0, 300);
  return { code: [...code] as EncryptDrillRead["code"], reasons: [why(0), why(1), why(2)] };
}

export async function readDrillClues(drill: EncryptDrillRequest): Promise<EncryptDrillResponse> {
  const inputs = drillInputs(drill);
  const [decode, intercept] = await Promise.all([
    guessAsNoted(DRILL_READER, inputs.decode),
    guessAsNoted(DRILL_READER, inputs.intercept),
  ]);
  return {
    reader: DECRYPTO_AI_MODELS.find((m) => m.id === DRILL_READER)?.label ?? "AI",
    decode: readOf(decode.code, decode.note.picks),
    intercept: readOf(intercept.code, intercept.note.picks),
  };
}
