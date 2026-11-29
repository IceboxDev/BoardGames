import { z } from "zod";

// The Decrypto Companion's whole game, as one value on the phone beside a
// physical game: the round, each team's tokens, this round's code cards and
// clues, the finished rounds' log, and the verdict once the rules give one.
// Pure — the screen dispatches, and draws a code with `drawCode()` before
// dispatching it, so the reducer is deterministic and tested on its own.
//
// Rules (rulebook pp. 3–5, 10): up to 8 rounds; no interception in round 1;
// a team with 2 interception tokens wins, with 2 miscommunication tokens
// loses; a conflict (one team both, both teams the same, or nobody by round 8)
// goes to points (+1 interception, −1 miscommunication), then to how many of
// the rivals' 4 keywords each team names, then the win is shared.
// The 3-player Interceptor variant: one team of 2 Encryptors draws one code
// per round; the Interceptor earns a token for every interception AND every
// miscommunication of theirs, and wins on 2 tokens within 5 rounds —
// otherwise the Encryptors win.

export type Mode = "standard" | "interceptor";
export type TeamIndex = 0 | 1;
export type TokenKind = "interception" | "miscommunication";

export const MAX_ROUNDS: Record<Mode, number> = { standard: 8, interceptor: 5 };
/** Each colour of token comes four to a box. */
export const TOKEN_CAP = 4;
export const UNDO_LIMIT = 40;
export const CLUE_MAX = 60;
export const NAME_MAX = 24;

// ── Codes ────────────────────────────────────────────────────────────────

const DigitSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export const CodeSchema = z
  .tuple([DigitSchema, DigitSchema, DigitSchema])
  .refine((c) => new Set(c).size === 3, "a code's three digits are distinct");
export type Code = z.infer<typeof CodeSchema>;

/** The 24 code cards of one deck: every ordered choice of 3 of the digits 1–4. */
export const ALL_CODES: readonly Code[] = (() => {
  const codes: Code[] = [];
  const digits = [1, 2, 3, 4] as const;
  for (const a of digits)
    for (const b of digits)
      for (const c of digits) if (a !== b && b !== c && a !== c) codes.push([a, b, c]);
  return codes;
})();

/** A uniform integer in [0, n) from the platform's CSPRNG (rejection sampling, no modulo bias). */
export function cryptoRandomInt(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const v = buf[0] ?? 0;
    if (v < limit) return v % n;
  }
}

/**
 * One card from a freshly shuffled deck — the deck is reshuffled every round,
 * so the same code can come up again. `randomInt` is injectable for tests.
 */
export function drawCode(randomInt: (n: number) => number = cryptoRandomInt): Code {
  const code = ALL_CODES[randomInt(ALL_CODES.length)];
  if (!code) throw new Error("randomInt returned an index outside the deck");
  return [...code];
}

export const formatCode = (code: Code): string => code.join(" · ");

// ── State ────────────────────────────────────────────────────────────────

const CluesSchema = z.tuple([z.string(), z.string(), z.string()]);

const TransmissionSchema = z.object({
  code: CodeSchema.nullable(),
  /** Shown to the whole table (step 7), not just held up by the Encryptor. */
  revealed: z.boolean(),
  clues: CluesSchema,
});
export type Transmission = z.infer<typeof TransmissionSchema>;

const TeamSchema = z.object({
  name: z.string().max(NAME_MAX),
  interceptions: z.number().int().min(0).max(TOKEN_CAP),
  miscommunications: z.number().int().min(0).max(TOKEN_CAP),
});
export type Team = z.infer<typeof TeamSchema>;

const VerdictSchema = z.object({
  /** The winning team, or `null` when the victory is shared. */
  winner: z.union([z.literal(0), z.literal(1)]).nullable(),
  by: z.enum(["tokens", "points", "keywords", "shared", "rounds"]),
});
export type Verdict = z.infer<typeof VerdictSchema>;

