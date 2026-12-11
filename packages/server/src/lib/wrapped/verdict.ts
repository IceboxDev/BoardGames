// The one AI-written line in a member's Wrapped: a short, warm verdict on
// their year, written from the facts their own story already tells (nothing
// else about them reaches the model). Written once per draft build, editable
// by the admin, and never required — without one the verdict slide is left
// out of the story.

import { z } from "zod";
import { aiAvailable, structuredGenerate } from "../ai/index.ts";

const VERDICT_BUDGET_MS = 45_000;
export const VERDICT_MAX = 220;

const JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    drafts: { type: "array", items: { type: "string" } },
    verdict: { type: "string" },
  },
  required: ["drafts", "verdict"],
} as const;

const ResultSchema = z.object({ drafts: z.array(z.string()), verdict: z.string().min(1) });

const SYSTEM = `You write the note inside a sealed letter that closes a friend's year in our board-game group ("Wrapped"). They open it last, after slides have already shown them every number of their year. So the note must not recap stats: its job is to make them feel something — seen, missed, proud, or laughing.

How to write it:
- Pick ONE thread from the facts that has a human pulse: a person they kept ending up beside, the game they fell for, the night they first turned up, a habit the group noticed. Leave everything else out.
- Say what that meant, the way a friend would at the end of a night: plain words, concrete things (a chair, the box on the shelf, the walk home) over abstractions.
- At most one number, and only if it lands harder than words would.
- Two or three short sentences, ${VERDICT_MAX} characters at the very most (count them; aim for 150–190), to "you". End on a warm image or a small look ahead — never on a summary.
- The facts are the slides' own copy and carry the slides' jokes ("the group listens to you", "the others know"): never reuse or paraphrase those lines.
- The letter already opens "Dear <first name>," — never use their name in the note.
- Only what the facts say: never invent people, games, numbers, places or events.
- Never: semicolons, lists of achievements, "which says a lot", "speaks volumes", "know exactly", "testament", "journey", "legend", "here's to", "safe to say", "proof that", "not bad", "in conclusion", emoji, hashtags, quotation marks around the note.

Bad (stat soup, filler, no feeling): "Five nights, and Sam was at every one of them, which says a lot about you; add Catan with 3 wins from 8 plays, and the others know exactly where you'll sit."
A good note sounds like one person, not a template: its image comes from THEIR facts (the game they loved, the person beside them, the day they arrived), not from stock furniture. Avoid the stock moves: saving or warming a chair or seat, "stopped being guests", "walked in", "the table hasn't recovered", "fixture", a box "waiting on the shelf".
Do not claim what anyone felt, said or did — them or the group ("we felt it for weeks", "you looked delighted", "nobody lit up like you") — unless a fact says it. Warmth comes from what you choose to notice, not from invented moments.

Write three different drafts in "drafts" (each on a different thread or angle), then put the one that would move them most in "verdict", tightened if it can be.`;

export type VerdictInput = {
  name: string;
  year: number;
  archetype: string;
  facts: readonly string[];
};

/**
 * The note without the member's name: the letter's salutation already says it,
 * so "Julian, you came…" and "…for you, Julian." lose it.
 */
export function withoutName(text: string, fullName: string): string {
  let out = text;
  // Every leading part of the name, longest first: "Juan Carlos Perez", "Juan Carlos", "Juan".
  const words = fullName.trim().split(/\s+/);
  for (const name of words.map((_, i) => words.slice(0, words.length - i).join(" "))) {
    if (!name) continue;
    const n = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out
      .replace(new RegExp(`^${n},\\s*(\\p{L})`, "u"), (_, c: string) => c.toUpperCase())
      .replace(new RegExp(`,\\s*${n}(?=[.!?,])`, "gu"), "");
  }
  return out;
}

function tidy(text: string, name: string): string {
  const line = withoutName(
    text
      .replace(/\s+/g, " ")
      .replace(/^["'“]+|["'”]+$/g, "")
      .trim(),
    name,
  );
  if (line.length <= VERDICT_MAX) return line;
  // Too long: keep the whole sentences that fit, never a word cut in half.
  const sentences = line.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [];
  let kept = "";
  for (const s of sentences) {
    if ((kept + s).trim().length > VERDICT_MAX) break;
    kept += s;
  }
  return kept.trim() || `${line.slice(0, VERDICT_MAX - 1).trimEnd()}…`;
}

/** The member's verdict, or null when no provider is configured or the call fails. */
export async function writeVerdict(input: VerdictInput): Promise<string | null> {
  if (!aiAvailable() || input.facts.length === 0) return null;
  try {
    const raw = await structuredGenerate({
      feature: "wrapped",
      label: "wrapped",
      system: SYSTEM,
      user: [
        {
          type: "text",
          text: [
            `Member: ${input.name}`,
            `Year: ${input.year}`,
            `Their player personality: ${input.archetype}`,
            "Facts from their year:",
            ...input.facts.slice(0, 30).map((f) => `- ${f}`),
          ].join("\n"),
        },
      ],
      schemaName: "wrapped_verdict",
      jsonSchema: JSON_SCHEMA as unknown as Record<string, unknown>,
      budgetMs: VERDICT_BUDGET_MS,
      reasoningEffort: "medium",
    });
    const parsed = ResultSchema.safeParse(raw);
    return parsed.success ? tidy(parsed.data.verdict, input.name) : null;
  } catch (err) {
    console.warn(
      `[wrapped] verdict for ${input.name} failed:`,
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}
