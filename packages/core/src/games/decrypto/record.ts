import { z } from "zod";
import { ClueNoteSchema, GuessNoteSchema } from "./notes";
import { TEAM_BY_SEAT } from "./rules";

// A finished game as the replay log stores it (`machine.ts` getReplayLog),
// parsed at the wire boundary — the match-history replay and the player's
// record both read it. Fields added later are optional so older logs parse.

const DigitSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
const CodeSchema = z.tuple([DigitSchema, DigitSchema, DigitSchema]);
const TeamSchema = z.union([z.literal(0), z.literal(1)]);

const LoggedTransmissionSchema = z.object({
  team: TeamSchema,
  encryptor: z.number().int().min(0),
  code: CodeSchema,
  clues: z.tuple([z.string(), z.string(), z.string()]).nullable(),
  skipped: z.boolean(),
  skipReason: z.enum(["timer", "ai"]).nullable().optional(),
  decodeGuess: CodeSchema.nullable(),
  interceptGuess: CodeSchema.nullable(),
  interceptRequired: z.boolean(),
  resolved: z.object({ intercepted: z.boolean(), miscommunicated: z.boolean() }).nullable(),
  encryptNote: ClueNoteSchema.nullable().optional().catch(null),
  decodeNote: GuessNoteSchema.nullable().optional().catch(null),
  interceptNote: GuessNoteSchema.nullable().optional().catch(null),
});
export type LoggedTransmission = z.infer<typeof LoggedTransmissionSchema>;

export const DecryptoReplayLogSchema = z.object({
  formatVersion: z.literal(1),
  variant: z.enum(["standard", "interceptor"]),
  /** Logs from before the German deck (2026-12-01) carry none: English. */
  language: z.enum(["en", "de"]).optional(),
  seed: z.number(),
  keywords: z.tuple([z.array(z.string()).nullable(), z.array(z.string()).nullable()]),
  rounds: z.array(
    z.object({ round: z.number().int(), transmissions: z.array(LoggedTransmissionSchema) }),
  ),
  result: z.object({
    winner: TeamSchema.optional(),
    reason: z.string(),
    points: z.tuple([z.number(), z.number()]),
    rounds: z.number().int(),
    tiebreak: z
      .object({
        guesses: z.tuple([z.array(z.string()), z.array(z.string())]),
        correct: z.tuple([z.number(), z.number()]),
      })
      .optional(),
  }),
  playerCount: z.number().int().min(3).max(8),
  /** Per seat, the AI tier, or null for a person (logs from 2026-11-26 on). */
  aiModels: z.array(z.string().nullable()).optional(),
});
export type DecryptoReplayLog = z.infer<typeof DecryptoReplayLogSchema>;

/** The team a seat played on in a logged game. */
export function seatTeam(log: Pick<DecryptoReplayLog, "variant">, seat: number): 0 | 1 {
  if (log.variant === "interceptor") return seat === 2 ? 1 : 0;
  return TEAM_BY_SEAT[seat] ?? 0;
}

/** One player's Decrypto record over their finished games. */
export interface DecryptoRecord {
  games: number;
  wins: number;
  losses: number;
  shared: number;
  /** Transmissions the player encrypted: how many their team decoded, how many the rivals intercepted. */
  sent: number;
  sentDecoded: number;
  sentIntercepted: number;
  /** Their team's codes they decoded (as a decoder), exact. */
  decodes: number;
  decodesExact: number;
  /** The rivals' codes their team tried to intercept, exact. */
  intercepts: number;
  interceptsExact: number;
}

const same = (a: readonly number[] | null, b: readonly number[]) => a?.every((d, i) => d === b[i]);

/** Tally a player's record from their games' logs and the seat they held in each. */
export function playerRecord(games: { log: DecryptoReplayLog; seat: number }[]): DecryptoRecord {
  const r: DecryptoRecord = {
    games: 0,
    wins: 0,
    losses: 0,
    shared: 0,
    sent: 0,
    sentDecoded: 0,
    sentIntercepted: 0,
    decodes: 0,
    decodesExact: 0,
    intercepts: 0,
    interceptsExact: 0,
  };
  for (const { log, seat } of games) {
    const team = seatTeam(log, seat);
    r.games += 1;
    if (log.result.winner === undefined) r.shared += 1;
    else if (log.result.winner === team) r.wins += 1;
    else r.losses += 1;
    for (const round of log.rounds) {
      for (const t of round.transmissions) {
        if (!t.resolved) continue;
        if (t.team === team && t.encryptor === seat) {
          r.sent += 1;
          if (!t.resolved.miscommunicated) r.sentDecoded += 1;
          if (t.resolved.intercepted) r.sentIntercepted += 1;
        } else if (t.team === team && t.decodeGuess !== null) {
          r.decodes += 1;
          if (same(t.decodeGuess, t.code)) r.decodesExact += 1;
        } else if (t.team !== team && t.interceptRequired && t.interceptGuess !== null) {
          r.intercepts += 1;
          if (same(t.interceptGuess, t.code)) r.interceptsExact += 1;
        }
      }
    }
  }
  return r;
}
