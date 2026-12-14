import type {
  DecryptoAiAgent,
  EncryptInput,
  GuessInput,
  NameKeywordsInput,
} from "@boardgames/core/games/decrypto/ai/agent";
import { fallbackClues, fallbackGuess } from "@boardgames/core/games/decrypto/ai/fallback";
import {
  canonicalDecryptoModel,
  DEFAULT_DECRYPTO_MODEL,
} from "@boardgames/core/games/decrypto/ai/models";
import {
  type ClueNote,
  type GuessNote,
  noteText,
  STAND_IN_CLUE_NOTE,
  standInGuessNote,
} from "@boardgames/core/games/decrypto/notes";
import { checkClueLegality, isValidCode, keywordForm } from "@boardgames/core/games/decrypto/rules";
import type { Code } from "@boardgames/core/games/decrypto/types";
import { DECRYPTO_WORDS } from "@boardgames/core/games/decrypto/words";
import { DECRYPTO_WORDS_DE } from "@boardgames/core/games/decrypto/words-de";
import { z } from "zod";
import { type AiRole, causeChain, structuredGenerate, tierModel } from "../lib/ai";
import {
  armModelsOf,
  keywordFlagsOf,
  mastermindEncryptNoted,
  mastermindGuessNoted,
} from "./decrypto-mastermind";
import {
  decodeSystem,
  ENCRYPT_JSON_SCHEMA,
  encryptSystem,
  encryptUser,
  GUESS_JSON_SCHEMA,
  guessUser,
  interceptSystem,
  languageNote,
  RawEncryptSchema,
  RawGuessSchema,
} from "./decrypto-prompts";

/**
 * LLM-backed Decrypto agent. Bound to each new session's machine while AI is
 * available (see `games/registry.ts`); otherwise the deterministic core
 * fallback plays and games remain playable (the AI team just communicates in
 * noise).
 *
 * The seat's strategy string is an abstract difficulty tier (legacy GPT ids
 * canonicalize to one). Scout and Analyst answer in ONE call on the profile's
 * balanced / smart model; Mastermind runs the search in
 * `decrypto-mastermind.ts` (candidates per digit → simulated readers →
 * the best triple for the score → play-outs; ensemble guesses). Every entry
 * point catches, re-prompts once on a rules violation, and falls back
 * deterministically — and the machine's own race + sanitize sits above this
 * as the last belt, so nothing here can wedge a session.
 *
 * PROMPT DESIGN (`decrypto-prompts.ts`) — the whole game is the clue-history
 * table. Both roles get the history GROUPED BY DIGIT (exactly the table a
 * human keeps on the note sheet), and the output schemas force per-clue
 * reasoning scaffolds.
 */

/**
 * Per-call budgets inside the machine's race (encrypt 120 s, guess 60 s): a
 * corrective re-prompt only has whatever remains of the race before the
 * deterministic fallback answers anyway. DECRYPTO_REASONING_EFFORT
 * (low|medium|high) trades the one-call tiers' quality for latency.
 */
const ENCRYPT_BUDGET_MS = 80_000;
const GUESS_BUDGET_MS = 40_000;

export type Effort = "low" | "medium" | "high";

function reasoningEffort(): Effort {
  const value = process.env.DECRYPTO_REASONING_EFFORT;
  return value === "low" || value === "high" ? value : "medium";
}

// ---------------------------------------------------------------------------
// Tiers
// ---------------------------------------------------------------------------

export const MASTERMIND = "decrypto-expert";

/** Tier id → the AI profile's role (lib/ai/models.ts); the env var pins one tier to a model. */
const TIER_MODELS: Record<string, { env: string; role: AiRole }> = {
  "decrypto-medium": { env: "DECRYPTO_MODEL_MEDIUM", role: "balanced" },
  "decrypto-hard": { env: "DECRYPTO_MODEL_HARD", role: "smart" },
  [MASTERMIND]: { env: "DECRYPTO_MODEL_EXPERT", role: "smart" },
};

/** Any stored strategy string → a known tier. Unknown ids play Mastermind: a client picks a tier, never a billed model. */
export function tierOf(raw: string | null | undefined): string {
  // A bench arm's flags ride after a colon ("decrypto-hard:fable"): the tier is before it.
  const tier = canonicalDecryptoModel(raw || DEFAULT_DECRYPTO_MODEL).split(":")[0] ?? "";
  return TIER_MODELS[tier] ? tier : MASTERMIND;
}

