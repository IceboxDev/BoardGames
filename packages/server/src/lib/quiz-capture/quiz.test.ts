import { describe, expect, it } from "vitest";
import { GeminiClient } from "./gemini.ts";
import { gridOf } from "./pictures.ts";
import {
  cleanCategory,
  detectQuestions,
  placeLiveQuestions,
  questionSchema,
  quoteNamesNumber,
} from "./quiz.ts";

describe("round category", () => {
  it("one spelling per category", () => {
    expect(cleanCategory("geography")).toBe("Geography");
    expect(cleanCategory('  "Film & TV".  ')).toBe("Film & TV");
    for (const x of [
      "Art and literature",
      "Art & Literature",
      "Art and Literature",
      "art and literature",
    ])
      expect(cleanCategory(x)).toBe("Art & Literature");
    expect(cleanCategory("history of the world")).toBe("History of the World");
  });
  it("is null when nothing was announced", () => {
    for (const x of ["", "  ", "none", "Unknown", "n/a", "-", null, 3])
      expect(cleanCategory(x)).toBeNull();
    expect(cleanCategory("x".repeat(61))).toBeNull();
  });
  it("is asked for on every detection", () => {
    expect(questionSchema(6).required).toContain("category");
  });
});

function fakeClient(answer: unknown) {
  return new GeminiClient({
    fetch: (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(answer) }] }, finishReason: "STOP" },
          ],
        }),
        {
          status: 200,
        },
      )) as unknown as typeof fetch,
    sleep: async () => {},
    now: () => 0,
    apiBase: "http://fake",
    key: () => "k",
    concurrency: 2,
    log: () => {},
  });
}

describe("live detection", () => {
  it("drops a question already on screen in another slot (2026-12-07: round 2's question 1 kept coming back as 6)", async () => {
    const bronte = "For which classic novel published in 1847 is Charlotte Brontë best known?";
    const out = await detectQuestions(
      { mode: "quiz", n: 6, a: "[3s] …", b: "", known: [{ n: 1, text: bronte }] },
      {
        client: fakeClient({
          questions: [
            { n: 6, text: bronte, complete: true },
            {
              n: 2,
              text: "Project Hail Mary was written by which American author?",
              complete: true,
            },
          ],
          category: "art and literature",
        }),
      },
    );
    expect(out.questions.map((q) => q.n)).toEqual([2]);
    expect(out.dropped.map((d) => d.why)).toEqual(["duplicate"]);
    expect(out.category).toBe("Art & Literature");
  });
  it("keeps a question re-sent in its own slot", async () => {
    const q = "Which country holds the world record for the men's 4x100 metre relay?";
    const out = await detectQuestions(
      { mode: "quiz", n: 6, a: "", b: "", known: [{ n: 6, text: q }] },
      { client: fakeClient({ questions: [{ n: 6, text: q, complete: true }], category: "" }) },
    );
    expect(out.questions.map((x) => x.n)).toEqual([6]);
    expect(out.category).toBeNull();
  });
});

describe("live question numbers (2026-12-07: round 2's first question was numbered 6)", () => {
  const bronte = "For which classic novel published in 1847 is Charlotte Brontë best known?";
  const q = (n: number, text: string, numberSaid = "") => ({ n, text, complete: true, numberSaid });
  it("a quote names its number", () => {
    expect(quoteNamesNumber("Question five", 5)).toBe(true);
    expect(quoteNamesNumber("number 6", 6)).toBe(true);
    expect(quoteNamesNumber("here's the first one", 1)).toBe(true);
    expect(quoteNamesNumber("Question five", 6)).toBe(false);
    expect(quoteNamesNumber("sixty", 6)).toBe(false);
  });
  it("a number nobody was heard saying becomes a position", () => {
    const out = placeLiveQuestions(
      [q(6, bronte)],
      `[3s] Round two, art and literature.\n[9s] ${bronte}`,
      [],
      6,
    );
    expect(out.questions.map((x) => x.n)).toEqual([1]);
    expect(out.renumbered).toEqual([{ from: 6, to: 1 }]);
  });
  it("a quote that is not in the transcript does not count", () => {
    const out = placeLiveQuestions([q(6, bronte, "Question six")], `[9s] ${bronte}`, [], 6);
    expect(out.questions.map((x) => x.n)).toEqual([1]);
  });
  it("a number the host said stands, even with earlier slots empty (a late start)", () => {
    const hj =
      "What is the name of the technique that has become the standard style in the high jump?";
    const out = placeLiveQuestions([q(5, hj, "Question five")], `[2s] Question five. ${hj}`, [], 6);
    expect(out.questions.map((x) => x.n)).toEqual([5]);
    expect(out.renumbered).toEqual([]);
  });
  it("a gap from a missed question stays a gap (2026-12-07 round 5: 4 went into slot 2)", () => {
    const iso =
      "What is the term for atoms of the same element with a different number of neutrons?";
    const four = "Which planet in our solar system has the most moons?";
    const known = [
      { n: 1, text: bronte },
      { n: 3, text: iso },
    ];
    const out = placeLiveQuestions([q(4, four)], "", known, 6);
    expect(out.questions.map((x) => x.n)).toEqual([4]);
    expect(out.renumbered).toEqual([]);
  });
  it("unheard numbers fill the lowest free slots in order; on-screen questions keep theirs", () => {
    const known = [{ n: 1, text: bronte }];
    const a = "The Martian and Project Hail Mary were novels from which American author?";
    const b = "Who wrote the poem Because I could not stop for Death?";
    const out = placeLiveQuestions([q(1, bronte), q(4, b), q(3, a)], "", known, 6);
    expect(out.questions.map((x) => `${x.n}:${x.text.slice(0, 10)}`)).toEqual([
      "1:For which ",
      "2:The Martia",
      "3:Who wrote ",
    ]);
  });
});

describe("picture sheet grid", () => {
  it("rows from box centres, columns left to right, even when boxes are a little crooked", () => {
    const box = (r: number, c: number, dy = 0): [number, number, number, number] => [
      r * 300 + dy,
      c * 250,
      r * 300 + 200 + dy,
      c * 250 + 200,
    ];
    const boxes = [box(1, 2), box(0, 0, 15), box(0, 1), box(1, 0, -12), box(0, 2), box(1, 1)];
    expect(gridOf(boxes)).toEqual([
      { row: 1, col: 2 },
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 0, col: 2 },
      { row: 1, col: 1 },
    ]);
  });
});
