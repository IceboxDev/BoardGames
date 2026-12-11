// Quiz Capture, question rounds: the checks every model answer passes before the phone shows it,
// the polish guard, and question matching. Pure.

export interface CapturedQuestion {
  n: number;
  text: string;
  complete: boolean;
}
export interface Dropped {
  n: unknown;
  text: string;
  why: "shape" | "german" | "not-a-question" | "duplicate";
}

/** German question words at the start = the table, not the host. (No umlaut check: Munich
 *  questions name places like Nymphenburger Straße.) */
export const looksGerman = (t: string): boolean =>
  /^(wer|wie|wo|wann|warum|welche[rsnm]?|ist|sind|und|was|wieso)\b/i.test(String(t).trim());

/** A quiz question reads as one: at least 4 words, and it ends with "?", asks with a wh-word
 *  ("Monrovia is the capital of which African country"), or opens with a quiz instruction ("Name either
 *  one of…"). 2026-11-30: the audio check returned "Green vomit sun" as question 6, the round counted it
 *  as confirmed and closed on it. */
const QUIZ_VERBS =
  /^(name|give|list|identify|complete|finish|spell|translate|unscramble|rearrange|unjumble|find|work out|decode|convert|add|multiply|true or false|guess|calculate|estimate|put)\b/i;
const WH = /\b(who|whom|whose|what|which|where|when|why|how)\b/i;
export function looksLikeQuestion(t: string): boolean {
  const text = String(t).trim();
  if (text.split(/\s+/).length < 4) return false;
  return text.endsWith("?") || WH.test(text) || QUIZ_VERBS.test(text);
}

/** The contract the phone relies on: 1 ≤ n ≤ rounds size, 8–300 characters, not German,
 *  a real question (`looksLikeQuestion`), one per number (the complete one, then the longer one). */
export function checkQuestions(
  data: unknown,
  n: number,
): { questions: CapturedQuestion[]; dropped: Dropped[] } {
  const list = (data as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(list)) throw new Error("questions missing");
  const byN = new Map<number, CapturedQuestion>();
  const dropped: Dropped[] = [];
  for (const raw of list as Record<string, unknown>[]) {
    const text = typeof raw?.text === "string" ? raw.text.replace(/\s+/g, " ").trim() : "";
    const qn = raw?.n;
    const ok =
      typeof qn === "number" &&
      Number.isInteger(qn) &&
      qn >= 1 &&
      qn <= n &&
      text.length >= 8 &&
      text.length <= 300 &&
      typeof raw.complete === "boolean";
    if (!ok) {
      dropped.push({ n: qn, text: text.slice(0, 60), why: "shape" });
      continue;
    }
    if (looksGerman(text)) {
      dropped.push({ n: qn, text: text.slice(0, 60), why: "german" });
      continue;
    }
    if (!looksLikeQuestion(text)) {
      dropped.push({ n: qn, text: text.slice(0, 60), why: "not-a-question" });
      continue;
    }
    const complete = raw.complete as boolean;
    const prev = byN.get(qn);
    if (
      !prev ||
      (complete && !prev.complete) ||
      (complete === prev.complete && text.length > prev.text.length)
    )
      byN.set(qn, { n: qn, text, complete });
  }
  return { questions: [...byN.values()].sort((a, b) => a.n - b.n), dropped };
}

function lev(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m || !n) return m + n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = cur;
  }
  return prev[n] ?? 0;
}
const squash = (t: string) =>
  String(t)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** A spelling fix keeps the letters: ≤ 20 % character edits on the letters-and-digits form, and the
 *  word count moves by at most 3 (joined or split compound words). Anything more is a rewrite. */
export function polishAllowed(
  before: string,
  after: unknown,
): { ok: boolean; changed?: boolean; why?: string; ratio?: number } {
  if (typeof after !== "string" || !after.trim()) return { ok: false, why: "empty" };
  if (after === before) return { ok: true, changed: false };
  const a = squash(before);
  const ratio = lev(a, squash(after)) / Math.max(1, a.length);
  const words = Math.abs(before.trim().split(/\s+/).length - after.trim().split(/\s+/).length);
  if (ratio > 0.2) return { ok: false, why: `edit ratio ${ratio.toFixed(2)}` };
  if (words > 3) return { ok: false, why: `word count moved by ${words}` };
  return { ok: true, changed: true, ratio: Math.round(ratio * 1000) / 1000 };
}

const words = (t: string) =>
  String(t)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);

/** Same question: ≥ 60 % of the shorter one's content words in the other (and at least 3). */
export function sameQuestion(a: string, b: string): boolean {
  const A = new Set(words(a));
  const B = words(b);
  if (!A.size || !B.length) return false;
  const hit = B.filter((w) => A.has(w)).length;
  const small = Math.min(A.size, B.length);
  return hit >= Math.min(3, small) && hit >= 0.6 * small;
}