/** The registry id a tier's one-call answers run on (Mastermind: its main model). */
export function modelForTier(raw: string): string {
  const entry = TIER_MODELS[tierOf(raw)];
  if (!entry) throw new Error("decrypto tier table is empty");
  // A bench arm ("decrypto-hard:fable") may pin its role's model; never outside benches.
  const pinned = armModelsOf(raw);
  return (
    (entry.role === "smart" || entry.role === "balanced" ? pinned[entry.role] : undefined) ??
    tierModel(entry.env, entry.role)
  );
}

// ---------------------------------------------------------------------------
// One-call answers
// ---------------------------------------------------------------------------

export interface Encrypted {
  clues: [string, string, string];
  note: ClueNote;
}

export interface Guessed {
  code: Code;
  note: GuessNote;
}

async function callEncrypt(input: EncryptInput, violation?: string): Promise<Encrypted> {
  const raw = await structuredGenerate({
    feature: "decrypto",
    label: "decrypto",
    modelOverride: modelForTier(input.model),
    system: encryptSystem(),
    user: encryptUser(input, violation),
    schemaName: "decrypto_clues",
    jsonSchema: ENCRYPT_JSON_SCHEMA,
    budgetMs: ENCRYPT_BUDGET_MS,
    reasoningEffort: reasoningEffort(),
  });
  const parsed = RawEncryptSchema.parse(raw);
  // The entries carry their target digit — realign to code order in case the
  // model listed them by digit instead of by position.
  const byDigit = new Map(parsed.clues.map((c) => [c.digit, c]));
  const realigned = input.code.map((d) => byDigit.get(d));
  const entries = realigned.every((c) => c !== undefined) ? realigned : parsed.clues;
  return {
    clues: entries.slice(0, 3).map((c) => c?.clue ?? "") as [string, string, string],
    note: {
      clues: entries.slice(0, 3).map((c) => ({
        link: noteText(c?.link ?? c?.facet),
        cover: noteText(c?.interceptorTest),
      })),
      tableRead: noteText(parsed.tableRead),
      search: null,
      standIn: false,
      cost: null,
      traceIds: [],
    },
  };
}

/** A one-call guess's per-clue reasons → its note. */
export function oneCallGuessNote(
  purpose: GuessInput["purpose"],
  code: readonly number[],
  reasons: readonly (string | undefined)[],
): GuessNote {
  return {
    purpose,
    picks: code.slice(0, 3).map((digit, i) => ({
      digit,
      why: noteText(reasons[i]),
      chances: null,
    })),
    columns: null,
    candidates: [],
    verdict: null,
    standIn: false,
    cost: null,
    traceIds: [],
  };
}

/** One guess on `model` (a registry id) — a one-call tier's answer, or a simulated person's. */
export async function guessWithModel(
  model: string,
  input: GuessInput,
  effort: Effort = reasoningEffort(),
  violation?: string,
): Promise<[number, number, number]> {
  return (await guessWithModelNoted(model, input, effort, violation)).code;
}

/** `guessWithModel`, with each clue's reasoning beside the code. */
export async function guessWithModelNoted(
  model: string,
  input: GuessInput,
  effort: Effort = reasoningEffort(),
  violation?: string,
): Promise<{ code: [number, number, number]; reasons: string[] }> {
  const raw = await structuredGenerate({
    feature: "decrypto",
    label: "decrypto",
    modelOverride: model,
    system: input.purpose === "decode" ? decodeSystem() : interceptSystem(),
    user: guessUser(input, violation),
    schemaName: "decrypto_guess",
    jsonSchema: GUESS_JSON_SCHEMA,
    budgetMs: GUESS_BUDGET_MS,
    reasoningEffort: effort,
  });
  const parsed = RawGuessSchema.parse(raw);
  const reasons = parsed.assignments.map((a) => a.reasoning);
  if (isValidCode(parsed.code)) return { code: parsed.code, reasons };
  // The final field disagreed with itself — fall back to the per-clue digits.
  return {
    code: parsed.assignments.map((a) => a.digit) as [number, number, number],
    reasons,
  };
}

function standInClues(input: EncryptInput): Encrypted {
  return { clues: fallbackClues(input), note: STAND_IN_CLUE_NOTE };
}