const LoggedRoundSchema = z.object({
  round: z.number().int().min(1),
  /** Index = team (one entry in the Interceptor variant: the Encryptors'). */
  transmissions: z.array(z.object({ code: CodeSchema.nullable(), clues: CluesSchema })),
});
export type LoggedRound = z.infer<typeof LoggedRoundSchema>;

const CoreSchema = z.object({
  mode: z.enum(["standard", "interceptor"]),
  /** Interceptor variant: team 0 = the Encryptors, team 1 = the Interceptor. */
  teams: z.tuple([TeamSchema, TeamSchema]),
  round: z.number().int().min(1),
  /** This round's code cards: one per team, or one in the Interceptor variant. */
  transmissions: z.array(TransmissionSchema).min(1).max(2),
  log: z.array(LoggedRoundSchema),
  phase: z.enum(["playing", "keywords", "over"]),
  /** The keyword tiebreak: how many of the rivals' 4 keywords each team named. */
  keywords: z.tuple([
    z.number().int().min(0).max(4).nullable(),
    z.number().int().min(0).max(4).nullable(),
  ]),
  verdict: VerdictSchema.nullable(),
});
type Core = z.infer<typeof CoreSchema>;

export const GameSchema = CoreSchema.extend({
  /** Earlier states, newest last — every token change and round end can be taken back. */
  undo: z.array(z.object({ label: z.string(), before: CoreSchema })).max(UNDO_LIMIT),
});
export type Game = z.infer<typeof GameSchema>;

export const DEFAULT_NAMES: Record<Mode, [string, string]> = {
  standard: ["White", "Black"],
  interceptor: ["Encryptors", "Interceptor"],
};

const blankTransmission = (): Transmission => ({
  code: null,
  revealed: false,
  clues: ["", "", ""],
});
const transmissionsFor = (mode: Mode): Transmission[] =>
  mode === "standard" ? [blankTransmission(), blankTransmission()] : [blankTransmission()];

export function newGame(mode: Mode, names: readonly [string, string]): Game {
  const name = (i: TeamIndex) => names[i].trim().slice(0, NAME_MAX) || DEFAULT_NAMES[mode][i];
  return {
    mode,
    teams: [
      { name: name(0), interceptions: 0, miscommunications: 0 },
      { name: name(1), interceptions: 0, miscommunications: 0 },
    ],
    round: 1,
    transmissions: transmissionsFor(mode),
    log: [],
    phase: "playing",
    keywords: [null, null],
    verdict: null,
    undo: [],
  };
}

// ── Rules ────────────────────────────────────────────────────────────────

/** Tiebreak points: +1 per interception, −1 per miscommunication. */
export const points = (team: Team): number => team.interceptions - team.miscommunications;

/** The Interceptor's tokens: their interceptions plus the Encryptors' miscommunications. */
export const interceptorTokens = (game: Pick<Core, "teams">): number =>
  game.teams[1].interceptions + game.teams[0].miscommunications;

/** Whether this token may change now (no interception in round 1; the variant's own counters). */
export function tokenAllowed(
  game: Core,
  team: TeamIndex,
  token: TokenKind,
  delta: 1 | -1,
): boolean {
  if (game.phase !== "playing") return false;
  if (game.mode === "interceptor") {
    const ok =
      (team === 1 && token === "interception") || (team === 0 && token === "miscommunication");
    if (!ok) return false;
  }
  const count = game.teams[team][token === "interception" ? "interceptions" : "miscommunications"];
  if (delta === -1) return count > 0;
  if (count >= TOKEN_CAP) return false;
  return !(token === "interception" && game.round === 1);
}

export type RoundEnd =
  | { status: "continue" }
  | { status: "keywords" }
  | { status: "over"; verdict: Verdict };

