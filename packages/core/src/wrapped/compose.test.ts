import { describe, expect, it } from "vitest";
import type { MatchOutcome } from "../protocol/http/history.ts";
import { WrappedStorySchema } from "../protocol/http/wrapped.ts";
import { AWARDS, assignAwards, awardBlurb, MAX_AWARDS_PER_MEMBER } from "./awards.ts";
import { awardPageSizes, composeWrapped, withVerdict } from "./compose.ts";
import type { WrappedInputs, WrappedMatchInput, WrappedNightInput } from "./inputs.ts";
import { computeMetrics } from "./metrics.ts";

const TZ = "Europe/Berlin";
const ms = (iso: string) => Date.parse(iso);

function ffa(scores: Record<string, number>): MatchOutcome {
  return {
    kind: "free-for-all",
    players: Object.entries(scores).map(([userId, score]) => ({
      userId,
      displayName: userId,
      score,
    })),
  };
}

function night(dateKey: string, extra: Partial<WrappedNightInput> = {}): WrappedNightInput {
  return {
    dateKey,
    hostUserId: "ann",
    hostName: "Ann",
    address: "Main St 1, Town",
    hostAtHome: true,
    placeName: null,
    private: false,
    expectedUserIds: ["ann", "bob", "cat"],
    openedAtMs: ms(`${dateKey}T08:00:00Z`) - 3 * 86_400_000,
    ...extra,
  };
}

let nextId = 1;
function match(
  dateKey: string | null,
  slug: string,
  scores: Record<string, number>,
): WrappedMatchInput {
  return {
    id: nextId++,
    dateKey,
    playedAt: `${dateKey ?? "2026-03-01"}T19:00Z`,
    slug,
    title: slug.toUpperCase(),
    outcome: ffa(scores),
  };
}

