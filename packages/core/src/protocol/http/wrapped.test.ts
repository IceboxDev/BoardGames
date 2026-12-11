import { describe, expect, it } from "vitest";
import {
  WrappedBuildBodySchema,
  WrappedProgressBodySchema,
  WrappedSlideSchema,
  WrappedStorySchema,
} from "./wrapped.ts";

const story = {
  year: 2026,
  userId: "u1",
  accentHex: null,
  slides: [
    {
      kind: "stat",
      id: "nights-attended",
      chapter: "nights",
      eyebrow: "Game nights",
      headline: "You came to 12 of 20 nights.",
      value: 60,
      unit: "%",
      rank: { place: 2, of: 14 },
    },
    {
      kind: "summary",
      id: "outro-summary",
      chapter: "outro",
      eyebrow: "Board Games Wrapped 2026",
      headline: "Ann",
      tiles: [{ label: "Nights", value: "12" }],
      topGames: ["azul"],
      archetypeName: "The Host",
    },
  ],
  players: { u1: { name: "Ann", image: null } },
  games: { azul: { title: "Azul" } },
};

describe("wrapped protocol", () => {
  it("parses a story and defaults a stat's decimals", () => {
    const parsed = WrappedStorySchema.parse(story);
    expect(parsed.slides[0]).toMatchObject({ kind: "stat", decimals: 0 });
  });

  it("parses a summary with and without its box back", () => {
    const summary = story.slides[1];
    expect(WrappedSlideSchema.parse(summary)).not.toHaveProperty("box");
    const box = { players: [2, 11], hours: 132, weight: 2.4, since: "2026-05-02" };
    expect(WrappedSlideSchema.parse({ ...summary, box })).toMatchObject({ box });
    const bad = WrappedSlideSchema.safeParse({ ...summary, box: { ...box, weight: 7 } });
    expect(bad.error?.issues[0].path).toEqual(["box", "weight"]);
  });

  it("knows a place row's kind", () => {
    const ranking = {
      kind: "ranking",
      id: "nights-places",
      chapter: "nights",
      eyebrow: "",
      headline: "",
      items: [{ label: "Moenania", value: 9, valueLabel: "9 nights", place: "venue" }],
    };
    expect(WrappedSlideSchema.parse(ranking)).toMatchObject({ items: [{ place: "venue" }] });
    const bad = WrappedSlideSchema.safeParse({
      ...ranking,
      items: [{ ...ranking.items[0], place: "pub" }],
    });
    expect(bad.error?.issues[0].path).toEqual(["items", 0, "place"]);
  });

  it("rejects an unknown slide kind", () => {
    const r = WrappedSlideSchema.safeParse({ ...story.slides[0], kind: "confetti" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["kind"]);
  });

  it("rejects a chart with a single bar", () => {
    const r = WrappedSlideSchema.safeParse({
      kind: "chart",
      id: "x",
      chapter: "nights",
      eyebrow: "",
      headline: "",
      chart: "columns",
      items: [{ label: "Mon", value: 1, valueLabel: "1" }],
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["items"]);
  });

  it("rejects a bad accent and a bad build body", () => {
    expect(WrappedStorySchema.safeParse({ ...story, accentHex: "red" }).success).toBe(false);
    const r = WrappedBuildBodySchema.safeParse({ year: 2026, end: "31.12.2026" });
    expect(r.error?.issues[0].path).toEqual(["end"]);
    expect(WrappedBuildBodySchema.parse({ year: 2026, end: "2026-12-14" }).verdicts).toBe(true);
  });

  it("bounds progress", () => {
    expect(WrappedProgressBodySchema.safeParse({ slide: -1 }).success).toBe(false);
    expect(WrappedProgressBodySchema.parse({ slide: 3, finished: true })).toEqual({
      slide: 3,
      finished: true,
    });
  });
});