async function oneCallEncryptNoted(input: EncryptInput): Promise<Encrypted> {
  let answer = await callEncrypt(input);
  let legality = checkClueLegality(
    input.keywords,
    input.forbiddenClues,
    answer.clues,
    input.language,
  );
  if (!legality.ok) {
    // One corrective re-prompt with the violation, then give up on the LLM.
    answer = await callEncrypt(input, legality.reason);
    legality = checkClueLegality(
      input.keywords,
      input.forbiddenClues,
      answer.clues,
      input.language,
    );
    if (!legality.ok) return standInClues(input);
  }
  return answer;
}

async function oneCallEncrypt(input: EncryptInput): Promise<[string, string, string]> {
  return (await oneCallEncryptNoted(input)).clues;
}

async function oneCallGuessNoted(input: GuessInput): Promise<Guessed> {
  const model = modelForTier(input.model);
  const first = await guessWithModelNoted(model, input);
  if (isValidCode(first.code)) {
    return { code: first.code, note: oneCallGuessNote(input.purpose, first.code, first.reasons) };
  }
  const second = await guessWithModelNoted(
    model,
    input,
    reasoningEffort(),
    `digits must be three DIFFERENT values, got ${first.code.join("-")}`,
  );
  if (!isValidCode(second.code)) throw new Error(`invalid guess ${second.code.join("-")}`);
  return { code: second.code, note: oneCallGuessNote(input.purpose, second.code, second.reasons) };
}

/** A guess as the tier `tier` plays it, with its note. */
export function guessAsNoted(tier: string, input: GuessInput): Promise<Guessed> {
  const asTier = { ...input, model: tier };
  return tierOf(tier) === MASTERMIND ? mastermindGuessNoted(asTier) : oneCallGuessNoted(asTier);
}

/** A guess as the tier `tier` plays it — what the Mastermind's play-outs ask its teammate and rival. */
export async function guessAs(tier: string, input: GuessInput): Promise<Code> {
  return (await guessAsNoted(tier, input)).code;
}

// ---------------------------------------------------------------------------
// The keyword tiebreak
// ---------------------------------------------------------------------------

const NAME_KEYWORDS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["keywords"],
  properties: {
    keywords: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      items: { type: "string" },
      description: "Your single best word for each of the rival's keywords 1–4, in order.",
    },
  },
} as const;

/** `kwcand`: candidates per column FIRST (a brainstorm meant to steer), then the four names. */
const NAME_CANDIDATES_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["columns", "keywords"],
  properties: {
    columns: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      description: "For keywords 1–4 in order: the words that could be it, likeliest first.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["candidates"],
        properties: {
          candidates: {
            type: "array",
            minItems: 1,
            maxItems: 5,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["word", "chance"],
              properties: {
                word: { type: "string" },
                chance: { type: "number", description: "0–1: how likely this is the keyword." },
              },
            },
          },
        },
      },
    },
    keywords: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      items: { type: "string" },
      description: "Your single best word for each keyword 1–4, in order.",
    },
  },
} as const;

const RawNameKeywordsSchema = z.object({ keywords: z.array(z.string()).min(1).max(4) });
const RawNameCandidatesSchema = z.object({
  columns: z
    .array(
      z.object({
        candidates: z.array(z.object({ word: z.string(), chance: z.number() })).max(8),
      }),
    )
    .max(4),
  keywords: z.array(z.string()).min(1).max(4),
});

const NAME_SYSTEM =
  "You play Decrypto. The game is tied on points, so each team must name the opposing team's four secret keywords. Each keyword is a single common noun (e.g. OCEAN, TIGER, CANDLE). Every clue below was given for the keyword with that number. Name the one word you think each keyword most likely is — a single word, not a description.";
/** `kwexact`: the scoring rule spelled out (only an exact word scores). */
const NAME_EXACT =
  " Only an exact match counts (a plural is fine), so name the plain dictionary word the clues share, not a near-synonym or a broader category.";

/** The keyword tiebreak waits up to the machine's 60 s for an AI answer: finish inside it. */
const NAME_TOTAL_MS = 55_000;

/** The user message: the rival's clues per column, the team's earlier reads, the deck if shown. */
export function nameKeywordsUser(input: NameKeywordsInput, deck: readonly string[] | null): string {
  const columns = [1, 2, 3, 4].map((digit) => {
    const clues = input.rivalRevealedClues
      .filter((c) => c.digit === digit)
      .map((c) => `"${c.clue}" (round ${c.round})`);
    const read = input.columnReads[digit - 1];
    return `Keyword ${digit}: ${clues.length ? clues.join(", ") : "no clues revealed"}${read ? ` — your earlier read: ${read}` : ""}`;
  });
  const deckLine = deck
    ? `Every keyword is one of these deck words: ${[...deck].sort().join(", ")}.`
    : null;
  return [languageNote(input.language), deckLine, ...columns].filter(Boolean).join("\n");
}