function fixture(): WrappedInputs {
  nextId = 1;
  const nights = [
    night("2026-02-06"),
    night("2026-02-13"),
    night("2026-02-20", { hostUserId: "bob", hostName: "Bob" }),
    night("2026-02-27"),
    night("2026-03-06", {
      private: true,
      expectedUserIds: ["ann", "bob"],
      hostUserId: "ann",
    }),
  ];
  const matches: WrappedMatchInput[] = [
    // Last year: Ann already knew azul.
    match("2025-12-12", "azul", { ann: 40, bob: 30 }),
    match("2026-02-06", "azul", { ann: 50, bob: 49, cat: 20 }),
    match("2026-02-13", "azul", { ann: 60, bob: 30, cat: 10 }),
    match("2026-02-13", "brass-birmingham", { ann: 150, bob: 160 }),
    match("2026-02-20", "azul", { ann: 70, bob: 20, cat: 25 }),
    match("2026-02-27", "brass-birmingham", { ann: 120, cat: 110 }),
    match("2026-03-06", "azul", { ann: 33, bob: 35 }),
    match(null, "azul", { ann: 40, cat: 41 }),
  ];
  const vote = (dateKey: string, userId: string, slug: string, hours: number) => ({
    dateKey,
    userId,
    slug,
    reaction: "hype" as const,
    atMs: (nights.find((n) => n.dateKey === dateKey)?.openedAtMs ?? 0) + hours * 3_600_000,
  });
  return {
    period: {
      year: 2026,
      start: "2026-01-01",
      end: "2026-12-31",
      asOf: "2026-12-31",
      timeZone: TZ,
    },
    members: [
      {
        id: "ann",
        name: "Ann",
        image: null,
        createdAtMs: ms("2025-06-01T00:00:00Z"),
        accentHex: null,
      },
      {
        id: "bob",
        name: "Bob",
        image: null,
        createdAtMs: ms("2025-06-01T00:00:00Z"),
        accentHex: "#aa5500",
      },
      {
        id: "cat",
        name: "Cat",
        image: null,
        createdAtMs: ms("2026-02-01T00:00:00Z"),
        accentHex: null,
      },
      {
        id: "dan",
        name: "Dan",
        image: null,
        createdAtMs: ms("2026-11-01T00:00:00Z"),
        accentHex: null,
      },
    ],
    nights,
    rsvps: [
      {
        dateKey: "2026-02-06",
        userId: "ann",
        status: "yes",
        atMs: ms("2026-02-03T10:00:00Z"),
        auto: false,
      },
      {
        dateKey: "2026-02-06",
        userId: "bob",
        status: "yes",
        atMs: ms("2026-02-03T09:00:00Z"),
        auto: false,
      },
      {
        dateKey: "2026-02-13",
        userId: "ann",
        status: "yes",
        atMs: ms("2026-02-10T09:00:00Z"),
        auto: false,
      },
      {
        dateKey: "2026-02-20",
        userId: "ann",
        status: "yes",
        atMs: ms("2026-02-17T09:00:00Z"),
        auto: false,
      },
    ],
    votes: [
      vote("2026-02-06", "ann", "azul", 0.1),
      vote("2026-02-06", "bob", "brass-birmingham", 5),
      vote("2026-02-13", "ann", "azul", 0.2),
      vote("2026-02-13", "bob", "azul", 9),
      vote("2026-02-13", "cat", "brass-birmingham", 9),
      vote("2026-02-20", "ann", "azul", 0.3),
      vote("2026-02-20", "cat", "brass-birmingham", 2),
      vote("2026-02-27", "cat", "ark-nova", 1),
      vote("2026-02-20", "cat", "ark-nova", 1),
    ],
    availability: [],
    activity: [],
    matches,
    online: [],
    trainerDays: [],
    duet: [],
    companion: [],
    collections: [
      {
        userId: "ann",
        owned: ["azul", "ark-nova"],
        acquired: [{ slug: "azul", on: "2026-01-05" }],
        announcements: 0,
      },
    ],
    purchasePolls: [],
    chessImports: [],
    exitVotes: [],
    games: {
      azul: { title: "Azul", minutes: 45, weight: 1.8, genre: "Family", hiddenRoles: false },
      "brass-birmingham": {
        title: "Brass: Birmingham",
        minutes: 120,
        weight: 3.9,
        genre: "Strategy",
        hiddenRoles: false,
      },
      "ark-nova": {
        title: "Ark Nova",
        minutes: 150,
        weight: 3.7,
        genre: "Strategy",
        hiddenRoles: false,
      },
    },
    strategies: {},
    people: {
      ann: { name: "Ann", image: null },
      bob: { name: "Bob", image: null },
      cat: { name: "Cat", image: null },
      dan: { name: "Dan", image: null },
    },
  };
}