/** What the rules say once the current round has been played out. */
export function judgeRound(game: Pick<Core, "mode" | "teams" | "round">): RoundEnd {
  if (game.mode === "interceptor") {
    if (interceptorTokens(game) >= 2)
      return { status: "over", verdict: { winner: 1, by: "tokens" } };
    if (game.round >= MAX_ROUNDS.interceptor)
      return { status: "over", verdict: { winner: 0, by: "rounds" } };
    return { status: "continue" };
  }
  const won = game.teams.map((t) => t.interceptions >= 2);
  const lost = game.teams.map((t) => t.miscommunications >= 2);
  const conflict = won.some((w, i) => w && lost[i]) || (won[0] && won[1]) || (lost[0] && lost[1]);
  if (!conflict) {
    const winner = won.indexOf(true);
    if (winner >= 0)
      return { status: "over", verdict: { winner: winner as TeamIndex, by: "tokens" } };
    const loser = lost.indexOf(true);
    if (loser >= 0)
      return { status: "over", verdict: { winner: (1 - loser) as TeamIndex, by: "tokens" } };
    if (game.round < MAX_ROUNDS.standard) return { status: "continue" };
  }
  const [a, b] = game.teams.map(points) as [number, number];
  if (a !== b) return { status: "over", verdict: { winner: a > b ? 0 : 1, by: "points" } };
  return { status: "keywords" };
}

/** The last step of the tiebreak: most rival keywords named, else a shared win. */
export function judgeKeywords(a: number, b: number): Verdict {
  if (a === b) return { winner: null, by: "shared" };
  return { winner: a > b ? 0 : 1, by: "keywords" };
}

// ── Reducer ──────────────────────────────────────────────────────────────

export type GameAction =
  | { type: "new"; mode: Mode; names: readonly [string, string] }
  | { type: "draw"; team: TeamIndex; code: Code }
  | { type: "reveal"; team: TeamIndex; revealed: boolean }
  | { type: "clue"; team: TeamIndex; index: 0 | 1 | 2; text: string }
  | { type: "token"; team: TeamIndex; token: TokenKind; delta: 1 | -1 }
  | { type: "endRound" }
  | { type: "keywords"; team: TeamIndex; count: number }
  | { type: "undo" }
  | { type: "reset" };

function core(game: Game): Core {
  const { undo: _undo, ...rest } = game;
  return rest;
}

/** `next`, with `game` pushed as the state "Undo" returns to. */
function withUndo(game: Game, next: Core, label: string): Game {
  return { ...next, undo: [...game.undo, { label, before: core(game) }].slice(-UNDO_LIMIT) };
}

const setAt = <T>(list: readonly T[], i: number, value: T): T[] =>
  list.map((v, j) => (j === i ? value : v));

function patchTransmission(game: Game, team: TeamIndex, patch: Partial<Transmission>): Game {
  const current = game.transmissions[team];
  if (!current || game.phase !== "playing") return game;
  return { ...game, transmissions: setAt(game.transmissions, team, { ...current, ...patch }) };
}

function tokenLabel(game: Game, team: TeamIndex, token: TokenKind, delta: 1 | -1): string {
  return `${delta > 0 ? "+1" : "−1"} ${token} (${game.teams[team].name})`;
}

