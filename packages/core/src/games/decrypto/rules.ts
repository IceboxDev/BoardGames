import { type Rng, shuffle } from "../../lib/rng";
import type {
  Code,
  DecodeMistake,
  DecryptoAction,
  DecryptoContext,
  DecryptoLanguage,
  DecryptoResult,
  DecryptoVariant,
  DecryptoViewPhase,
  Digit,
  DraftCode,
  GuessPurpose,
  RevealedClueView,
  Team,
  TeamState,
  Transmission,
} from "./types";
import { INTERCEPTOR_MAX_ROUNDS, STANDARD_MAX_ROUNDS, TOKENS_TO_WIN } from "./types";
import { DECRYPTO_WORDS } from "./words";
import { DECRYPTO_WORDS_DE } from "./words-de";

// ---------------------------------------------------------------------------
// Decrypto pure rules. Single source of truth for legality, eligibility,
// resolution, and win evaluation — consumed by the machine's guards, the
// validators, the player views, AND the AI sanitizer, so the four can never
// disagree.
// ---------------------------------------------------------------------------

/** All 24 ordered triples of distinct digits 1–4 — the entire code deck. */
export const ALL_CODES: readonly Code[] = (() => {
  const codes: Code[] = [];
  const digits: Digit[] = [1, 2, 3, 4];
  for (const a of digits)
    for (const b of digits)
      for (const c of digits) {
        if (a !== b && a !== c && b !== c) codes.push([a, b, c]);
      }
  return codes;
})();

export function isValidCode(value: unknown): value is Code {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    ALL_CODES.some((code) => code.every((d, i) => d === value[i]))
  );
}

export function drawCode(rng: Rng): Code {
  const code = ALL_CODES[Math.floor(rng() * ALL_CODES.length)] ?? ALL_CODES[0];
  return [...code] as unknown as Code;
}

