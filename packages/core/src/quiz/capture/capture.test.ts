import { describe, expect, it } from "vitest";
import { checkQuestions, looksLikeQuestion, polishAllowed, sameQuestion } from "./questions.ts";
import {
  align,
  lyricOverlap,
  normTitle,
  sameSong,
  scoreAnswers,
  slotsFromTakes,
  Tally,
} from "./songs.ts";

describe("song identity", () => {
  it("normalises titles", () => {
    expect(normTitle("Don't Stop Believin' (2022 Remaster)")).toBe("dont stop believin");
    expect(normTitle("Running Up That Hill (A Deal with God)")).toBe("running up that hill");
    expect(normTitle("Get Lucky - Radio Edit")).toBe("get lucky");
    expect(normTitle("The Scientist")).toBe("scientist");
  });
  it("needs the title AND a shared artist word", () => {
    expect(
      sameSong(
        { title: "Forever Young", artist: "Alphaville" },
        { title: "Forever Young", artist: "Rod Stewart" },
      ),
    ).toBe(false);
    expect(
      sameSong(
        { title: "Purple Rain", artist: "Prince" },
        { title: "Purple Rain", artist: "Prince and the Revolution" },
      ),
    ).toBe(true);
    expect(
      sameSong(
        { title: "Die With a Smile", artist: "Lady Gaga & Bruno Mars" },
        { title: "Die With A Smile", artist: "Lady Gaga, Bruno Mars" },
      ),
    ).toBe(true);
    expect(
      sameSong({ title: "Dreams", artist: "" }, { title: "Dreams", artist: "Fleetwood Mac" }),
    ).toBe(true);
  });
});

describe("Tally", () => {
  it("merges spellings, keeps votes, reports agreement", () => {
    const t = new Tally();
    t.add({ title: "Purple Rain", artist: "Prince", searched: true }, 2, "slot");
    t.add({ title: "Purple Rain (Live)", artist: "Prince and the Revolution" }, 1, "take:1");
    t.add({ title: "Hallelujah", artist: "Leonard Cohen" }, 1, "take:2");
    t.add({ title: "?", artist: "x" }, 5, "junk");
    const lead = t.leader();
    expect(lead?.answer.title).toBe("Purple Rain");
    expect(lead?.weight).toBe(3);
    expect(lead?.share).toBeCloseTo(0.75);
    expect(lead?.independent).toBe(2);
  });
});

const ids = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
const mk = (list: (string | null)[]) =>
  list.map((id, k) => ({
    start: k * 30,
    end: k * 30 + 20,
    id: id ? { title: id, artist: "X" } : null,
    heardText: "",
  }));

describe("pass alignment", () => {
  it("two clean passes → 12 two-take slots", () => {
    const { slots, split, notes } = slotsFromTakes(mk([...ids, ...ids]), 12);
    expect(slots).toHaveLength(12);
    expect(split).toBe(12);
    expect(slots.every((c) => c.length === 2)).toBe(true);
    expect(notes).toEqual([]);
  });
  it("a take missing from pass 2 leaves one single-take slot", () => {
    const { slots } = slotsFromTakes(mk([...ids, ...ids.filter((s) => s !== "E")]), 12);
    expect(slots[4]).toHaveLength(1);
    expect(slots[5]).toHaveLength(2);
  });
  it("a misidentified take still pairs when the heard lyrics overlap", () => {
    const takes = mk([...ids, ...ids]);
    const lyric =
      "thunder only happens when it's raining players only love you when they're playing";
    (takes[6] as { heardText: string }).heardText = lyric;
    (takes[18] as { heardText: string }).heardText = lyric.replace("only love", "love");
    (takes[18] as { id: unknown }).id = { title: "Hallelujah", artist: "Leonard Cohen" };
    expect(slotsFromTakes(takes, 12).slots[6]).toHaveLength(2);
    expect(
      lyricOverlap(lyric, "hello darkness my old friend I've come to talk with you again"),
    ).toBeLessThan(0.2);
  });
  it("an extra chatter clip is dropped and reported", () => {
    const { slots, notes } = slotsFromTakes(mk([...ids, null, ...ids]), 12);
    expect(slots).toHaveLength(12);
    expect(notes.join(" ")).toMatch(/dropped 1/);
  });
  it("prefers a mismatch pair over two gaps", () => {
    expect(align([1, 2, 3], [1, 9, 3], (x, y) => x === y).cols).toHaveLength(3);
  });
});

