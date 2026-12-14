import { assign, fromPromise, type SnapshotFrom, setup } from "xstate";
import { createRng, randomSeed } from "../../lib/rng";
import {
  type ActionValidation,
  acceptAction,
  matchLegalAction,
  parseActionSync,
  rejectAction,
  safeApply,
} from "../../machines/action-validation";
import { humanSeats, seatStrategies } from "../../machines/seats";
import type { GameMachineSpec } from "../../machines/types";
import {
  cluesOf,
  codeOf,
  type DecryptoAiAgent,
  type EncryptInput,
  type GuessInput,
  type NameKeywordsInput,
  noteOf,
} from "./ai/agent";
import { fallbackDecryptoAgent, fallbackGuess } from "./ai/fallback";
import { canonicalDecryptoModel, DEFAULT_DECRYPTO_MODEL } from "./ai/models";
import { type DecryptoConfig, decryptoManifest } from "./manifest";
import {
  type ClueNote,
  type GuessNote,
  parseClueNote,
  parseGuessNote,
  standInGuessNote,
} from "./notes";
import { buildPlayerView } from "./player-view";
import {
  adviserFor,
  allCluesDone,
  allGuessesDone,
  applyAskTiebreak,
  applyChat,
  applyDraft,
  applyGuess,
  applyNameKeywords,
  applyNote,
  applyProposal,
  applySubmitClues,
  buildRoundTransmissions,
  buildTeams,
  canAskTeammate,
  canAskTiebreak,
  chatAllowed,
  checkClueLegality,
  codesEqual,
  currentTransmission,
  decodeMistakesFor,
  defaultTeamPlayers,
  eligibleSeats,
  evaluateRoundEnd,
  forcePendingGuesses,
  guessDrivenByAi,
  handOver,
  handOverProblem,
  isAiSeat,
  isValidCode,
  legalActionsFor,
  markAway,
  markBack,
  needsKeywordTiebreak,
  pendingClueTransmissions,
  pendingGuessPurposes,
  playerCount,
  presentHumans,
  resolveTiebreak,
  resolveTransmission,
  revealedCluesFor,
  settleProposal,
  teamOf,
  tiebreakHumanTeams,
} from "./rules";
import type {
  Code,
  DecryptoAction,
  DecryptoContext,
  DecryptoMachineEvent,
  DecryptoPlayerView,
  DecryptoResult,
  DecryptoViewPhase,
  GuessPurpose,
  Team,
  Transmission,
} from "./types";
import {
  ChatActionSchema,
  DEFAULT_BEATS,
  MAX_CLUE_LENGTH,
  MAX_KEYWORD_GUESS_LENGTH,
  MAX_SEATS,
  NameKeywordsActionSchema,
  NoteActionSchema,
  SubmitCluesActionSchema,
} from "./types";

// ---------------------------------------------------------------------------
// Decrypto machine.
//
// Simultaneous phases are sushi-go-style parallel states: an `input` region
// (internal transitions for human events — they must never exit the state
// hosting the sibling region's invoke, or the in-flight LLM promise would be
// cancelled) and an `ai` region whose fromPromise actor Promise.alls every
// pending AI decision. Both regions reach `final` → `onDone` advances.
//
// SAFETY: there is no server watchdog around AI moves, so every actor call is
// raced against a deadline and a deterministic fallback, then sanitized to an
// always-applicable result — a hung or hostile agent can cost its team the
// round, never wedge the session. Guards key on committed/skipped flags that
// the commit actions set unconditionally, never on "did the apply succeed"
// (the sky-team thinking-loop failure mode).
// ---------------------------------------------------------------------------

/**
 * Per-decision budgets for an injected agent. Sized for a frontier model at
 * medium reasoning effort — encrypt is the heavyweight task (~40-80s on
 * a frontier reasoning model); the server agent's own call budgets sit below these. When an
 * encrypt still misses its deadline (or throws, or returns illegal clues
 * twice), the transmission is SKIPPED like a timer expiry — an honest
 * miscommunication token — rather than published as garbage clues nobody
 * should be asked to decode or intercept.
 */
export const AI_ENCRYPT_DEADLINE_MS = 120_000;
export const AI_GUESS_DEADLINE_MS = 60_000;

function raceWithFallback<T>(run: () => Promise<T>, fallback: () => T, ms: number): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const settle = (value: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => settle(fallback()), ms);
    Promise.resolve()
      .then(run)
      .then(settle, (err) => {
        if (!settled && typeof console !== "undefined") {
          console.error("[decrypto] AI agent failed; using fallback:", err);
        }
        settle(fallback());
      });
  });
}

/** Like raceWithFallback but resolves null on timeout or error — "no answer". */
function raceOrNull<T>(run: () => Promise<T>, ms: number): Promise<T | null> {
  return raceWithFallback<T | null>(run, () => null, ms);
}

function modelForSeat(ctx: DecryptoContext, seat: number): string {
  // Canonicalize so legacy GPT ids persisted in old room state keep resolving.
  return canonicalDecryptoModel(ctx.aiModels[seat] ?? DEFAULT_DECRYPTO_MODEL);
}

/** The AI tier that will play `purpose` on `tx`, or null when a person will (any human seat decides). */
function guesserTier(ctx: DecryptoContext, tx: Transmission, purpose: GuessPurpose): string | null {
  const seat = eligibleSeats(ctx, tx, purpose)[0];
  return seat !== undefined && guessDrivenByAi(ctx, tx, purpose) ? modelForSeat(ctx, seat) : null;
}

function buildEncryptInput(ctx: DecryptoContext, tx: Transmission): EncryptInput {
  const team = ctx.teams[tx.team];
  const opponent = ctx.teams[(1 - tx.team) as Team];
  return {
    model: modelForSeat(ctx, tx.encryptor),
    // The encrypting team always has keywords; the null case is the
    // interceptor pseudo-team, which never encrypts.
    keywords: (team.keywords ?? ["", "", "", ""]) as EncryptInput["keywords"],
    code: [...tx.code] as Code,
    round: ctx.round,
    ownRevealedClues: revealedCluesFor(ctx, tx.team),
    oppRevealedClues: revealedCluesFor(ctx, (1 - tx.team) as Team),
    forbiddenClues: [...team.usedClues],
    ownDecodeMistakes: decodeMistakesFor(ctx, tx.team),
    tokens: {
      own: { interceptions: team.interceptions, miscommunications: team.miscommunications },
      opp: {
        interceptions: opponent.interceptions,
        miscommunications: opponent.miscommunications,
      },
    },
    variant: ctx.variant,
    decoder: guesserTier(ctx, tx, "decode"),
    interceptor: guesserTier(ctx, tx, "intercept"),
    language: ctx.language,
  };
}

