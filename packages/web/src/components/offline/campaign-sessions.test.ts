import type { MatchRecord } from "@boardgames/core/history/types";
import { type CalendarLocks, LockedDateSchema } from "@boardgames/core/protocol";
import { describe, expect, it } from "vitest";
import {
  campaignSessions,
  campaignThread,
  matchChip,
  missionAttempts,
  missionOfMatch,
  missionsOf,
  nextMission,
  summaryLine,
} from "./campaign-sessions";

const BB = "bomb-busters";

function lock(over: Record<string, unknown> = {}) {
  return LockedDateSchema.parse({
    lockedBy: "admin",
    lockedAt: "2026-10-01 10:00:00",
    expectedUserIds: [],
    rsvps: { a: "yes", b: "yes", c: "no" },
    host: { userId: "a", name: "Ana Host" },
    eventTime: "18:15",
    address: null,
    picksLockedAt: "2026-10-01 10:00:00",
    attendance: { definite: 2, tentative: 0 },
    topGameSlug: BB,
    ...over,
  });
}

let nextId = 1;
function match(dateKey: string, scenario: string, outcome: "win" | "loss", sortOrder = 0) {
  return {
    id: nextId++,
    dateKey,
    playedAt: `${dateKey}T18:00:00.000Z`,
    gameSlug: BB,
    gameTitle: "Bomb Busters",
    outcome: {
      kind: "coop",
      participants: [{ userId: "a", displayName: "Ana" }],
      outcome,
      scenario,
    },
    notes: null,
    recordedBy: "admin",
    recordedAt: "2026-10-01 10:00:00",
    updatedAt: null,
    sortOrder,
  } as MatchRecord;
}

const locks: CalendarLocks = {
  "2026-10-02": lock(),
  "2026-10-09": lock({ topGameSlug: "azul" }),
  "2026-10-16": lock({ picksLockedAt: null }), // still voting: not a campaign night yet
  "2026-10-23": lock({ isPrivate: true, seatedUserIds: ["a", "b", "d"] }),
  "2026-10-30": lock({ fixedGameSlug: BB }),
  "2026-11-06": lock({ redacted: true }),
};

describe("campaignSessions", () => {
  it("numbers this campaign's sealed nights and splits past / tonight / upcoming", () => {
    const s = campaignSessions(BB, locks, "2026-10-23", []);
    expect(s.map((x) => [x.nightKey, x.n, x.when])).toEqual([
      ["2026-10-02", 1, "past"],
      ["2026-10-23", 2, "tonight"],
      ["2026-10-30", 3, "upcoming"],
    ]);
    expect(s[0]?.partyIds).toEqual(["a", "b"]);
    // A private night's party is its seated guests, not the RSVP list.
    expect(s[1]?.partyIds).toEqual(["a", "b", "d"]);
    expect(s[1]?.hostName).toBe("Ana Host");
  });

  it("always includes the current night and attaches its matches in play order", () => {
    const m1 = match("2026-10-02", "#1 Training, Day 1", "win", 2);
    const m2 = match("2026-10-02", "#2 Training, Day 2", "loss", 1);
    const s = campaignSessions(BB, { "2026-10-02": lock() }, "2026-10-02", [m1, m2]);
    expect(s).toHaveLength(1);
    // sortOrder is newest first: #1 (2) was played before #2 (1).
    expect(s[0]?.matches.map((m) => m.id)).toEqual([m1.id, m2.id]);
  });
});