describe("computeMetrics", () => {
  const { members, group } = computeMetrics(fixture());

  it("counts nights by the attendance rule and keeps private nights to their guests", () => {
    expect(members.ann.nightsHeld).toBe(5);
    expect(members.ann.nightsAttended).toBe(5);
    // Cat was not invited to the private night: it is not part of her year.
    expect(members.cat.nightsHeld).toBe(4);
    expect(members.cat.nightsAttended).toBe(4);
    expect(members.ann.nightStreak).toBe(5);
    expect(group.nights).toBe(5);
  });

  it("finds hosts, places and the table twin", () => {
    expect(members.ann.nightsHosted).toBe(4);
    expect(members.cat.hosts.map((h) => h.key)).toEqual(["ann", "bob"]);
    expect(members.ann.places).toEqual([
      { key: "host:ann", label: "Ann's place", count: 4 },
      { key: "host:bob", label: "Bob's place", count: 1 },
    ]);
    expect(members.ann.tableTwin?.userId).toBe("bob");
  });

  it("times votes from the night's opening and spots the kingmaker", () => {
    expect(members.ann.voteDelayMedianMin).toBeCloseTo(12, 5);
    expect(members.ann.voteHits).toBe(3);
    expect(members.ann.voteHitChances).toBe(3);
    // 02-13: azul 2 votes v brass 1 — a one-vote lead, and azul was played.
    expect(members.ann.kingmaker).toBeGreaterThanOrEqual(1);
    // Cat voted ark-nova on two nights and never played it.
    expect(members.cat.gotAway).toEqual({ key: "ark-nova", count: 2 });
  });

  it("tells first-ever plays from repeats", () => {
    expect(members.ann.newToMe).toEqual(["brass-birmingham"]);
    expect(members.cat.newToMe.sort()).toEqual(["azul", "brass-birmingham"]);
    expect(members.ann.awayPlays).toBe(1);
  });

  it("derives wins, margins and head-to-head", () => {
    expect(members.ann.wins).toBe(4);
    expect(members.ann.closestWin).toEqual({ slug: "azul", margin: 1 });
    expect(members.bob.nemesis?.userId).toBe("ann");
    expect(members.ann.winStreak).toBe(2);
  });

  it("measures the shelf", () => {
    expect(members.ann.shelfPlays).toBe(5);
    expect(members.ann.dustCollectors).toEqual(["ark-nova"]);
  });

  it("keeps the best hidden-role record, from five plays on", () => {
    const inputs = fixture();
    const games = (n: number): WrappedMatchInput[] =>
      Array.from({ length: n }, (_, i) =>
        match("2026-02-27", "werewolf", i < 4 ? { cat: 1, bob: 0 } : { cat: 0, bob: 1 }),
      );
    const run = (n: number) =>
      computeMetrics({
        ...inputs,
        matches: [...inputs.matches, ...games(n)],
        games: {
          ...inputs.games,
          werewolf: {
            title: "Werewolf",
            minutes: 10,
            weight: 1.2,
            genre: "Party",
            hiddenRoles: true,
          },
        },
      }).members;
    expect(run(4).cat.hiddenRoleBest).toBeNull();
    const m = run(6);
    expect(m.cat.hiddenRoleBest).toEqual({
      slug: "werewolf",
      title: "Werewolf",
      wins: 4,
      plays: 6,
    });
    const psychologist = AWARDS.find((a) => a.id === "psychologist");
    expect(psychologist?.value(m.cat)).toBeCloseTo(4 / 6, 5);
    expect(psychologist?.label(m.cat)).toBe("4 wins in 6 at Werewolf");
    // Bob's 2 of 6 is a record, but under the award's 50 % bar.
    expect(psychologist?.value(m.bob) ?? 0).toBeLessThan(psychologist?.min ?? 0);
  });

  it("counts only the owner's own plays of their games, and no deck games", () => {
    const inputs = fixture();
    const withBob: WrappedInputs = {
      ...inputs,
      matches: [...inputs.matches, match("2026-02-27", "durak", { bob: 1, cat: 0 })],
      collections: [
        ...inputs.collections,
        // A French deck makes Durak playable, not a game Bob brought.
        {
          userId: "bob",
          owned: ["azul", "deck-french-suited", "durak"],
          acquired: [],
          announcements: 0,
        },
      ],
    };
    const bob = computeMetrics(withBob).members.bob;
    // Six azul matches this year; Bob sat at four of them (not 02-27, not away).
    expect(bob.shelfPlays).toBe(4);
    expect(bob.shelfTop).toEqual({ key: "azul", count: 4 });
  });
});

describe("assignAwards", () => {
  it("never gives anyone more than the cap and needs a real contest", () => {
    const { members } = computeMetrics(fixture());
    const winners = assignAwards(Object.values(members));
    const counts = new Map<string, number>();
    for (const w of winners) counts.set(w.userId, (counts.get(w.userId) ?? 0) + 1);
    for (const n of counts.values()) expect(n).toBeLessThanOrEqual(MAX_AWARDS_PER_MEMBER);
    expect(new Set(winners.map((w) => w.awardId)).size).toBe(winners.length);
  });

  it("says 'most' only for a winner alone at the top", () => {
    const { members } = computeMetrics(fixture());
    const list = Object.values(members);
    for (const w of assignAwards(list)) {
      const def = AWARDS.find((a) => a.id === w.awardId);
      if (!def) throw new Error(w.awardId);
      const better = (x: number, y: number) => (def.higherIsBetter === false ? x < y : x > y);
      const mine = def.value(members[w.userId]);
      const rivals = list.filter((m) => m.userId !== w.userId).map((m) => def.value(m));
      const alone = rivals.every((v) => v === null || (mine !== null && better(mine, v)));
      expect(w.top).toBe(alone);
    }
  });

  it("keeps the runner line free of superlatives", () => {
    for (const a of AWARDS) {
      expect(a.runnerBlurb).not.toMatch(/\b(most|best|first|longest|than anyone|fastest)\b/i);
    }
    expect(awardBlurb("host", true)).toBe(AWARDS.find((a) => a.id === "host")?.blurb);
    expect(awardBlurb("host", false)).toBe("Kept their home open to the table.");
    expect(awardBlurb("host", undefined)).toBe("Kept their home open to the table.");
  });
});