function buildGuessInput(
  ctx: DecryptoContext,
  tx: Transmission,
  purpose: GuessPurpose,
): GuessInput {
  const seat = eligibleSeats(ctx, tx, purpose)[0] ?? tx.encryptor;
  return {
    model: modelForSeat(ctx, seat),
    purpose,
    // Type-level redaction: intercepts NEVER receive the encrypting team's keywords.
    keywords: purpose === "decode" ? ctx.teams[tx.team].keywords : null,
    currentClues: [...(tx.clues ?? ["", "", ""])] as GuessInput["currentClues"],
    targetRevealedClues: revealedCluesFor(ctx, tx.team),
    pastDecodeMistakes: purpose === "decode" ? decodeMistakesFor(ctx, tx.team) : [],
    round: ctx.round,
    language: ctx.language,
  };
}

/** AI clue output → legal clue triple, or null (→ the transmission is skipped). */
function sanitizeCluesOrNull(
  ctx: DecryptoContext,
  tx: Transmission,
  raw: unknown,
): [string, string, string] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  const clues = raw.map((c) => (typeof c === "string" ? c.trim().slice(0, MAX_CLUE_LENGTH) : ""));
  const triple = clues as [string, string, string];
  const team = ctx.teams[tx.team];
  const legality = checkClueLegality(team.keywords, team.usedClues, triple, ctx.language);
  return legality.ok ? triple : null;
}

function sanitizeGuess(
  ctx: DecryptoContext,
  tx: Transmission,
  purpose: GuessPurpose,
  raw: unknown,
): Code {
  if (isValidCode(raw)) return [...raw] as Code;
  return fallbackGuess(buildGuessInput(ctx, tx, purpose));
}

function pendingAiClueTransmissions(ctx: DecryptoContext): Transmission[] {
  return pendingClueTransmissions(ctx).filter((t) => isAiSeat(ctx, t.encryptor));
}

function pendingAiGuessPurposes(ctx: DecryptoContext): GuessPurpose[] {
  const tx = currentTransmission(ctx);
  if (!tx) return [];
  return pendingGuessPurposes(tx).filter((purpose) => guessDrivenByAi(ctx, tx, purpose));
}

/** Guesses on the live transmission a person still owes. */
function pendingHumanGuessPurposes(ctx: DecryptoContext): GuessPurpose[] {
  const tx = currentTransmission(ctx);
  if (!tx) return [];
  return pendingGuessPurposes(tx).filter((purpose) => !guessDrivenByAi(ctx, tx, purpose));
}

/** Purposes whose AI teammate was asked for its read and hasn't answered. */
function pendingAdvice(ctx: DecryptoContext): GuessPurpose[] {
  const tx = currentTransmission(ctx);
  if (!tx) return [];
  return (["decode", "intercept"] as GuessPurpose[]).filter(
    (p) => tx.advice[p] !== null && tx.advice[p]?.code === null,
  );
}

/** Teams whose AI teammate was asked to name the rival's keywords and hasn't answered. */
function pendingTiebreakAdvice(ctx: DecryptoContext): Team[] {
  const tiebreak = ctx.tiebreak;
  if (!tiebreak) return [];
  return ([0, 1] as Team[]).filter(
    (t) => tiebreak.advice[t] !== null && tiebreak.advice[t]?.words === null,
  );
}

interface AiAdviceResult {
  round: number;
  txIdx: number;
  purpose: GuessPurpose;
  code: Code;
  note: GuessNote | null;
}

/**
 * What a team's interceptions took each rival column to mean: the latest AI
 * column read per digit, else the team's own pencilled note.
 */
export function columnReadsFor(ctx: DecryptoContext, team: Team): (string | null)[] {
  const reads: (string | null)[] = [null, null, null, null];
  const rounds = [...ctx.history.map((r) => r.transmissions), ctx.current];
  for (const transmissions of rounds) {
    for (const t of transmissions) {
      if (t.team === team) continue;
      t.interceptNote?.columns?.forEach((c, i) => {
        if (c) reads[i] = c;
      });
    }
  }
  return reads.map((r, i) => r ?? (ctx.teams[team].rivalNotes[i] || null));
}

/** The tiebreak answer of an all-AI team when its agent can't name the words. */
function fallbackKeywordNames(ctx: DecryptoContext, team: Team): string[] {
  return columnReadsFor(ctx, team).map((r) => (r ?? "").split(/[,;/]/)[0]?.trim() ?? "");
}

function cleanKeywordNames(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const words = raw
    .slice(0, 4)
    .map((w) => (typeof w === "string" ? w.trim().slice(0, MAX_KEYWORD_GUESS_LENGTH) : ""));
  while (words.length < 4) words.push("");
  return words;
}

interface AiClueResult {
  team: Team;
  /** Null = the agent failed to produce legal clues in time → skip the transmission. */
  clues: [string, string, string] | null;
  note: ClueNote | null;
}

interface AiGuessResult {
  purpose: GuessPurpose;
  code: Code;
  note: GuessNote | null;
}

/** The live transmission with an AI guess's note attached. */
function withGuessNote(
  ctx: DecryptoContext,
  purpose: GuessPurpose,
  note: GuessNote | null,
): DecryptoContext {
  const tx = currentTransmission(ctx);
  if (!tx) return ctx;
  const key = purpose === "decode" ? "decodeNote" : "interceptNote";
  return { ...ctx, current: ctx.current.map((t) => (t === tx ? { ...t, [key]: note } : t)) };
}

/**
 * After who-is-here changes, a proposal may now have everyone present behind
 * it: commit it. Returns the presence patch plus any committed guesses.
 */
function settleAll(
  ctx: DecryptoContext,
  patch: Partial<DecryptoContext>,
): Partial<DecryptoContext> {
  let next = ctx;
  for (const purpose of ["decode", "intercept"] as GuessPurpose[]) {
    next = { ...next, ...settleProposal(next, purpose) };
  }
  return { ...patch, current: next.current };
}

// ---------------------------------------------------------------------------
// Machine
// ---------------------------------------------------------------------------

const initialContext: DecryptoContext = {
  variant: "standard",
  language: "en",
  seatCount: 4,
  timerEnabled: false,
  guessTimerEnabled: false,
  guessDeadlineTs: null,
  seed: 0,
  rng: () => 0,
  humanPlayers: [0],
  aiModels: [],
  teams: [
    {
      players: [0, 1],
      keywords: null,
      interceptions: 0,
      miscommunications: 0,
      usedClues: [],
      rivalNotes: ["", "", "", ""],
    },
    {
      players: [2, 3],
      keywords: null,
      interceptions: 0,
      miscommunications: 0,
      usedClues: [],
      rivalNotes: ["", "", "", ""],
    },
  ],
  round: 0,
  current: [],
  txIdx: 0,
  clueTimerDeadlineTs: null,
  chat: [],
  history: [],
  revealAcks: [],
  result: null,
  tiebreak: null,
  away: [],
  standIns: [],
  beats: DEFAULT_BEATS,
};