export function codesEqual(a: Code | null, b: Code | null): boolean {
  return a != null && b != null && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export function maxRounds(variant: DecryptoVariant): number {
  return variant === "interceptor" ? INTERCEPTOR_MAX_ROUNDS : STANDARD_MAX_ROUNDS;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export interface SetupInput {
  variant: DecryptoVariant;
  /** Which keyword deck to deal from (default English). */
  language?: DecryptoLanguage;
  /** Seat lists per team; variant team 1 is the solo interceptor. */
  teamPlayers: [number[], number[]];
  rng: Rng;
}

export function buildTeams(input: SetupInput): [TeamState, TeamState] {
  const deck = shuffle(input.language === "de" ? DECRYPTO_WORDS_DE : DECRYPTO_WORDS, input.rng);
  const draw = (offset: number): [string, string, string, string] =>
    deck.slice(offset, offset + 4) as [string, string, string, string];
  const team = (t: Team): TeamState => ({
    players: input.teamPlayers[t],
    keywords: input.variant === "interceptor" && t === 1 ? null : draw(t * 4),
    interceptions: 0,
    miscommunications: 0,
    usedClues: [],
    rivalNotes: ["", "", "", ""],
  });
  return [team(0), team(1)];
}

/**
 * The team of each seat index at a standard table, fixed whatever the table's
 * size so a seat's name never changes: White 1, White 2, Black 1, Black 2,
 * then White 3, Black 3, White 4, Black 4. Four seats is the classic
 * [0,1] v [2,3]; eight is two teams of four.
 */
export const TEAM_BY_SEAT: readonly Team[] = [0, 0, 1, 1, 0, 1, 0, 1];

/** Seat layout: standard = the teams of `TEAM_BY_SEAT`; variant = [0,1] vs interceptor seat 2. */
export function defaultTeamPlayers(
  variant: DecryptoVariant,
  seats: number = playerCount(variant),
): [number[], number[]] {
  if (variant === "interceptor") return [[0, 1], [2]];
  const teams: [number[], number[]] = [[], []];
  for (let seat = 0; seat < seats; seat++) teams[TEAM_BY_SEAT[seat] ?? 0].push(seat);
  return teams;
}

/** The base table size of a variant (standard tables seat 4–8). */
export function playerCount(variant: DecryptoVariant): number {
  return variant === "interceptor" ? 3 : 4;
}

export function teamOf(ctx: DecryptoContext, seat: number): Team | null {
  if (ctx.teams[0].players.includes(seat)) return 0;
  if (ctx.teams[1].players.includes(seat)) return 1;
  return null;
}

/** Round-robin encryptor: derived from the round number, so no rotation state. */
export function encryptorFor(team: TeamState, round: number): number {
  return team.players[(round - 1) % team.players.length] as number;
}

/** Build this round's transmissions (one per encrypting team). */
export function buildRoundTransmissions(ctx: DecryptoContext, round: number): Transmission[] {
  const encryptingTeams: Team[] = ctx.variant === "interceptor" ? [0] : [0, 1];
  return encryptingTeams.map((team) => ({
    team,
    encryptor: encryptorFor(ctx.teams[team], round),
    code: drawCode(ctx.rng),
    clues: null,
    skipped: false,
    skipReason: null,
    decodeDraft: [null, null, null],
    interceptDraft: [null, null, null],
    decodeGuess: null,
    interceptGuess: null,
    interceptRequired: round > 1,
    resolved: null,
    encryptNote: null,
    decodeNote: null,
    interceptNote: null,
    proposals: { decode: null, intercept: null },
    advice: { decode: null, intercept: null },
  }));
}

// ---------------------------------------------------------------------------
// Clue legality (mechanical rules only)
// ---------------------------------------------------------------------------

/** Lowercase, trim, collapse internal whitespace — the comparison form of a clue. */
export function normalizeClue(clue: string): string {
  return clue.trim().toLowerCase().replace(/\s+/g, " ");
}

/** A normalized clue's words — what the keyword rule compares (any script's letters, ß included). */
export function clueWords(normalized: string): string[] {
  return normalized.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0);
}

/** The comparison form of a word: lowercase, umlauts and ß spelled out (Bär = BAER). */
export function foldKeyword(word: string): string {
  return word
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue");
}

/** Plural and case endings a keyword may carry inside a clue: English adds -s; German -e, -en, -er, -n, -s, -es, -ern, -nen. */
const KEYWORD_ENDINGS: Record<DecryptoLanguage, readonly string[]> = {
  en: ["", "s"],
  de: ["", "s", "e", "es", "en", "n", "er", "ern", "nen"],
};

/** Whether a clue uses `keyword` as one of its words (folded, plural endings included). */
export function clueContainsKeyword(
  clue: string,
  keyword: string,
  language: DecryptoLanguage = "en",
): boolean {
  const kw = foldKeyword(keyword);
  const endings = KEYWORD_ENDINGS[language];
  return clueWords(foldKeyword(clue)).some((word) => endings.some((e) => word === kw + e));
}

export type ClueLegality = { ok: true } | { ok: false; reason: string };

/**
 * The mechanically-enforced clue rules: non-empty, no exact (case-insensitive)
 * reuse of a clue this team already gave, the three clues mutually distinct,
 * and no team keyword appearing as a word of a clue (simple plural included).
 * Semantic rules — translations, phonetics, private knowledge — stay
 * honor-system, exactly as at a physical table.
 */
export function checkClueLegality(
  keywords: readonly string[] | null,
  usedClues: readonly string[],
  clues: readonly [string, string, string],
  language: DecryptoLanguage = "en",
): ClueLegality {
  const normalized = clues.map(normalizeClue);
  for (let i = 0; i < 3; i++) {
    const clue = normalized[i] as string;
    if (clue.length === 0) {
      return { ok: false, reason: `clue ${i + 1} is empty` };
    }
    if (usedClues.includes(clue)) {
      return { ok: false, reason: `clue ${i + 1} reuses a clue your team already gave` };
    }
    if (normalized.indexOf(clue) !== i) {
      return {
        ok: false,
        reason: `clues ${normalized.indexOf(clue) + 1} and ${i + 1} are identical`,
      };
    }
    for (const keyword of keywords ?? []) {
      if (clueContainsKeyword(clue, keyword, language)) {
        return { ok: false, reason: `clue ${i + 1} contains your keyword "${keyword}"` };
      }
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Phase eligibility
// ---------------------------------------------------------------------------

/** Teams whose encryptor still owes clues this round. */
export function pendingClueTransmissions(ctx: DecryptoContext): Transmission[] {
  return ctx.current.filter((t) => !t.skipped && t.clues === null);
}

export function allCluesDone(ctx: DecryptoContext): boolean {
  return ctx.current.every((t) => t.skipped || t.clues !== null);
}

export function currentTransmission(ctx: DecryptoContext): Transmission | null {
  return ctx.current[ctx.txIdx] ?? null;
}

/** Seats allowed to guess for `purpose` on transmission `tx`. */
export function eligibleSeats(
  ctx: DecryptoContext,
  tx: Transmission,
  purpose: GuessPurpose,
): number[] {
  if (purpose === "decode") {
    return ctx.teams[tx.team].players.filter((seat) => seat !== tx.encryptor);
  }
  const opponent = (1 - tx.team) as Team;
  return ctx.teams[opponent].players;
}

export function isGuessCommitted(tx: Transmission, purpose: GuessPurpose): boolean {
  return (purpose === "decode" ? tx.decodeGuess : tx.interceptGuess) !== null;
}

/** The guess purposes still owed on the resolving transmission. */
export function pendingGuessPurposes(tx: Transmission): GuessPurpose[] {
  if (tx.skipped) return [];
  const pending: GuessPurpose[] = [];
  if (tx.decodeGuess === null) pending.push("decode");
  if (tx.interceptRequired && tx.interceptGuess === null) pending.push("intercept");
  return pending;
}

export function allGuessesDone(tx: Transmission): boolean {
  return pendingGuessPurposes(tx).length === 0;
}

/** A purpose is AI-driven iff no eligible seat for it is human. */
export function guessDrivenByAi(
  ctx: DecryptoContext,
  tx: Transmission,
  purpose: GuessPurpose,
): boolean {
  const seats = eligibleSeats(ctx, tx, purpose);
  return seats.length > 0 && seats.every((seat) => !ctx.humanPlayers.includes(seat));
}

export function isAiSeat(ctx: DecryptoContext, seat: number): boolean {
  return !ctx.humanPlayers.includes(seat);
}

export function isAway(ctx: DecryptoContext, seat: number): boolean {
  return ctx.away.some((a) => a.seat === seat);
}

/** The people at the table now (a dropped connection doesn't count). */
export function presentHumans(ctx: DecryptoContext): number[] {
  return ctx.humanPlayers.filter((seat) => !isAway(ctx, seat));
}

/** The people who must agree before a team's guess for `purpose` is committed. */
export function guessVoters(
  ctx: DecryptoContext,
  tx: Transmission,
  purpose: GuessPurpose,
): number[] {
  const present = presentHumans(ctx);
  return eligibleSeats(ctx, tx, purpose).filter((seat) => present.includes(seat));
}

/**
 * The AI teammate a person may ask for its read on `purpose`: an AI seat
 * eligible for the same guess (an AI decides alone only when no person can).
 */
export function adviserFor(
  ctx: DecryptoContext,
  tx: Transmission,
  purpose: GuessPurpose,
): number | null {
  const seats = eligibleSeats(ctx, tx, purpose);
  if (!seats.some((seat) => ctx.humanPlayers.includes(seat))) return null;
  return seats.find((seat) => isAiSeat(ctx, seat)) ?? null;
}

/** Whether `seat` may ask its AI teammate about `purpose` on the live transmission. */
export function canAskTeammate(ctx: DecryptoContext, seat: number, purpose: GuessPurpose): boolean {
  const tx = currentTransmission(ctx);
  if (!tx || tx.skipped || tx.clues === null || isGuessCommitted(tx, purpose)) return false;
  if (purpose === "intercept" && !tx.interceptRequired) return false;
  if (!eligibleSeats(ctx, tx, purpose).includes(seat) || isAiSeat(ctx, seat)) return false;
  return adviserFor(ctx, tx, purpose) !== null && tx.advice[purpose] === null;
}

// ---------------------------------------------------------------------------
// Presence (rooms): a person who drops may be handed to an AI stand-in
// ---------------------------------------------------------------------------

/** The AI level a stand-in plays at: the table's own, else `fallback`. */
export function standInTier(ctx: DecryptoContext, fallback: string): string {
  const tier = ctx.aiModels.find((m, seat) => m != null && !ctx.standIns.includes(seat));
  return tier ?? fallback;
}

export function markAway(ctx: DecryptoContext, seat: number, now: number): CtxPatch {
  const person = ctx.humanPlayers.includes(seat) || ctx.standIns.includes(seat);
  if (!person || isAway(ctx, seat)) return {};
  return { away: [...ctx.away, { seat, since: now }] };
}

/** The person is back: their seat is theirs again (a stand-in's move in flight may still land). */
export function markBack(ctx: DecryptoContext, seat: number): CtxPatch {
  const away = ctx.away.filter((a) => a.seat !== seat);
  if (!ctx.standIns.includes(seat)) return { away };
  const aiModels = ctx.aiModels.slice();
  aiModels[seat] = null;
  return {
    away,
    aiModels,
    standIns: ctx.standIns.filter((s) => s !== seat),
    humanPlayers: [...ctx.humanPlayers, seat].sort((a, b) => a - b),
  };
}

/** When `seat` may be handed to the AI, or null when its person isn't away. */
export function handoverAt(ctx: DecryptoContext, seat: number): number | null {
  if (ctx.standIns.includes(seat)) return null;
  const away = ctx.away.find((a) => a.seat === seat);
  return away ? away.since + ctx.beats.handover : null;
}

/** Why `by` can't hand `seat` to the AI at `now`, or null. */
export function handOverProblem(
  ctx: DecryptoContext,
  by: number,
  seat: number,
  now: number,
): string | null {
  if (ctx.result !== null && ctx.tiebreak === null) return "the game is over";
  if (!ctx.humanPlayers.includes(by) || isAway(ctx, by)) {
    return "only a person at the table can do that";
  }
  if (seat === by || !ctx.humanPlayers.includes(seat)) return "pick someone else's seat";
  const at = handoverAt(ctx, seat);
  if (at === null) return "that player is still here";
  if (now < at) return `give them ${Math.ceil((at - now) / 1000)} s more to come back`;
  return null;
}

/** An AI (at the table's level) plays `seat` until its person returns. */
export function handOver(ctx: DecryptoContext, seat: number, fallbackTier: string): CtxPatch {
  const aiModels = ctx.aiModels.slice();
  aiModels[seat] = standInTier(ctx, fallbackTier);
  return {
    aiModels,
    humanPlayers: ctx.humanPlayers.filter((s) => s !== seat),
    standIns: [...ctx.standIns, seat],
  };
}

/**
 * Team chat: own team only, at least two members, and never while this seat
 * is the encryptor of a live (unresolved, unskipped) transmission — the
 * rulebook bars the encryptor from their team's discussion until reveal.
 */
export function chatAllowed(ctx: DecryptoContext, seat: number): boolean {
  const team = teamOf(ctx, seat);
  if (team === null) return false;
  if (ctx.teams[team].players.length < 2) return false;
  return !ctx.current.some((t) => t.encryptor === seat && !t.skipped && t.resolved === null);
}

// ---------------------------------------------------------------------------
// Resolution & win evaluation
// ---------------------------------------------------------------------------

/**
 * Resolve the transmission in place-copy style: compare guesses, mark
 * outcomes, and award ALL tokens for it (a skipped transmission counts as a
 * miscommunication; both outcomes can co-occur). Variant: the interceptor
 * gains a token on an exact intercept AND another when the team's decode
 * fails — both official rules, both applicable in the same round.
 */
export function resolveTransmission(ctx: DecryptoContext): {
  current: Transmission[];
  teams: [TeamState, TeamState];
} {
  const tx = currentTransmission(ctx);
  if (!tx || tx.resolved !== null) return { current: ctx.current, teams: ctx.teams };

  const intercepted = tx.interceptRequired && codesEqual(tx.interceptGuess, tx.code);
  const miscommunicated = tx.skipped || !codesEqual(tx.decodeGuess, tx.code);

  const teams = ctx.teams.map((t) => ({ ...t })) as [TeamState, TeamState];
  const opponent = (1 - tx.team) as Team;
  if (miscommunicated) teams[tx.team].miscommunications += 1;
  if (ctx.variant === "interceptor") {
    // Both award paths feed the interceptor's single token pool.
    if (intercepted) teams[1].interceptions += 1;
    if (miscommunicated) teams[1].interceptions += 1;
  } else if (intercepted) {
    teams[opponent].interceptions += 1;
  }

  const current = ctx.current.map((t, i) =>
    i === ctx.txIdx ? { ...t, resolved: { intercepted, miscommunicated } } : t,
  );
  return { current, teams };
}

export function pointsFor(team: TeamState): number {
  return team.interceptions - team.miscommunications;
}

/**
 * End-of-round evaluation — the ONLY place win/loss is checked, after both
 * transmissions resolve (tokens from the whole round count together, and the
 * simultaneous-threshold cases fall through to the points tiebreak).
 */
export function evaluateRoundEnd(ctx: DecryptoContext): DecryptoResult | null {
  const points: [number, number] = [pointsFor(ctx.teams[0]), pointsFor(ctx.teams[1])];
  const base = { points, rounds: ctx.round };

  if (ctx.variant === "interceptor") {
    if (ctx.teams[1].interceptions >= TOKENS_TO_WIN) {
      return { winner: 1, reason: "interceptor-tokens", ...base };
    }
    if (ctx.round >= INTERCEPTOR_MAX_ROUNDS) {
      return { winner: 0, reason: "survived", ...base };
    }
    return null;
  }

  const won = ctx.teams.map((t) => t.interceptions >= TOKENS_TO_WIN);
  const lost = ctx.teams.map((t) => t.miscommunications >= TOKENS_TO_WIN);
  const ambiguous =
    (won[0] && lost[0]) || (won[1] && lost[1]) || (won[0] && won[1]) || (lost[0] && lost[1]);

  if (!ambiguous) {
    if (won[0] || lost[1])
      return { winner: 0, reason: won[0] ? "interceptions" : "miscommunications", ...base };
    if (won[1] || lost[0])
      return { winner: 1, reason: won[1] ? "interceptions" : "miscommunications", ...base };
    if (ctx.round < STANDARD_MAX_ROUNDS) return null;
  }

  // Simultaneous thresholds, or the round-8 hard stop: points tiebreak, then shared.
  if (points[0] > points[1]) return { winner: 0, reason: "points", ...base };
  if (points[1] > points[0]) return { winner: 1, reason: "points", ...base };
  return { reason: "shared", ...base };
}

// ---------------------------------------------------------------------------
// Revealed-clue history (the public note sheet + the AI's deduction material)
// ---------------------------------------------------------------------------

/** Every clue of `team` whose digit has been revealed, oldest first. */
export function revealedCluesFor(ctx: DecryptoContext, team: Team): RevealedClueView[] {
  const out: RevealedClueView[] = [];
  const scan = (transmissions: Transmission[], round: number) => {
    for (const t of transmissions) {
      if (t.team !== team || t.resolved === null || t.clues === null) continue;
      t.clues.forEach((clue, i) => {
        out.push({ round, clue, digit: t.code[i] as Digit });
      });
    }
  };
  for (const record of ctx.history) scan(record.transmissions, record.round);
  scan(ctx.current, ctx.round);
  return out;
}

/**
 * Every position where `team` decoded its own transmission wrongly, oldest
 * first — the content behind each miscommunication token. Feeds the agents
 * (an encryptor disambiguates exactly the keywords its decoder confused) and
 * is derivable by every player at the table, so it leaks nothing.
 */
export function decodeMistakesFor(ctx: DecryptoContext, team: Team): DecodeMistake[] {
  const out: DecodeMistake[] = [];
  const scan = (transmissions: Transmission[], round: number) => {
    for (const t of transmissions) {
      if (t.team !== team || t.resolved === null || t.clues === null) continue;
      if (!t.resolved.miscommunicated) continue;
      t.clues.forEach((clue, i) => {
        const meant = t.code[i] as Digit;
        const guessed = t.decodeGuess?.[i] ?? null;
        if (guessed !== meant) out.push({ round, clue, meantDigit: meant, decodedAs: guessed });
      });
    }
  };
  for (const record of ctx.history) scan(record.transmissions, record.round);
  scan(ctx.current, ctx.round);
  return out;
}

// ---------------------------------------------------------------------------
// Engine transitions — throw on illegal input; the machine wraps them in
// `safeApply` and `validateAction` pre-rejects with the same predicates.
// ---------------------------------------------------------------------------

type CtxPatch = Partial<DecryptoContext>;

export function applySubmitClues(
  ctx: DecryptoContext,
  seat: number,
  clues: [string, string, string],
): CtxPatch {
  const idx = ctx.current.findIndex((t) => !t.skipped && t.clues === null && t.encryptor === seat);
  const tx = ctx.current[idx];
  if (!tx) throw new Error("you have no clues to give right now");
  const team = ctx.teams[tx.team];
  const legality = checkClueLegality(team.keywords, team.usedClues, clues, ctx.language);
  if (!legality.ok) throw new Error(legality.reason);

  const trimmed = clues.map((c) => c.trim()) as [string, string, string];
  const teams = ctx.teams.map((t, i) =>
    i === tx.team ? { ...t, usedClues: [...t.usedClues, ...trimmed.map(normalizeClue)] } : t,
  ) as [TeamState, TeamState];
  const current = ctx.current.map((t, i) => (i === idx ? { ...t, clues: trimmed } : t));
  return { current, teams };
}

export function applyDraft(
  ctx: DecryptoContext,
  seat: number,
  purpose: GuessPurpose,
  slot: 0 | 1 | 2,
  digit: Digit | null,
): CtxPatch {
  const tx = currentTransmission(ctx);
  if (!tx || tx.skipped || tx.clues === null) throw new Error("nothing to guess right now");
  if (!eligibleSeats(ctx, tx, purpose).includes(seat)) {
    throw new Error("you are not part of this guess");
  }
  if (purpose === "intercept" && !tx.interceptRequired) {
    throw new Error("no interception attempts in round 1");
  }
  if (isGuessCommitted(tx, purpose)) throw new Error("your team already committed its guess");

  const key = purpose === "decode" ? "decodeDraft" : "interceptDraft";
  const draft = [...tx[key]] as DraftCode;
  draft[slot] = digit;
  // A changed draft is a new idea: any agreement to the old code lapses.
  const proposals = { ...tx.proposals, [purpose]: null };
  const current = ctx.current.map((t, i) =>
    i === ctx.txIdx ? { ...t, [key]: draft, proposals } : t,
  );
  return { current };
}

export function applyGuess(
  ctx: DecryptoContext,
  seat: number,
  purpose: GuessPurpose,
  code: Code,
): CtxPatch {
  const tx = currentTransmission(ctx);
  if (!tx || tx.skipped || tx.clues === null) throw new Error("nothing to guess right now");
  if (!eligibleSeats(ctx, tx, purpose).includes(seat)) {
    throw new Error("you are not part of this guess");
  }
  if (purpose === "intercept" && !tx.interceptRequired) {
    throw new Error("no interception attempts in round 1");
  }
  if (isGuessCommitted(tx, purpose)) throw new Error("your team already committed its guess");
  if (!isValidCode(code)) throw new Error("a code is three different digits from 1 to 4");

  const key = purpose === "decode" ? "decodeGuess" : "interceptGuess";
  const current = ctx.current.map((t, i) =>
    i === ctx.txIdx ? { ...t, [key]: [...code] as Code } : t,
  );
  return { current };
}

/**
 * A person transmits the team's answer. Alone (or the only person present on
 * the guess) it commits at once; with teammates at the table it is a
 * proposal, committed once every person present agrees to the same code.
 */
export function applyProposal(
  ctx: DecryptoContext,
  seat: number,
  purpose: GuessPurpose,
  code: Code,
): CtxPatch {
  const tx = currentTransmission(ctx);
  if (!tx || tx.skipped || tx.clues === null) throw new Error("nothing to guess right now");
  const voters = guessVoters(ctx, tx, purpose);
  if (voters.length <= 1) return applyGuess(ctx, seat, purpose, code);
  if (!eligibleSeats(ctx, tx, purpose).includes(seat)) {
    throw new Error("you are not part of this guess");
  }
  if (isGuessCommitted(tx, purpose)) throw new Error("your team already committed its guess");
  if (!isValidCode(code)) throw new Error("a code is three different digits from 1 to 4");
  const old = tx.proposals[purpose];
  const agreed = old && codesEqual(old.code, code) ? [...new Set([...old.agreed, seat])] : [seat];
  const proposals = { ...tx.proposals, [purpose]: { code: [...code] as Code, agreed } };
  const patched: DecryptoContext = {
    ...ctx,
    current: ctx.current.map((t, i) => (i === ctx.txIdx ? { ...t, proposals } : t)),
  };
  return settleProposal(patched, purpose);
}

/** Commit a proposal everyone present has agreed to (also after someone leaves). */
export function settleProposal(ctx: DecryptoContext, purpose: GuessPurpose): CtxPatch {
  const tx = currentTransmission(ctx);
  const proposal = tx?.proposals[purpose];
  if (!tx || !proposal || isGuessCommitted(tx, purpose)) return { current: ctx.current };
  const voters = guessVoters(ctx, tx, purpose);
  if (!voters.every((seat) => proposal.agreed.includes(seat))) return { current: ctx.current };
  const by = proposal.agreed.find((seat) => eligibleSeats(ctx, tx, purpose).includes(seat));
  if (by === undefined) return { current: ctx.current };
  return applyGuess(ctx, by, purpose, proposal.code);
}

/**
 * The guess timer ran out: every guess still owed by people is committed —
 * an agreed proposal, else the team's draft with any blank dial filled by
 * the digits left over (in order).
 */
export function forcePendingGuesses(ctx: DecryptoContext): CtxPatch {
  const tx = currentTransmission(ctx);
  if (!tx) return {};
  let patch: DecryptoContext = ctx;
  for (const purpose of pendingGuessPurposes(tx)) {
    if (guessDrivenByAi(patch, tx, purpose)) continue;
    const live = currentTransmission(patch) as Transmission;
    const seat = eligibleSeats(patch, live, purpose)[0];
    if (seat === undefined) continue;
    const proposal = live.proposals[purpose];
    const draft = purpose === "decode" ? live.decodeDraft : live.interceptDraft;
    const code = proposal ? proposal.code : completeDraft(draft);
    patch = { ...patch, ...applyGuess(patch, seat, purpose, code) };
  }
  return { current: patch.current };
}

/** A draft with its blanks filled by the unused digits, in order. */
export function completeDraft(draft: DraftCode): Code {
  const used = new Set<Digit>();
  const out: (Digit | null)[] = draft.map((d) => {
    if (d === null || used.has(d)) return null;
    used.add(d);
    return d;
  });
  const spare = ([1, 2, 3, 4] as Digit[]).filter((d) => !used.has(d));
  return out.map((d) => d ?? (spare.shift() as Digit)) as Code;
}

// ---------------------------------------------------------------------------
// The keyword tiebreak (rulebook: points level → name the rival's keywords)
// ---------------------------------------------------------------------------

/**
 * The comparison form of a named keyword: letters and digits, lowercase, no
 * plural "s". Umlauts and ß are spelled out first (`foldKeyword`), so "Bär",
 * "BAER" and "Baer" all name the same German keyword, as do "Straße" and
 * "Strasse"; other accents are dropped.
 */
export function keywordForm(word: string): string {
  const bare = foldKeyword(word)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
  return bare.length > 3 && bare.endsWith("s") ? bare.slice(0, -1) : bare;
}

/** How many of `keywords` the four `guesses` name (each keyword counts once). */
export function keywordsNamed(guesses: readonly string[], keywords: readonly string[]): number {
  const wanted = keywords.map(keywordForm);
  const hit = new Set<number>();
  for (const guess of guesses) {
    const form = keywordForm(guess);
    if (!form) continue;
    const i = wanted.findIndex((w, idx) => w === form && !hit.has(idx));
    if (i >= 0) hit.add(i);
  }
  return hit.size;
}

/** The final result once both teams have named the rival's keywords. */
export function resolveTiebreak(
  tied: DecryptoResult,
  guesses: [string[], string[]],
  keywords: [readonly string[] | null, readonly string[] | null],
): DecryptoResult {
  const correct: [number, number] = [
    keywordsNamed(guesses[0], keywords[1] ?? []),
    keywordsNamed(guesses[1], keywords[0] ?? []),
  ];
  const tiebreak = { guesses, correct };
  const { winner: _ignored, ...base } = tied;
  if (correct[0] > correct[1]) return { ...base, winner: 0, reason: "keywords", tiebreak };
  if (correct[1] > correct[0]) return { ...base, winner: 1, reason: "keywords", tiebreak };
  return { ...base, reason: "shared", tiebreak };
}

/** Whether a finished round's result is a points tie the keyword tiebreak must settle. */
export function needsKeywordTiebreak(ctx: DecryptoContext, result: DecryptoResult | null): boolean {
  return ctx.variant === "standard" && result !== null && result.reason === "shared";
}

/** Teams whose people answer the tiebreak (an all-AI team's answer comes from its AI). */
export function tiebreakHumanTeams(ctx: DecryptoContext): Team[] {
  return ([0, 1] as Team[]).filter((t) =>
    ctx.teams[t].players.some((seat) => ctx.humanPlayers.includes(seat)),
  );
}

/**
 * The AI teammate who names the rival's keywords for `team` when a person on
 * it asks: its first AI seat, only on a team with people (an all-AI team's AI
 * answers on its own), or null.
 */
export function tiebreakAdviser(ctx: DecryptoContext, team: Team): number | null {
  const players = ctx.teams[team].players;
  if (!players.some((seat) => ctx.humanPlayers.includes(seat))) return null;
  return players.find((seat) => isAiSeat(ctx, seat)) ?? null;
}

/** Whether `seat` may ask its AI teammate to name the rival's keywords now. */
export function canAskTiebreak(ctx: DecryptoContext, seat: number): boolean {
  const tiebreak = ctx.tiebreak;
  if (!tiebreak || !ctx.humanPlayers.includes(seat)) return false;
  const team = teamOf(ctx, seat);
  if (team === null || tiebreak.guesses[team] !== null || tiebreak.advice[team] !== null) {
    return false;
  }
  return tiebreakAdviser(ctx, team) !== null;
}

/** A person asked: their team's adviser starts thinking (`words` null until it answers). */
export function applyAskTiebreak(ctx: DecryptoContext, seat: number): CtxPatch {
  const tiebreak = ctx.tiebreak;
  if (!tiebreak || !canAskTiebreak(ctx, seat)) throw new Error("there is no AI teammate to ask");
  const team = teamOf(ctx, seat) as Team;
  const by = tiebreakAdviser(ctx, team) as number;
  const advice = [...tiebreak.advice] as typeof tiebreak.advice;
  advice[team] = { by, words: null };
  return { tiebreak: { ...tiebreak, advice } };
}

export function applyNameKeywords(
  ctx: DecryptoContext,
  seat: number,
  words: readonly string[],
): CtxPatch {
  const team = teamOf(ctx, seat);
  if (!ctx.tiebreak) throw new Error("there is no tiebreak to answer");
  if (team === null || !ctx.humanPlayers.includes(seat)) {
    throw new Error("only a team member can answer");
  }
  if (ctx.tiebreak.guesses[team] !== null) throw new Error("your team has already answered");
  const guesses = [...ctx.tiebreak.guesses] as [string[] | null, string[] | null];
  guesses[team] = words.map((w) => w.trim()).slice(0, 4);
  return { tiebreak: { ...ctx.tiebreak, guesses } };
}

/**
 * A team member pencils a guess at one of the rival's keywords — a team
 * note, so it follows the chat's encryptor lockout (no side channel).
 */
export function applyNote(
  ctx: DecryptoContext,
  seat: number,
  digit: Digit,
  text: string,
): CtxPatch {
  const team = teamOf(ctx, seat);
  if (team === null) throw new Error("only a team member can write notes");
  if (ctx.teams[team].players.length >= 2 && !chatAllowed(ctx, seat)) {
    throw new Error("the encryptor can't write notes until their code is revealed");
  }
  const teams = ctx.teams.map((t, i) => {
    if (i !== team) return t;
    const rivalNotes = [...t.rivalNotes] as TeamState["rivalNotes"];
    rivalNotes[digit - 1] = text.trim();
    return { ...t, rivalNotes };
  }) as DecryptoContext["teams"];
  return { teams };
}

export function applyChat(ctx: DecryptoContext, seat: number, text: string): CtxPatch {
  if (!chatAllowed(ctx, seat)) {
    throw new Error("the encryptor can't talk to their team until their code is revealed");
  }
  const team = teamOf(ctx, seat) as Team;
  return { chat: [...ctx.chat, { seat, team, round: ctx.round, text: text.trim() }] };
}

// ---------------------------------------------------------------------------
// Legal-action enumeration (drives the client UI and the structural validator)
// ---------------------------------------------------------------------------

const DRAFT_DIGITS: (Digit | null)[] = [1, 2, 3, 4, null];
const DRAFT_SLOTS: (0 | 1 | 2)[] = [0, 1, 2];

/**
 * Enumerable actions only — `submit-clues` (free text) and `chat` are
 * validated by schema + engine predicates instead, and the UI derives those
 * affordances from the view's `myPending`/`chat` fields.
 */
export function legalActionsFor(
  ctx: DecryptoContext,
  phase: DecryptoViewPhase,
  seat: number,
): DecryptoAction[] {
  if (phase === "reveal") {
    return ctx.humanPlayers.includes(seat) && !ctx.revealAcks.includes(seat)
      ? [{ kind: "continue" }]
      : [];
  }
  if (phase !== "guessing") return [];
  const tx = currentTransmission(ctx);
  if (!tx || tx.skipped || tx.clues === null) return [];

  const actions: DecryptoAction[] = [];
  const purposes: GuessPurpose[] = ["decode", "intercept"];
  for (const purpose of purposes) {
    if (purpose === "intercept" && !tx.interceptRequired) continue;
    if (isGuessCommitted(tx, purpose)) continue;
    if (!eligibleSeats(ctx, tx, purpose).includes(seat)) continue;
    for (const slot of DRAFT_SLOTS) {
      for (const digit of DRAFT_DIGITS) {
        actions.push({ kind: "set-draft", purpose, slot, digit });
      }
    }
    for (const code of ALL_CODES) {
      actions.push({ kind: "submit-guess", purpose, code: [...code] as Code });
    }
  }
  return actions;
}