describe("missions", () => {
  it("parses Bomb Busters' numbered missions, none for unnumbered games", () => {
    expect(missionsOf(BB)[0]).toEqual({ n: 1, label: "Training, Day 1" });
    expect(missionsOf("dungeons-and-dragons")).toEqual([]);
  });

  it("chips a match by mission and result", () => {
    const won = match("2026-10-02", "#3 Training, Day 3", "win");
    expect(missionOfMatch(won)).toBe(3);
    expect(matchChip(won)).toMatchObject({ label: "#3 ✓", tone: "won" });
    expect(matchChip(match("2026-10-02", "#3 Training, Day 3", "loss"))).toMatchObject({
      label: "#3 ✗",
      tone: "lost",
    });
  });

  it("counts cleared missions in the summary and names the next one", () => {
    const ms = [
      match("2026-10-02", "#1 Training, Day 1", "win"),
      match("2026-10-02", "#2 Training, Day 2", "loss"),
    ];
    const s = campaignSessions(BB, locks, "2026-10-23", ms);
    const total = missionsOf(BB).length;
    expect(summaryLine(BB, s, (k) => k)).toBe(
      `Session 2 · 1 of ${total} missions cleared in 2 attempts · since 2026-10-02`,
    );
    expect(nextMission(BB, s)?.n).toBe(2);
    expect(missionAttempts(s, 2)).toBe(1);
    expect(missionAttempts(s, 3)).toBe(0);
  });

  it("numbers Planet Nine's 50 logbook missions", () => {
    const p9 = missionsOf("the-crew-quest-for-planet-nine");
    expect(p9).toHaveLength(50);
    expect(p9.map((m) => m.n)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(p9[11]).toEqual({ n: 12, label: "Papers Everywhere" });
  });

  it("says the campaign starts tonight on its first session", () => {
    const s = campaignSessions(BB, { "2026-10-02": lock() }, "2026-10-02", []);
    expect(summaryLine(BB, s, (k) => k)).toBe("Session 1 — the campaign starts tonight");
  });
});

describe("campaignThread: one game, several campaigns", () => {
  const dnd = {
    "2026-07-02": lock(),
    "2026-07-07": lock(),
    "2027-01-17": lock({ isPrivate: true, seatedUserIds: ["a", "m"] }),
    "2027-01-31": lock(),
  };

  it("a pause of months starts a new campaign", () => {
    const t = campaignThread(BB, dnd, "2027-01-17", []);
    expect(t.sessions.map((x) => [x.nightKey, x.n, x.when])).toEqual([
      ["2027-01-17", 1, "tonight"],
      ["2027-01-31", 2, "upcoming"],
    ]);
    expect(t.startReason).toBe("pause");
    expect(t.previousCampaignEnd).toBe("2026-07-07");
    expect(summaryLine(BB, t.sessions, (k) => k)).toBe("Session 1 — the campaign starts tonight");
  });

  it("the old campaign ends before the new one", () => {
    const t = campaignThread(BB, dnd, "2026-07-07", []);
    expect(t.sessions.map((x) => x.nightKey)).toEqual(["2026-07-02", "2026-07-07"]);
    expect(t.startReason).toBe("first");
    expect(t.previousCampaignEnd).toBeNull();
  });

  it("an admin's say beats the pause either way", () => {
    const cont = { ...dnd, "2027-01-17": lock({ campaignStart: false }) };
    expect(campaignSessions(BB, cont, "2027-01-17", []).map((x) => x.n)).toEqual([1, 2, 3, 4]);
    const fresh = { ...dnd, "2026-07-07": lock({ campaignStart: true }) };
    const t = campaignThread(BB, fresh, "2026-07-07", []);
    expect(t.sessions.map((x) => x.nightKey)).toEqual(["2026-07-07"]);
    expect(t.startReason).toBe("admin");
  });

  it("a won campaign is over: the next night starts a new one, even soon after", () => {
    const dndSlug = "dungeons-and-dragons";
    const nights = {
      "2026-07-02": lock({ topGameSlug: dndSlug }),
      "2026-07-07": lock({ topGameSlug: dndSlug }),
      "2026-07-21": lock({ topGameSlug: dndSlug }),
    };
    const win = { ...match("2026-07-07", "", "win"), gameSlug: dndSlug };
    const t = campaignThread(dndSlug, nights, "2026-07-21", [win]);
    expect(t.sessions.map((x) => x.nightKey)).toEqual(["2026-07-21"]);
    expect(t.startReason).toBe("won");
    expect(t.previousCampaignEnd).toBe("2026-07-07");
    // A lost night doesn't end it; an admin's say still beats the win.
    const lost = { ...match("2026-07-07", "", "loss"), gameSlug: dndSlug };
    expect(campaignSessions(dndSlug, nights, "2026-07-21", [lost]).map((x) => x.n)).toEqual([
      1, 2, 3,
    ]);
    const cont = { ...nights, "2026-07-21": lock({ topGameSlug: dndSlug, campaignStart: false }) };
    expect(campaignSessions(dndSlug, cont, "2026-07-21", [win]).map((x) => x.n)).toEqual([1, 2, 3]);
  });

  it("a mission campaign is won only once every mission is cleared", () => {
    const nights = { "2026-10-02": lock(), "2026-10-09": lock() };
    const one = match("2026-10-02", "#1 Training, Day 1", "win");
    expect(campaignThread(BB, nights, "2026-10-09", [one]).sessions).toHaveLength(2);
  });
});
