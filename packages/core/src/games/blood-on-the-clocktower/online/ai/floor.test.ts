import { describe, expect, it } from "vitest";
import { names, rankSpeakers, readingMs, type SpeakerFacts, speakerScore } from "./floor.ts";

const base: SpeakerFacts = {
  seat: 1,
  alive: true,
  linesToday: 1,
  namedByPerson: false,
  namedByBot: false,
  holdsInfo: false,
  defence: null,
  spokeLast: false,
  passed: false,
  cap: 6,
};
const facts = (seat: number, f: Partial<SpeakerFacts>): SpeakerFacts => ({ ...base, seat, ...f });
const noJitter = () => 0;

describe("the floor's judge", () => {
  it("a bot a person just named speaks first, then one a bot named", () => {
    const order = rankSpeakers(
      [facts(1, {}), facts(2, { namedByBot: true }), facts(3, { namedByPerson: true })],
      noJitter,
    );
    expect(order).toEqual([3, 2, 1]);
  });

  it("in a defence the nominee speaks first, then the nominator", () => {
    const order = rankSpeakers(
      [facts(1, {}), facts(2, { defence: "nominator" }), facts(3, { defence: "nominee" })],
      noJitter,
    );
    expect(order).toEqual([3, 2, 1]);
  });

  it("nobody speaks twice running, nor after passing on the same square, nor past the day's cap", () => {
    expect(speakerScore(facts(1, { spokeLast: true, namedByPerson: true }), 0)).toBeNull();
    expect(speakerScore(facts(1, { passed: true }), 0)).toBeNull();
    expect(speakerScore(facts(1, { linesToday: 6 }), 0)).toBeNull();
    expect(rankSpeakers([facts(1, { spokeLast: true }), facts(2, {})], noJitter)).toEqual([2]);
  });

  it("the quiet and the informed are drawn out; the dead and the chatty wait", () => {
    const order = rankSpeakers(
      [
        facts(1, { linesToday: 3 }),
        facts(2, { linesToday: 0, holdsInfo: true }),
        facts(3, { linesToday: 0 }),
        facts(4, { linesToday: 0, alive: false }),
      ],
      noJitter,
    );
    expect(order).toEqual([2, 3, 1, 4]);
  });

  it("a dead player with fresh information still gets heard before the chatty", () => {
    const order = rankSpeakers(
      [
        facts(1, { linesToday: 3 }),
        facts(2, { linesToday: 1, alive: false, holdsInfo: true }),
        facts(3, { linesToday: 1, alive: false }),
      ],
      noJitter,
    );
    expect(order).toEqual([2, 1, 3]);
  });

  it("names a player only as a whole word, in any case", () => {
    expect(names("I think ada is lying", "Ada")).toBe(true);
    expect(names("Adam said so", "Ada")).toBe(false);
  });

  it("gives a reader time in proportion to the line, within limits", () => {
    expect(readingMs("ok")).toBe(2_590);
    expect(readingMs("x".repeat(1000))).toBe(10_000);
  });
});