/** The game after one action; `null` = no game (before the first, after a reset). */
export function gameReducer(game: Game | null, action: GameAction): Game | null {
  if (action.type === "new") return newGame(action.mode, action.names);
  if (action.type === "reset" || game === null) return null;
  switch (action.type) {
    case "draw":
      // A card stays drawn for the round: redrawing would let an Encryptor fish for a code.
      if (game.transmissions[action.team]?.code) return game;
      return patchTransmission(game, action.team, { code: action.code, revealed: false });
    case "reveal":
      if (!game.transmissions[action.team]?.code) return game;
      return patchTransmission(game, action.team, { revealed: action.revealed });
    case "clue": {
      const t = game.transmissions[action.team];
      if (!t) return game;
      return patchTransmission(game, action.team, {
        clues: setAt(
          t.clues,
          action.index,
          action.text.slice(0, CLUE_MAX),
        ) as Transmission["clues"],
      });
    }
    case "token": {
      const { team, token, delta } = action;
      if (!tokenAllowed(game, team, token, delta)) return game;
      const key = token === "interception" ? "interceptions" : "miscommunications";
      const teams = [...game.teams] as Game["teams"];
      teams[team] = { ...teams[team], [key]: teams[team][key] + delta };
      return withUndo(game, { ...core(game), teams }, tokenLabel(game, team, token, delta));
    }
    case "endRound": {
      if (game.phase !== "playing") return game;
      const logged: LoggedRound = {
        round: game.round,
        transmissions: game.transmissions.map(({ code, clues }) => ({ code, clues })),
      };
      const log = [...game.log, logged];
      const end = judgeRound(game);
      const label = `end of round ${game.round}`;
      if (end.status === "continue")
        return withUndo(
          game,
          { ...core(game), log, round: game.round + 1, transmissions: transmissionsFor(game.mode) },
          label,
        );
      if (end.status === "keywords")
        return withUndo(game, { ...core(game), log, phase: "keywords" }, label);
      return withUndo(game, { ...core(game), log, phase: "over", verdict: end.verdict }, label);
    }
    case "keywords": {
      if (game.phase !== "keywords") return game;
      if (!Number.isInteger(action.count) || action.count < 0 || action.count > 4) return game;
      const keywords = setAt(game.keywords, action.team, action.count) as Game["keywords"];
      const [a, b] = keywords;
      if (a === null || b === null) return { ...game, keywords };
      return withUndo(
        game,
        { ...core(game), keywords, phase: "over", verdict: judgeKeywords(a, b) },
        "the keyword tiebreak",
      );
    }
    case "undo": {
      const last = game.undo.at(-1);
      if (!last) return game;
      return { ...last.before, undo: game.undo.slice(0, -1) };
    }
  }
}

/** The verdict in words ("White win", "Shared victory"). */
export function verdictTitle(game: Game, verdict: Verdict): string {
  if (verdict.winner === null) return "Shared victory";
  return `${game.teams[verdict.winner].name} win`;
}

/** Why the verdict fell that way, in one line. */
export function verdictReason(game: Game, verdict: Verdict): string {
  if (game.mode === "interceptor") {
    return verdict.winner === 1
      ? `Two tokens by round ${game.round}.`
      : `The Interceptor held ${interceptorTokens(game)} token${interceptorTokens(game) === 1 ? "" : "s"} after ${MAX_ROUNDS.interceptor} rounds.`;
  }
  const [a, b] = game.teams;
  switch (verdict.by) {
    case "tokens": {
      const w = verdict.winner === null ? a : game.teams[verdict.winner];
      const l = verdict.winner === null ? b : game.teams[1 - verdict.winner];
      if (w && w.interceptions >= 2) return "Two interceptions.";
      return `${l?.name ?? "The other team"} miscommunicated twice.`;
    }
    case "points":
      return `Tiebreak on points: ${points(a)} to ${points(b)}.`;
    case "keywords":
      return `Points level at ${points(a)}; keywords named ${game.keywords[0]} to ${game.keywords[1]}.`;
    case "shared":
      return `Level on points and on keywords named (${game.keywords[0]} each).`;
    case "rounds":
      return "The last round is over.";
  }
}

/**
 * A team's past clues filed under the keyword each one pointed at — the
 * bottom of the paper note sheet. `columns[k]` = keyword k+1's clues, oldest
 * first; a round whose code wasn't drawn here can't be filed and is skipped.
 */
export function cluesByKeyword(log: readonly LoggedRound[], team: TeamIndex): string[][] {
  const columns: string[][] = [[], [], [], []];
  for (const round of log) {
    const t = round.transmissions[team];
    if (!t?.code) continue;
    t.code.forEach((digit, i) => {
      const clue = t.clues[i]?.trim();
      if (clue) columns[digit - 1]?.push(clue);
    });
  }
  return columns;
}
