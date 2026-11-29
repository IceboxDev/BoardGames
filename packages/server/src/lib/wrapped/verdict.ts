// The one AI-written line in a member's Wrapped: a short, warm verdict on
// their year, written from the facts their own story already tells (nothing
// else about them reaches the model). Written once per draft build, editable
// by the admin, and never required — without a provider the archetype's
// tagline stands in.

import { z } from "zod";
import { aiAvailable, structuredGenerate } from "../ai/index.ts";

const VERDICT_BUDGET_MS = 45_000;
export const VERDICT_MAX = 220;

const JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: { verdict: { type: "string" } },
  required: ["verdict"],
} as const;

const ResultSchema = z.object({ verdict: z.string().min(1) });

const SYSTEM = `You write the closing line of a board-game group's "Wrapped" — a friend's year in review, shown to them alone at the end of a story of slides.

Rules:
- One or two sentences, at most ${VERDICT_MAX} characters, second person ("you").
- Warm, witty and specific: build on one or two of the most striking facts you are given. Light teasing is fine; never mean, never about losing, never about being absent.
- Only use the facts given. Never invent games, people, numbers or events.
- No hashtags, no emoji, no quotation marks around the line, no "In conclusion".`;

export type VerdictInput = {
  name: string;
  year: number;
  archetype: string;
  facts: readonly string[];
};

function tidy(text: string): string {
  const line = text
    .replace(/\s+/g, " ")
    .replace(/^["'“]+|["'”]+$/g, "")
    .trim();
  return line.length <= VERDICT_MAX ? line : `${line.slice(0, VERDICT_MAX - 1).trimEnd()}…`;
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
      reasoningEffort: "low",
    });
    const parsed = ResultSchema.safeParse(raw);
    return parsed.success ? tidy(parsed.data.verdict) : null;
  } catch (err) {
    console.warn(
      `[wrapped] verdict for ${input.name} failed:`,
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}