interface Naming {
  keywords: string[];
  /** Per column, the candidate words with chances (kwcand / kwjudge brainstorms). */
  candidates: { word: string; chance: number }[][] | null;
}

async function nameOnce(
  input: NameKeywordsInput,
  opts: {
    effort: Effort;
    candidates: boolean;
    deck: readonly string[] | null;
    exact: boolean;
    budgetMs: number;
  },
): Promise<Naming> {
  const base = {
    feature: "decrypto" as const,
    modelOverride: modelForTier(input.model),
    system: NAME_SYSTEM + (opts.exact ? NAME_EXACT : ""),
    user: nameKeywordsUser(input, opts.deck),
    budgetMs: opts.budgetMs,
    reasoningEffort: opts.effort,
  };
  if (!opts.candidates) {
    const raw = await structuredGenerate({
      ...base,
      label: "decrypto-keywords",
      schemaName: "decrypto_keywords",
      jsonSchema: NAME_KEYWORDS_JSON_SCHEMA,
    });
    return { keywords: RawNameKeywordsSchema.parse(raw).keywords, candidates: null };
  }
  const raw = await structuredGenerate({
    ...base,
    label: "decrypto-keywords-cand",
    schemaName: "decrypto_keyword_candidates",
    jsonSchema: NAME_CANDIDATES_JSON_SCHEMA,
  });
  const parsed = RawNameCandidatesSchema.parse(raw);
  return { keywords: parsed.keywords, candidates: parsed.columns.map((c) => c.candidates) };
}

/** Per column, the word most namings agree on (by `keywordForm`); a tie keeps the earliest naming's. */
export function pluralityNames(namings: readonly (readonly string[])[]): string[] {
  return [0, 1, 2, 3].map((col) => {
    const counts = new Map<string, { word: string; n: number; first: number }>();
    namings.forEach((names, i) => {
      const word = names[col]?.trim() ?? "";
      const form = keywordForm(word);
      if (!form) return;
      const c = counts.get(form) ?? { word, n: 0, first: i };
      c.n++;
      counts.set(form, c);
    });
    let best: { word: string; n: number; first: number } | null = null;
    for (const c of counts.values()) {
      if (!best || c.n > best.n || (c.n === best.n && c.first < best.first)) best = c;
    }
    return best?.word ?? "";
  });
}

/** Per column, every candidate word pooled from several brainstorms: summed chance, best first. */
export function pooledCandidates(
  namings: readonly Naming[],
): { word: string; chance: number; votes: number }[][] {
  return [0, 1, 2, 3].map((col) => {
    const pool = new Map<string, { word: string; chance: number; votes: number }>();
    const add = (word: string, chance: number, vote: boolean) => {
      const form = keywordForm(word);
      if (!form) return;
      const p = pool.get(form) ?? { word: word.trim(), chance: 0, votes: 0 };
      p.chance += Math.max(0, Math.min(1, chance));
      if (vote) p.votes++;
      pool.set(form, p);
    };
    for (const n of namings) {
      for (const c of n.candidates?.[col] ?? []) add(c.word, c.chance, false);
      add(n.keywords[col] ?? "", 0, true);
    }
    return [...pool.values()].sort((a, b) => b.votes - a.votes || b.chance - a.chance);
  });
}

const NAME_JUDGE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["keywords"],
  properties: {
    keywords: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      items: { type: "string" },
      description:
        "Keywords 1–4 in order: one word each — a proposed word or a better one the clues point to.",
    },
  },
} as const;