/**
 * The machine's AI actors, bound to an agent. Every call races a deadline and
 * is sanitised against the rules, so an agent may be slow or throw.
 */
function aiActors(agent: DecryptoAiAgent) {
  return {
    computeAiClues: fromPromise(
      async ({ input }: { input: { ctx: DecryptoContext } }): Promise<AiClueResult[]> => {
        // Yield a macrotask so the server flushes the pending state update
        // (and its ai-thinking broadcast) before any synchronous agent work.
        await new Promise((resolve) => setTimeout(resolve, 0));
        const ctx = input.ctx;
        return Promise.all(
          pendingAiClueTransmissions(ctx).map(async (tx) => {
            const encryptInput = buildEncryptInput(ctx, tx);
            const raw = await raceOrNull(() => agent.encrypt(encryptInput), AI_ENCRYPT_DEADLINE_MS);
            const clues = raw === null ? null : sanitizeCluesOrNull(ctx, tx, cluesOf(raw));
            return { team: tx.team, clues, note: clues ? parseClueNote(noteOf(raw)) : null };
          }),
        );
      },
    ),

    computeAiGuesses: fromPromise(
      async ({ input }: { input: { ctx: DecryptoContext } }): Promise<AiGuessResult[]> => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        const ctx = input.ctx;
        const tx = currentTransmission(ctx);
        if (!tx) return [];
        return Promise.all(
          pendingAiGuessPurposes(ctx).map(async (purpose) => {
            const guessInput = buildGuessInput(ctx, tx, purpose);
            const raw: unknown = await raceWithFallback<unknown>(
              () => agent.guess(guessInput),
              () => {
                const code = fallbackGuess(guessInput);
                return { code, note: standInGuessNote(purpose, code) };
              },
              AI_GUESS_DEADLINE_MS,
            );
            const answered = codeOf(raw);
            const code = sanitizeGuess(ctx, tx, purpose, answered);
            const note = isValidCode(answered)
              ? parseGuessNote(noteOf(raw))
              : standInGuessNote(purpose, code);
            return { purpose, code, note };
          }),
        );
      },
    ),

    // A person asked their AI teammate how it reads the clues: the same guess
    // call that teammate would make, shown to the team as advice.
    computeAdvice: fromPromise(
      async ({ input }: { input: { ctx: DecryptoContext } }): Promise<AiAdviceResult[]> => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        const ctx = input.ctx;
        const tx = currentTransmission(ctx);
        if (!tx) return [];
        return Promise.all(
          pendingAdvice(ctx).map(async (purpose) => {
            const by = tx.advice[purpose]?.by ?? eligibleSeats(ctx, tx, purpose)[0] ?? 0;
            const guessInput = {
              ...buildGuessInput(ctx, tx, purpose),
              model: modelForSeat(ctx, by),
            };
            const raw: unknown = await raceWithFallback<unknown>(
              () => agent.guess(guessInput),
              () => {
                const code = fallbackGuess(guessInput);
                return { code, note: standInGuessNote(purpose, code) };
              },
              AI_GUESS_DEADLINE_MS,
            );
            const answered = codeOf(raw);
            const code = sanitizeGuess(ctx, tx, purpose, answered);
            const note = isValidCode(answered)
              ? parseGuessNote(noteOf(raw))
              : standInGuessNote(purpose, code);
            return { round: ctx.round, txIdx: ctx.txIdx, purpose, code, note };
          }),
        );
      },
    ),

    // A person asked their AI teammate to name the rival's keywords: the same
    // naming an all-AI team makes, shown to the team as suggestions.
    computeTiebreakAdvice: fromPromise(
      async ({
        input,
      }: {
        input: { ctx: DecryptoContext };
      }): Promise<{ team: Team; words: string[] }[]> => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        const ctx = input.ctx;
        const tiebreak = ctx.tiebreak;
        if (!tiebreak) return [];
        return Promise.all(
          pendingTiebreakAdvice(ctx).map(async (team) => {
            const seat = tiebreak.advice[team]?.by ?? ctx.teams[team].players[0] ?? 0;
            const nameInput: NameKeywordsInput = {
              model: modelForSeat(ctx, seat),
              rivalRevealedClues: revealedCluesFor(ctx, (1 - team) as Team),
              columnReads: columnReadsFor(ctx, team),
              language: ctx.language,
            };
            const named = agent.nameKeywords;
            const raw = named
              ? await raceOrNull(() => named.call(agent, nameInput), AI_GUESS_DEADLINE_MS)
              : null;
            return { team, words: cleanKeywordNames(raw) ?? fallbackKeywordNames(ctx, team) };
          }),
        );
      },
    ),

    // The keyword tiebreak for teams with no person on them.
    computeAiKeywords: fromPromise(
      async ({
        input,
      }: {
        input: { ctx: DecryptoContext };
      }): Promise<{ team: Team; words: string[] }[]> => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        const ctx = input.ctx;
        const tiebreak = ctx.tiebreak;
        if (!tiebreak) return [];
        const teams = ([0, 1] as Team[]).filter((t) => tiebreak.guesses[t] === null);
        const humanTeams = tiebreakHumanTeams(ctx);
        return Promise.all(
          teams
            .filter((t) => !humanTeams.includes(t))
            .map(async (team) => {
              const seat = ctx.teams[team].players[0] ?? 0;
              const nameInput: NameKeywordsInput = {
                model: modelForSeat(ctx, seat),
                rivalRevealedClues: revealedCluesFor(ctx, (1 - team) as Team),
                columnReads: columnReadsFor(ctx, team),
                language: ctx.language,
              };
              const named = agent.nameKeywords;
              const raw = named
                ? await raceOrNull(() => named.call(agent, nameInput), AI_GUESS_DEADLINE_MS)
                : null;
              return { team, words: cleanKeywordNames(raw) ?? fallbackKeywordNames(ctx, team) };
            }),
        );
      },
    ),
  };
}