describe("strict scoring", () => {
  it("needs title and artist", () => {
    const s = scoreAnswers(
      [
        { n: 1, title: "Forever Young", artist: "Rod Stewart" },
        { n: 2, title: "Purple Rain", artist: "Prince and the Revolution" },
      ],
      { "1": "Forever Young — Alphaville", "2": "Purple Rain — Prince" },
    );
    expect(s.score).toBe(1);
    expect(s.titleOnly).toBe(2);
  });
});

describe("question checks", () => {
  it("keeps the contract: range, shape, no German, one per number", () => {
    const { questions, dropped } = checkQuestions(
      {
        questions: [
          { n: 1, text: "Who is the current mayor of Munich?", complete: true },
          { n: 1, text: "Who is the mayor", complete: false },
          { n: 7, text: "Out of range question here?", complete: true },
          { n: 2, text: "Wer ist das denn eigentlich?", complete: true },
          { n: 3, text: "short", complete: true },
        ],
      },
      6,
    );
    expect(questions.map((q) => q.n)).toEqual([1]);
    expect(dropped.map((d) => d.why).sort()).toEqual(["german", "shape", "shape"]);
    expect(() => checkQuestions({}, 6)).toThrow();
  });
  it("polish may fix spelling but not rewrite", () => {
    expect(
      polishAllowed(
        "Snozz cumbers and frob scuttle are the food and drink of which giant?",
        "Snozzcumbers and frobscottle are the food and drink of which giant?",
      ).ok,
    ).toBe(true);
    expect(
      polishAllowed("What is the chemical symbol CO?", "What is the chemical symbol Co?").ok,
    ).toBe(true);
    expect(
      polishAllowed(
        "Who played Max Mayfield in Stranger Things?",
        "Which actress portrayed the character Max in the Netflix show?",
      ).ok,
    ).toBe(false);
    expect(polishAllowed("Who is the current mayor of Munich?", "").ok).toBe(false);
  });
  it("matches the same question worded differently", () => {
    expect(
      sameQuestion("Who is the current mayor of Munich?", "Who's the current mayor of Munich"),
    ).toBe(true);
    expect(
      sameQuestion(
        "Who is the current mayor of Munich?",
        "In which month is the Munich Security Conference held?",
      ),
    ).toBe(false);
  });
  it("drops what is not a question (2026-11-30: 'Green vomit sun' closed a round)", () => {
    expect(looksLikeQuestion("Green vomit sun")).toBe(false);
    expect(looksLikeQuestion("Name either one of the breakaway regions of Georgia.")).toBe(true);
    expect(looksLikeQuestion("Monrovia is the capital of which African country")).toBe(true);
    expect(looksLikeQuestion("The high jump record is 2.39 metres")).toBe(false);
    expect(
      looksLikeQuestion(
        `Rearrange the letters of the words "gonna tickle" to get the name of a famous person.`,
      ),
    ).toBe(true);
    expect(
      looksLikeQuestion(
        "In terms of area, what is the second largest island in the Mediterranean Sea?",
      ),
    ).toBe(true);
    const { questions, dropped } = checkQuestions(
      { questions: [{ n: 6, text: "Green vomit sun", complete: true }] },
      6,
    );
    expect(questions).toEqual([]);
    expect(dropped[0]?.why).toBe("not-a-question");
  });
});