/** `kwjudge`: one strong call weighs three brainstorms' proposals column by column. */
async function judgeNames(
  input: NameKeywordsInput,
  pooled: { word: string; chance: number; votes: number }[][],
  deck: readonly string[] | null,
  exact: boolean,
  budgetMs: number,
): Promise<string[]> {
  const proposals = pooled
    .map(
      (col, i) =>
        `Keyword ${i + 1} proposals: ${col
          .slice(0, 8)
          .map((c) => `${c.word} (named by ${c.votes}/3, summed chance ${c.chance.toFixed(2)})`)
          .join("; ")}`,
    )
    .join("\n");
  const raw = await structuredGenerate({
    feature: "decrypto",
    label: "decrypto-keywords-judge",
    modelOverride: modelForTier(input.model),
    system: `${NAME_SYSTEM}${exact ? NAME_EXACT : ""} Three teammates each proposed words; weigh every proposal against ALL the clues of its column (a keyword must explain each of them) and give the final four.`,
    user: `${nameKeywordsUser(input, deck)}\n\n${proposals}`,
    schemaName: "decrypto_keywords_judge",
    jsonSchema: NAME_JUDGE_JSON_SCHEMA,
    budgetMs,
    reasoningEffort: "high",
  });
  return RawNameKeywordsSchema.parse(raw).keywords;
}

/** The rulebook's last tiebreak: name the rival's four keywords from their clues. */
export async function nameKeywords(input: NameKeywordsInput): Promise<string[]> {
  const flags = new Set(keywordFlagsOf(input.model));
  // The deck is shown since 2026-12-14 (owner: the best players know it by heart):
  // 76.4 -> 93.4 % of keywords named on 398 tune states, level games won 69 / lost 12.
  const deck = flags.has("kwnodeck")
    ? null
    : input.language === "de"
      ? DECRYPTO_WORDS_DE
      : DECRYPTO_WORDS;
  const exact = flags.has("kwexact");
  // Medium since 2026-12-13: +0.08 keywords a state over low on 398 tune states (p 0.001),
  // +0.10 on the 114 held out (p 0.04); p95 9 s. `kwlow` = the old setting, for benches.
  const effort: Effort = flags.has("kwhigh") ? "high" : flags.has("kwlow") ? "low" : "medium";
  const started = Date.now();
  const left = () => Math.max(1_000, NAME_TOTAL_MS - (Date.now() - started));
  if (flags.has("kwjudge")) {
    const drafts = await Promise.allSettled(
      [0, 1, 2].map(() =>
        nameOnce(input, { effort, candidates: true, deck, exact, budgetMs: 25_000 }),
      ),
    );
    const ok = drafts.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
    if (ok.length === 0) throw new Error("every keyword brainstorm failed");
    try {
      return await judgeNames(input, pooledCandidates(ok), deck, exact, left());
    } catch (err) {
      console.warn("[decrypto] keyword judge failed, taking the plurality:", causeChain(err));
      return pluralityNames(ok.map((n) => n.keywords));
    }
  }
  if (flags.has("kwvote")) {
    const drafts = await Promise.allSettled(
      [0, 1, 2].map(() =>
        nameOnce(input, {
          effort,
          candidates: flags.has("kwcand"),
          deck,
          exact,
          budgetMs: left(),
        }),
      ),
    );
    const ok = drafts.flatMap((d) => (d.status === "fulfilled" ? [d.value.keywords] : []));
    if (ok.length === 0) throw new Error("every keyword naming failed");
    return pluralityNames(ok);
  }
  const once = await nameOnce(input, {
    effort,
    candidates: flags.has("kwcand"),
    deck,
    exact,
    budgetMs: Math.min(GUESS_BUDGET_MS, left()),
  });
  return once.keywords;
}

// ---------------------------------------------------------------------------
// The agent
// ---------------------------------------------------------------------------

export const openAiDecryptoAgent = {
  async encrypt(input): Promise<Encrypted> {
    try {
      if (tierOf(input.model) === MASTERMIND) {
        const answer = await mastermindEncryptNoted(input, {
          guessAs,
          guessWithModel,
          oneCallEncrypt,
          oneCallEncryptNoted,
          modelForTier,
        });
        if (
          checkClueLegality(input.keywords, input.forbiddenClues, answer.clues, input.language).ok
        ) {
          return answer;
        }
        return await oneCallEncryptNoted(input);
      }
      return await oneCallEncryptNoted(input);
    } catch (err) {
      console.error("[decrypto] encrypt failed, using fallback:", causeChain(err));
      return standInClues(input);
    }
  },

  async guess(input): Promise<Guessed> {
    try {
      return await guessAsNoted(input.model, input);
    } catch (err) {
      console.error("[decrypto] guess failed, using fallback:", causeChain(err));
      const code = fallbackGuess(input);
      return { code, note: standInGuessNote(input.purpose, code) };
    }
  },

  async nameKeywords(input): Promise<string[]> {
    return nameKeywords(input);
  },
} satisfies DecryptoAiAgent;