export const decryptoMachine = setup({
  types: {} as {
    context: DecryptoContext;
    events: DecryptoMachineEvent;
  },

  delays: {
    roundStartBeat: ({ context }) => context.beats.roundStart,
    aiBeat: ({ context }) => context.beats.aiBeat,
    // A token-awarding reveal (interception / miscommunication) holds two
    // beats so the digit-by-digit breakdown can actually be read; a clean
    // transmission moves on after one. Derived from the guesses rather than
    // `resolved` so evaluation order vs the entry action can't bite.
    revealBeat: ({ context }) => {
      const tx = currentTransmission(context);
      if (!tx) return context.beats.reveal;
      const intercepted = tx.interceptRequired && codesEqual(tx.interceptGuess, tx.code);
      const miscommunicated = tx.skipped || !codesEqual(tx.decodeGuess, tx.code);
      return context.beats.reveal * (intercepted || miscommunicated ? 2 : 1);
    },
    roundEndBeat: ({ context }) => context.beats.roundEnd,
    clueTimeout: ({ context }) => context.beats.clueTimeout,
    revealTimeout: ({ context }) => context.beats.revealTimeout,
    guessTimeout: ({ context }) => context.beats.guessTimeout,
    tiebreakTimeout: ({ context }) => context.beats.tiebreakTimeout,
  },

  // The deterministic fallback until the server binds its model-backed agent
  // with `withDecryptoAgent`.
  actors: aiActors(fallbackDecryptoAgent),

  guards: {
    gameDecided: ({ context }) => context.result !== null,
    allCluesDone: ({ context }) => allCluesDone(context),
    noAiCluesPending: ({ context }) => pendingAiClueTransmissions(context).length === 0,
    allGuessesDone: ({ context }) => {
      const tx = currentTransmission(context);
      return tx === null || allGuessesDone(tx);
    },
    noAiGuessesPending: ({ context }) => pendingAiGuessPurposes(context).length === 0,
    aiGuessesPending: ({ context }) => pendingAiGuessPurposes(context).length > 0,
    aiCluesPending: ({ context }) => pendingAiClueTransmissions(context).length > 0,
    advicePending: ({ context }) => pendingAdvice(context).length > 0,
    guessTimerOn: ({ context }) =>
      context.guessTimerEnabled && pendingHumanGuessPurposes(context).length > 0,
    isAskTeammate: ({ context, event }) =>
      event.type === "PLAYER_ACTION" &&
      event.action.kind === "ask-teammate" &&
      canAskTeammate(context, event.player, event.action.purpose),
    isHandOver: ({ context, event }) =>
      event.type === "PLAYER_ACTION" &&
      event.action.kind === "hand-over" &&
      handOverProblem(context, event.player, event.action.seat, Date.now()) === null,
    isNameKeywords: ({ context, event }) =>
      event.type === "PLAYER_ACTION" &&
      event.action.kind === "name-keywords" &&
      context.tiebreak !== null &&
      (() => {
        const team = teamOf(context, event.player);
        return team !== null && context.tiebreak.guesses[team] === null;
      })(),
    isAskTiebreak: ({ context, event }) =>
      event.type === "PLAYER_ACTION" &&
      event.action.kind === "ask-tiebreak" &&
      canAskTiebreak(context, event.player),
    tiebreakAdvicePending: ({ context }) => pendingTiebreakAdvice(context).length > 0,
    tiebreakAnswered: ({ context }) => context.tiebreak?.guesses.every((g) => g !== null) === true,
    inTiebreak: ({ context }) => context.tiebreak !== null,
    hasNextTransmission: ({ context }) => context.txIdx + 1 < context.current.length,
    // The 30s timer arms only in the two-team game, only when exactly one
    // encryptor is still writing, and only when that encryptor is HUMAN — an
    // AI seat's own deadline must never hand its team an auto-miscommunication.
    timerShouldArm: ({ context }) => {
      if (!context.timerEnabled || context.current.length !== 2) return false;
      const pending = pendingClueTransmissions(context);
      return pending.length === 1 && !isAiSeat(context, (pending[0] as Transmission).encryptor);
    },
    isSubmitClues: ({ context, event }) =>
      event.type === "PLAYER_ACTION" &&
      event.action.kind === "submit-clues" &&
      pendingClueTransmissions(context).some((t) => t.encryptor === event.player),
    isGuessAction: ({ event }) =>
      event.type === "PLAYER_ACTION" &&
      (event.action.kind === "set-draft" || event.action.kind === "submit-guess"),
    isChat: ({ context, event }) =>
      event.type === "PLAYER_ACTION" &&
      event.action.kind === "chat" &&
      chatAllowed(context, event.player),
    isNote: ({ event }) => event.type === "PLAYER_ACTION" && event.action.kind === "note",
    isContinue: ({ context, event }) =>
      event.type === "PLAYER_ACTION" &&
      event.action.kind === "continue" &&
      context.humanPlayers.includes(event.player),
    noHumans: ({ context }) => presentHumans(context).length === 0,
    everyoneContinued: ({ context }) => {
      const present = presentHumans(context);
      return present.length > 0 && present.every((s) => context.revealAcks.includes(s));
    },
  },

  actions: {
    initGame: assign(({ event }) => {
      if (event.type !== "START") return {};
      return safeApply("decrypto", () => {
        const variant: DecryptoContext["variant"] =
          event.variant === "interceptor" ? "interceptor" : "standard";
        const asked = Math.trunc(Number(event.seatCount ?? playerCount(variant)));
        const seats =
          variant === "interceptor"
            ? playerCount(variant)
            : Math.min(MAX_SEATS, Math.max(playerCount(variant), asked || 0));
        const seed = event.seed ?? randomSeed();
        const rng = createRng(seed);
        const humanPlayers = (event.humanPlayers ?? [0]).filter(
          (p) => Number.isInteger(p) && p >= 0 && p < seats,
        );
        const aiModels = Array.from({ length: seats }, (_, i) => {
          if (humanPlayers.includes(i)) return null;
          const model = event.aiModels?.[i];
          return typeof model === "string" && model.length > 0 && model.length <= 64
            ? model
            : DEFAULT_DECRYPTO_MODEL;
        });
        const language: DecryptoContext["language"] = event.language === "de" ? "de" : "en";
        return {
          variant,
          language,
          seatCount: seats,
          timerEnabled: event.timerEnabled === true,
          guessTimerEnabled: event.guessTimerEnabled === true,
          guessDeadlineTs: null,
          seed,
          rng,
          humanPlayers,
          aiModels,
          teams: buildTeams({
            variant,
            language,
            teamPlayers: defaultTeamPlayers(variant, seats),
            rng,
          }),
          round: 0,
          current: [],
          txIdx: 0,
          clueTimerDeadlineTs: null,
          chat: [],
          history: [],
          revealAcks: [],
          result: null,
          tiebreak: null,
          away: [],
          standIns: [],
          beats: { ...DEFAULT_BEATS, ...event.beats },
        };
      });
    }),

    beginRound: assign(({ context }) => {
      const round = context.round + 1;
      return {
        round,
        txIdx: 0,
        clueTimerDeadlineTs: null,
        current: buildRoundTransmissions({ ...context, round }, round),
      };
    }),

    applySubmitClues: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || event.action.kind !== "submit-clues") return {};
      const clues = event.action.clues;
      return safeApply("decrypto", () => applySubmitClues(context, event.player, clues));
    }),

    applyGuessAction: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION") return {};
      const action = event.action;
      return safeApply("decrypto", () => {
        if (action.kind === "set-draft") {
          return applyDraft(context, event.player, action.purpose, action.slot, action.digit);
        }
        if (action.kind === "submit-guess") {
          return applyProposal(context, event.player, action.purpose, action.code);
        }
        return {};
      });
    }),

    setNote: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || event.action.kind !== "note") return {};
      const { digit, text } = event.action;
      return safeApply("decrypto", () => applyNote(context, event.player, digit, text));
    }),

    appendChat: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || event.action.kind !== "chat") return {};
      const text = event.action.text;
      return safeApply("decrypto", () => applyChat(context, event.player, text));
    }),

    setClueDeadline: assign(({ context }) => ({
      clueTimerDeadlineTs: Date.now() + context.beats.clueTimeout,
    })),

    skipLateTransmission: assign(({ context }) => ({
      clueTimerDeadlineTs: null,
      current: context.current.map((t) =>
        !t.skipped && t.clues === null ? { ...t, skipped: true, skipReason: "timer" as const } : t,
      ),
    })),

    clearClueDeadline: assign({ clueTimerDeadlineTs: null }),

    recordAiClues: assign(({ context, event }) => {
      const output = (event as { output?: AiClueResult[] }).output ?? [];
      let patch: DecryptoContext = context;
      for (const item of output) {
        const idx = patch.current.findIndex(
          (t) => t.team === item.team && !t.skipped && t.clues === null,
        );
        const tx = patch.current[idx];
        if (!tx) continue; // skipped or already recorded — late result no-ops
        if (item.clues === null) {
          // The agent failed to produce legal clues in time: skip the
          // transmission like a timer expiry (honest miscommunication) rather
          // than publishing noise for humans to "decode".
          patch = {
            ...patch,
            current: patch.current.map((t, i) =>
              i === idx ? { ...t, skipped: true, skipReason: "ai" as const } : t,
            ),
          };
          continue;
        }
        try {
          patch = { ...patch, ...applySubmitClues(patch, tx.encryptor, item.clues) };
          const note = item.note;
          patch = {
            ...patch,
            current: patch.current.map((t, i) => (i === idx ? { ...t, encryptNote: note } : t)),
          };
        } catch {
          // Sanitized upstream; an illegal item here means the context moved on.
        }
      }
      return { current: patch.current, teams: patch.teams };
    }),

    // onError belt — the actor is built to always resolve, but if it ever
    // rejects, skip every pending AI transmission so the barrier completes.
    recordFallbackClues: assign(({ context }) => {
      const pendingTeams = new Set(pendingAiClueTransmissions(context).map((t) => t.team));
      return {
        current: context.current.map((t) =>
          pendingTeams.has(t.team) && !t.skipped && t.clues === null
            ? { ...t, skipped: true, skipReason: "ai" as const }
            : t,
        ),
      };
    }),

    commitAiGuesses: assign(({ context, event }) => {
      const output = (event as { output?: AiGuessResult[] }).output ?? [];
      let patch: DecryptoContext = context;
      const tx = currentTransmission(patch);
      if (!tx) return {};
      for (const item of output) {
        const seat = eligibleSeats(patch, tx, item.purpose)[0];
        if (seat === undefined) continue;
        try {
          const before = currentTransmission(patch);
          const alreadyIn =
            item.purpose === "decode"
              ? before?.decodeGuess != null
              : before?.interceptGuess != null;
          patch = { ...patch, ...applyGuess(patch, seat, item.purpose, item.code) };
          if (!alreadyIn) patch = withGuessNote(patch, item.purpose, item.note);
        } catch {
          // already committed / no longer applicable — first commit wins
        }
      }
      return { current: patch.current };
    }),

    commitFallbackGuesses: assign(({ context }) => {
      let patch: DecryptoContext = context;
      const tx = currentTransmission(patch);
      if (!tx) return {};
      for (const purpose of pendingAiGuessPurposes(patch)) {
        const seat = eligibleSeats(patch, tx, purpose)[0];
        if (seat === undefined) continue;
        try {
          const code = fallbackGuess(buildGuessInput(patch, tx, purpose));
          patch = { ...patch, ...applyGuess(patch, seat, purpose, code) };
          patch = withGuessNote(patch, purpose, standInGuessNote(purpose, code));
        } catch {
          // unreachable by construction
        }
      }
      return { current: patch.current };
    }),

    clearRevealAcks: assign({ revealAcks: () => [] }),

    ackReveal: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || context.revealAcks.includes(event.player)) return {};
      return { revealAcks: [...context.revealAcks, event.player] };
    }),

    resolveCurrentTransmission: assign(({ context }) => {
      return safeApply("decrypto", () => resolveTransmission(context));
    }),

    advanceTransmission: assign(({ context }) => ({ txIdx: context.txIdx + 1 })),

    setGuessDeadline: assign(({ context }) => ({
      guessDeadlineTs:
        context.guessTimerEnabled && pendingHumanGuessPurposes(context).length > 0
          ? Date.now() + context.beats.guessTimeout
          : null,
    })),

    clearGuessDeadline: assign({ guessDeadlineTs: null }),

    forceGuesses: assign(({ context }) =>
      safeApply("decrypto", () => ({ ...forcePendingGuesses(context), guessDeadlineTs: null })),
    ),

    markAsking: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || event.action.kind !== "ask-teammate") return {};
      const tx = currentTransmission(context);
      if (!tx) return {};
      const purpose = event.action.purpose;
      const by = adviserFor(context, tx, purpose);
      if (by === null) return {};
      const advice = { ...tx.advice, [purpose]: { by, code: null, note: null } };
      return { current: context.current.map((t) => (t === tx ? { ...t, advice } : t)) };
    }),

    recordAdvice: assign(({ context, event }) => {
      const output = (event as { output?: AiAdviceResult[] }).output ?? [];
      let current = context.current;
      for (const item of output) {
        if (item.round !== context.round || item.txIdx !== context.txIdx) continue;
        current = current.map((t, i) => {
          const old = t.advice[item.purpose];
          if (i !== context.txIdx || !old) return t;
          const advice = {
            ...t.advice,
            [item.purpose]: { ...old, code: item.code, note: item.note },
          };
          return { ...t, advice };
        });
      }
      return { current };
    }),

    // A failed advice call drops the request, so the person may ask again.
    dropAdvice: assign(({ context }) => ({
      current: context.current.map((t, i) =>
        i !== context.txIdx
          ? t
          : {
              ...t,
              advice: {
                decode: t.advice.decode?.code === null ? null : t.advice.decode,
                intercept: t.advice.intercept?.code === null ? null : t.advice.intercept,
              },
            },
      ),
    })),

    seatConnection: assign(({ context, event }) => {
      if (event.type !== "SEAT_CONNECTION") return {};
      return safeApply("decrypto", () => {
        const patch = event.connected
          ? markBack(context, event.seat)
          : markAway(context, event.seat, Date.now());
        return settleAll({ ...context, ...patch }, patch);
      });
    }),

    handOverSeat: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || event.action.kind !== "hand-over") return {};
      const seat = event.action.seat;
      return safeApply("decrypto", () => {
        const patch = handOver(context, seat, DEFAULT_DECRYPTO_MODEL);
        return settleAll({ ...context, ...patch }, patch);
      });
    }),

    nameKeywords: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || event.action.kind !== "name-keywords") return {};
      const words = event.action.words;
      return safeApply("decrypto", () => applyNameKeywords(context, event.player, words));
    }),

    markTiebreakAsking: assign(({ context, event }) => {
      if (event.type !== "PLAYER_ACTION" || event.action.kind !== "ask-tiebreak") return {};
      return safeApply("decrypto", () => applyAskTiebreak(context, event.player));
    }),

    recordTiebreakAdvice: assign(({ context, event }) => {
      const output = (event as { output?: { team: Team; words: string[] }[] }).output ?? [];
      const tiebreak = context.tiebreak;
      if (!tiebreak) return {};
      const advice = [...tiebreak.advice] as typeof tiebreak.advice;
      for (const item of output) {
        const old = advice[item.team];
        if (old && old.words === null) advice[item.team] = { ...old, words: item.words };
      }
      return { tiebreak: { ...tiebreak, advice } };
    }),

    // A failed advice call drops the request, so the team may ask again.
    dropTiebreakAdvice: assign(({ context }) => {
      const tiebreak = context.tiebreak;
      if (!tiebreak) return {};
      const advice = tiebreak.advice.map((a) =>
        a?.words === null ? null : a,
      ) as typeof tiebreak.advice;
      return { tiebreak: { ...tiebreak, advice } };
    }),

    recordAiKeywords: assign(({ context, event }) => {
      const output = (event as { output?: { team: Team; words: string[] }[] }).output ?? [];
      if (!context.tiebreak) return {};
      const guesses = [...context.tiebreak.guesses] as [string[] | null, string[] | null];
      for (const item of output) if (guesses[item.team] === null) guesses[item.team] = item.words;
      return { tiebreak: { ...context.tiebreak, guesses } };
    }),

    // Time's up: a team that hasn't answered names what it pencilled in.
    closeTiebreak: assign(({ context }) => {
      if (!context.tiebreak) return {};
      const guesses = context.tiebreak.guesses.map(
        (g, team) => g ?? [...context.teams[team as Team].rivalNotes],
      ) as [string[], string[]];
      return { tiebreak: { ...context.tiebreak, guesses } };
    }),

    finishTiebreak: assign(({ context }) => {
      const tiebreak = context.tiebreak;
      if (!tiebreak) return {};
      const guesses = tiebreak.guesses.map((g) => g ?? ["", "", "", ""]) as [string[], string[]];
      return {
        tiebreak: null,
        result: resolveTiebreak(tiebreak.tied, guesses, [
          context.teams[0].keywords,
          context.teams[1].keywords,
        ]),
      };
    }),

    // Moves the round into history and clears `current` (revealedCluesFor
    // scans both, so leaving it would double-count the note sheet).
    finalizeRound: assign(({ context }) => {
      const result = evaluateRoundEnd(context);
      const base = {
        history: [...context.history, { round: context.round, transmissions: context.current }],
        current: [],
        txIdx: 0,
      };
      if (!needsKeywordTiebreak(context, result) || result === null) return { ...base, result };
      // Points are level: the rulebook's last tiebreak — each team names the
      // rival's four keywords — before a shared victory.
      return {
        ...base,
        result: null,
        tiebreak: {
          tied: result,
          guesses: [null, null] as [string[] | null, string[] | null],
          deadlineTs: Date.now() + context.beats.roundEnd + context.beats.tiebreakTimeout,
          advice: [null, null] as NonNullable<DecryptoContext["tiebreak"]>["advice"],
        },
      };
    }),
  },
}).createMachine({
  id: "decrypto",
  initial: "idle",
  context: initialContext,

  states: {
    idle: {
      on: { START: { target: "active", actions: "initGame" } },
    },

    active: {
      initial: "roundStart",

      // Team chat flows in every in-game phase; the guard enforces the
      // encryptor lockout. Unhandled PLAYER_ACTIONs bubble here and drop.
      on: {
        PLAYER_ACTION: [
          { guard: "isChat", actions: "appendChat" },
          { guard: "isNote", actions: "setNote" },
          { guard: "isHandOver", actions: "handOverSeat" },
        ],
        SEAT_CONNECTION: { actions: "seatConnection" },
        START: { target: "active", actions: "initGame" },
        RESET: { target: "idle" },
      },

      states: {
        roundStart: {
          entry: "beginRound",
          after: { roundStartBeat: { target: "clueWriting" } },
        },

        // Neither region is final: the input region leaves for `resolving`
        // once every clue is in, so a seat handed to the AI mid-phase still
        // wakes the AI region (an `idle` that re-checks for AI work).
        clueWriting: {
          type: "parallel",
          states: {
            input: {
              initial: "fresh",
              on: {
                // Internal (no target): must not exit the parallel state and
                // cancel the sibling region's in-flight LLM invoke.
                PLAYER_ACTION: { guard: "isSubmitClues", actions: "applySubmitClues" },
              },
              states: {
                fresh: {
                  always: [
                    { guard: "allCluesDone", target: "done" },
                    { guard: "timerShouldArm", target: "timed" },
                  ],
                },
                timed: {
                  entry: "setClueDeadline",
                  always: { guard: "allCluesDone", target: "done" },
                  after: {
                    clueTimeout: { target: "done", actions: "skipLateTransmission" },
                  },
                },
                done: {
                  entry: "clearClueDeadline",
                  always: { target: "#decrypto.active.resolving" },
                },
              },
            },
            ai: {
              initial: "maybeThinking",
              states: {
                maybeThinking: {
                  always: { guard: "noAiCluesPending", target: "idle" },
                  after: { aiBeat: { target: "computing" } },
                },
                computing: {
                  invoke: {
                    src: "computeAiClues",
                    input: ({ context }) => ({ ctx: context }),
                    onDone: { target: "maybeThinking", actions: "recordAiClues" },
                    onError: { target: "maybeThinking", actions: "recordFallbackClues" },
                  },
                },
                idle: { always: { guard: "aiCluesPending", target: "maybeThinking" } },
              },
            },
          },
        },

        // Sequential White-then-Black resolution of `current[txIdx]`.
        resolving: {
          initial: "guessing",
          states: {
            // As in clue writing, the input region leaves for the reveal once
            // every guess is in; the AI and advice regions are never final.
            guessing: {
              type: "parallel",
              entry: "setGuessDeadline",
              exit: "clearGuessDeadline",
              states: {
                input: {
                  initial: "open",
                  on: {
                    PLAYER_ACTION: { guard: "isGuessAction", actions: "applyGuessAction" },
                  },
                  states: {
                    open: {
                      always: {
                        guard: "allGuessesDone",
                        target: "#decrypto.active.resolving.reveal",
                      },
                      after: {
                        guessTimeout: { guard: "guessTimerOn", actions: "forceGuesses" },
                      },
                    },
                  },
                },
                ai: {
                  initial: "maybeThinking",
                  states: {
                    maybeThinking: {
                      always: { guard: "noAiGuessesPending", target: "idle" },
                      after: { aiBeat: { target: "computing" } },
                    },
                    computing: {
                      invoke: {
                        src: "computeAiGuesses",
                        input: ({ context }) => ({ ctx: context }),
                        onDone: { target: "maybeThinking", actions: "commitAiGuesses" },
                        onError: { target: "maybeThinking", actions: "commitFallbackGuesses" },
                      },
                    },
                    idle: { always: { guard: "aiGuessesPending", target: "maybeThinking" } },
                  },
                },
                advice: {
                  initial: "idle",
                  on: { PLAYER_ACTION: { guard: "isAskTeammate", actions: "markAsking" } },
                  states: {
                    idle: { always: { guard: "advicePending", target: "asking" } },
                    asking: {
                      invoke: {
                        src: "computeAdvice",
                        input: ({ context }) => ({ ctx: context }),
                        onDone: { target: "idle", actions: "recordAdvice" },
                        onError: { target: "idle", actions: "dropAdvice" },
                      },
                    },
                  },
                },
              },
            },

            // The verdict stays up until every person has read it and pressed
            // Continue (at most `revealTimeout`); an all-AI game keeps the beat.
            reveal: {
              entry: ["resolveCurrentTransmission", "clearRevealAcks"],
              on: {
                PLAYER_ACTION: { guard: "isContinue", actions: "ackReveal" },
              },
              always: { guard: "everyoneContinued", target: "revealDone" },
              after: {
                revealBeat: { guard: "noHumans", target: "revealDone" },
                revealTimeout: { target: "revealDone" },
              },
            },
            revealDone: {
              always: [
                {
                  guard: "hasNextTransmission",
                  target: "guessing",
                  actions: "advanceTransmission",
                },
                { target: "#decrypto.active.roundEnd" },
              ],
            },
          },
        },

        // Win/loss is evaluated ONLY here — tokens from both transmissions of
        // the round count together, and the simultaneous-threshold cases fall
        // through to the points tiebreak inside evaluateRoundEnd.
        roundEnd: {
          entry: "finalizeRound",
          after: {
            roundEndBeat: [
              { guard: "gameDecided", target: "#decrypto.gameOver" },
              { guard: "inTiebreak", target: "tiebreak" },
              { target: "roundStart" },
            ],
          },
        },

        // Points level after the last round: each team names the rival's four
        // keywords (people type them; an all-AI team's AI names them).
        // The parent's invoke (an all-AI team's naming) survives the advice
        // sub-states' transitions: they never exit `tiebreak`.
        tiebreak: {
          initial: "idle",
          on: {
            PLAYER_ACTION: [
              { guard: "isNameKeywords", actions: "nameKeywords" },
              { guard: "isAskTiebreak", actions: "markTiebreakAsking" },
            ],
          },
          invoke: {
            src: "computeAiKeywords",
            input: ({ context }) => ({ ctx: context }),
            onDone: { actions: "recordAiKeywords" },
          },
          states: {
            idle: { always: { guard: "tiebreakAdvicePending", target: "asking" } },
            asking: {
              invoke: {
                src: "computeTiebreakAdvice",
                input: ({ context }) => ({ ctx: context }),
                onDone: { target: "idle", actions: "recordTiebreakAdvice" },
                onError: { target: "idle", actions: "dropTiebreakAdvice" },
              },
            },
          },
          always: {
            guard: "tiebreakAnswered",
            target: "#decrypto.gameOver",
            actions: "finishTiebreak",
          },
          after: {
            tiebreakTimeout: {
              target: "#decrypto.gameOver",
              actions: ["closeTiebreak", "finishTiebreak"],
            },
          },
        },
      },
    },

    gameOver: {
      on: {
        START: { target: "active", actions: "initGame" },
        RESET: { target: "idle" },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// Spec
// ---------------------------------------------------------------------------

type DecryptoSnapshot = SnapshotFrom<typeof decryptoMachine>;

export function phaseOf(snapshot: DecryptoSnapshot): DecryptoViewPhase {
  const value = snapshot.value as string | Record<string, unknown>;
  if (value === "idle") return "idle";
  if (value === "gameOver") return "gameOver";
  if (typeof value === "object" && value !== null && "active" in value) {
    const active = (value as { active: unknown }).active;
    if (active === "roundStart") return "roundStart";
    if (active === "roundEnd") return "roundEnd";
    if (active === "tiebreak") return "tiebreak";
    if (typeof active === "object" && active !== null) {
      if ("tiebreak" in active) return "tiebreak";
      if ("clueWriting" in active) return "clueWriting";
      if ("resolving" in active) {
        const resolving = (active as { resolving: unknown }).resolving;
        return resolving === "reveal" ? "reveal" : "guessing";
      }
    }
  }
  return "idle";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toEvent(player: number, action: DecryptoAction): DecryptoMachineEvent {
  return { type: "PLAYER_ACTION", player, action };
}

function validateDecryptoAction(
  snapshot: DecryptoSnapshot,
  player: number,
  raw: unknown,
): ActionValidation<DecryptoMachineEvent> {
  if (!isRecord(raw)) return rejectAction("action must be an object");
  if (raw.type !== "PLAYER_ACTION") {
    return rejectAction(`unsupported action type "${String(raw.type)}"`);
  }
  if (!isRecord(raw.action)) {
    return rejectAction("PLAYER_ACTION is missing its `action` payload");
  }

  const ctx = snapshot.context;
  const phase = phaseOf(snapshot);
  const kind = raw.action.kind;

  if (kind === "submit-clues") {
    const parsed = parseActionSync(SubmitCluesActionSchema, raw.action);
    if (!parsed.ok) return rejectAction(parsed.reason);
    if (phase !== "clueWriting") return rejectAction("clues can't be submitted right now");
    const tx = pendingClueTransmissions(ctx).find((t) => t.encryptor === player);
    if (!tx) return rejectAction("you have no clues to give right now");
    const team = ctx.teams[tx.team];
    const legality = checkClueLegality(
      team.keywords,
      team.usedClues,
      parsed.value.clues,
      ctx.language,
    );
    if (!legality.ok) return rejectAction(legality.reason);
    return acceptAction(toEvent(player, { kind: "submit-clues", clues: parsed.value.clues }));
  }

  if (kind === "chat") {
    const parsed = parseActionSync(ChatActionSchema, raw.action);
    if (!parsed.ok) return rejectAction(parsed.reason);
    if (phase === "idle" || phase === "gameOver") {
      return rejectAction("chat is only available during a game");
    }
    if (!chatAllowed(ctx, player)) {
      return rejectAction("the encryptor can't talk to their team until their code is revealed");
    }
    return acceptAction(toEvent(player, { kind: "chat", text: parsed.value.text }));
  }

  if (kind === "note") {
    const parsed = parseActionSync(NoteActionSchema, raw.action);
    if (!parsed.ok) return rejectAction(parsed.reason);
    if (phase === "idle" || phase === "gameOver") {
      return rejectAction("notes are only available during a game");
    }
    const team = teamOf(ctx, player);
    if (team === null) return rejectAction("only a team member can write notes");
    if (ctx.teams[team].players.length >= 2 && !chatAllowed(ctx, player)) {
      return rejectAction("the encryptor can't write notes until their code is revealed");
    }
    const { digit, text } = parsed.value;
    return acceptAction(toEvent(player, { kind: "note", digit, text }));
  }

  if (kind === "ask-teammate") {
    const purpose = raw.action.purpose;
    if (purpose !== "decode" && purpose !== "intercept") return rejectAction("unknown guess");
    if (phase !== "guessing" || !canAskTeammate(ctx, player, purpose)) {
      return rejectAction("there is no AI teammate to ask right now");
    }
    return acceptAction(toEvent(player, { kind: "ask-teammate", purpose }));
  }

  if (kind === "ask-tiebreak") {
    if (phase !== "tiebreak" || !ctx.tiebreak) return rejectAction("there is no tiebreak now");
    const team = teamOf(ctx, player);
    if (team !== null && ctx.tiebreak.guesses[team] !== null) {
      return rejectAction("your team has already answered");
    }
    if (team !== null && ctx.tiebreak.advice[team] !== null) {
      return rejectAction("your AI teammate has already been asked");
    }
    if (!canAskTiebreak(ctx, player)) return rejectAction("there is no AI teammate to ask");
    return acceptAction(toEvent(player, { kind: "ask-tiebreak" }));
  }

  if (kind === "hand-over") {
    const seat = raw.action.seat;
    if (typeof seat !== "number" || !Number.isInteger(seat)) return rejectAction("pick a seat");
    const problem = handOverProblem(ctx, player, seat, Date.now());
    if (problem) return rejectAction(problem);
    return acceptAction(toEvent(player, { kind: "hand-over", seat }));
  }

  if (kind === "name-keywords") {
    const parsed = parseActionSync(NameKeywordsActionSchema, raw.action);
    if (!parsed.ok) return rejectAction(parsed.reason);
    if (phase !== "tiebreak" || !ctx.tiebreak) return rejectAction("there is no tiebreak now");
    const team = teamOf(ctx, player);
    if (team === null || !ctx.humanPlayers.includes(player)) {
      return rejectAction("only a team member can answer");
    }
    if (ctx.tiebreak.guesses[team] !== null) return rejectAction("your team has already answered");
    return acceptAction(toEvent(player, { kind: "name-keywords", words: parsed.value.words }));
  }

  // Enumerable actions: the client may only pick a move the engine offered,
  // and the event is rebuilt from the engine's own object.
  const legal = legalActionsFor(ctx, phase, player);
  if (legal.length === 0) return rejectAction("you have no legal actions right now");
  const match = matchLegalAction(legal, raw.action);
  if (match === undefined) return rejectAction("that action is not legal in the current state");
  return acceptAction(toEvent(player, match));
}

interface DecryptoReplayLog {
  formatVersion: 1;
  variant: DecryptoContext["variant"];
  language: DecryptoContext["language"];
  seed: number;
  keywords: [string[] | null, string[] | null];
  rounds: DecryptoContext["history"];
  chat: DecryptoContext["chat"];
  result: DecryptoResult;
  playerCount: number;
  scores: [number, number];
  winner?: Team;
  /** Per seat, the AI tier that played it at the end, or null for a person. */
  aiModels: (string | null)[];
}

/** The machine with its AI seats bound to `agent` — how the server gives each session its model. */
export function withDecryptoAgent(agent: DecryptoAiAgent): typeof decryptoMachine {
  return decryptoMachine.provide({ actors: aiActors(agent) });
}

export const decryptoSpec: GameMachineSpec<
  typeof decryptoMachine,
  DecryptoPlayerView,
  DecryptoAction,
  DecryptoResult,
  DecryptoConfig
> = {
  machine: decryptoMachine,
  manifest: decryptoManifest,

  // Three seats is the Interceptor variant (seat 2 intercepts); four is 2v2.
  buildStart: ({ seats, config, seed }) => ({
    type: "START",
    variant: seats.length === 3 ? "interceptor" : "standard",
    seatCount: seats.length,
    language: config.language,
    timerEnabled: config.timerEnabled,
    guessTimerEnabled: config.guessTimerEnabled,
    humanPlayers: humanSeats(seats),
    aiModels: seatStrategies(seats),
    seed,
  }),

  getPlayerView(snapshot, player) {
    return buildPlayerView(snapshot.context, phaseOf(snapshot), player);
  },

  getLegalActions(snapshot, player) {
    return legalActionsFor(snapshot.context, phaseOf(snapshot), player);
  },

  validateAction(snapshot, player, raw) {
    return validateDecryptoAction(snapshot, player, raw);
  },

  // -1 in every in-game phase: clue-writing and guessing are simultaneous,
  // and team chat / drafts must flow from any seat at any time — a single
  // "active player" would make the server's turn validation reject them.
  getActivePlayer(snapshot) {
    return phaseOf(snapshot) === "idle" ? 0 : -1;
  },

  getResult(snapshot) {
    return snapshot.context.result;
  },

  isGameOver(snapshot) {
    return snapshot.matches("gameOver");
  },

  getOutcome(snapshot) {
    const ctx = snapshot.context;
    if (!snapshot.matches("gameOver") || ctx.result === null) return null;
    const seats = Array.from({ length: ctx.seatCount }, (_, seat) => seat);
    return {
      kind: "teams",
      teamOf: seats.map((seat) => teamOf(ctx, seat) ?? 0),
      // No winner is a shared result — neither team came out ahead.
      winningTeam: ctx.result.winner ?? null,
      teamScores: [...ctx.result.points],
    };
  },

  getReplayLog(snapshot): DecryptoReplayLog | null {
    const ctx = snapshot.context;
    // Null until game over — a mid-game persist must never leak keywords.
    if (!snapshot.matches("gameOver") || ctx.result === null) return null;
    return {
      formatVersion: 1,
      variant: ctx.variant,
      language: ctx.language,
      seed: ctx.seed,
      keywords: [
        ctx.teams[0].keywords ? [...ctx.teams[0].keywords] : null,
        ctx.teams[1].keywords ? [...ctx.teams[1].keywords] : null,
      ],
      rounds: ctx.history,
      chat: ctx.chat,
      result: ctx.result,
      playerCount: ctx.seatCount,
      scores: ctx.result.points,
      winner: ctx.result.winner,
      aiModels: [...ctx.aiModels],
    };
  },
};