describe("composeWrapped", () => {
  const result = composeWrapped(fixture());

  it("names a member by first name when only a guest shares it", () => {
    const base = fixture();
    const named = (people: WrappedInputs["people"]) =>
      JSON.stringify(composeWrapped({ ...base, people }).members.bob.story);
    const guest = { ...base.people, ann: { name: "Ann Smith", image: null } };
    // A guest Ann (in people, not a member) leaves member Ann her plain name.
    const withGuest = named({ ...guest, g1: { name: "Ann Other", image: null } });
    expect(withGuest).toContain('"Ann');
    expect(withGuest).not.toContain("Ann S.");
  });

  it("produces a valid story for every member, even one with no data", () => {
    for (const id of ["ann", "bob", "cat", "dan"]) {
      const story = result.members[id].story;
      expect(() => WrappedStorySchema.parse(story)).not.toThrow();
      expect(story.slides[0].chapter).toBe("intro");
      expect(story.slides.at(-1)?.kind).toBe("summary");
      expect(new Set(story.slides.map((s) => s.id)).size).toBe(story.slides.length);
    }
  });

  it("tells the personal chapters in order with no chapter cards", () => {
    const slides = result.members.ann.story.slides;
    expect(slides.filter((s) => s.kind === "chapter" && s.chapter !== "group")).toEqual([]);
    const order = slides.map((s) => s.chapter);
    const firstSeen = [...new Set(order)];
    expect(order).toEqual([...order].sort((a, b) => firstSeen.indexOf(a) - firstSeen.indexOf(b)));
  });

  it("keeps a member's acquisitions out of everyone else's story", () => {
    expect(result.metrics.members.ann.acquired.length).toBeGreaterThan(0);
    for (const id of ["bob", "cat", "dan"]) {
      expect(JSON.stringify(result.members[id].story)).not.toContain("shelf-new");
    }
  });

  it("shows everyone the same group chapter", () => {
    const groupOf = (id: string) =>
      JSON.stringify(result.members[id].story.slides.filter((s) => s.chapter === "group"));
    expect(groupOf("bob")).toBe(groupOf("ann"));
    expect(groupOf("dan")).toBe(groupOf("ann"));
  });

  it("names everyone a slide mentions", () => {
    for (const { story } of Object.values(result.members)) {
      for (const s of story.slides) {
        if ("userId" in s) expect(story.players[s.userId]).toBeDefined();
        if (s.kind === "awards-board")
          for (const w of s.winners) expect(story.players[w.userId]).toBeDefined();
      }
    }
  });

  it("is deterministic", () => {
    expect(JSON.stringify(composeWrapped(fixture()).members)).toBe(JSON.stringify(result.members));
  });

  it("swaps in a verdict", () => {
    const story = withVerdict(result.members.ann.story, "A legend of the table.");
    expect(story.slides.find((s) => s.kind === "verdict")).toMatchObject({
      text: "A legend of the table.",
    });
  });

  it("drops the verdict slide when no line was written", () => {
    const story = withVerdict(result.members.ann.story, null);
    expect(story.slides.some((s) => s.kind === "verdict")).toBe(false);
    expect(story.slides.at(-1)?.kind).toBe("summary");
  });
});

describe("awardPageSizes", () => {
  it("shares winners out evenly, longer pages first", () => {
    expect(awardPageSizes(19, 3)).toEqual([7, 6, 6]);
    expect(awardPageSizes(18, 3)).toEqual([6, 6, 6]);
    expect(awardPageSizes(13, 2)).toEqual([7, 6]);
    expect(awardPageSizes(7, 1)).toEqual([7]);
  });
});
