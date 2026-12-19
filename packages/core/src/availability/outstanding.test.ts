import { describe, expect, it } from "vitest";
import {
  type NightOutstandingInput,
  nightOutstanding,
  outdatedVotes,
  sortOutstanding,
} from "./outstanding.ts";

const base: NightOutstandingInput = {
  dateKey: "2026-11-29",
  title: null,
  isPrivate: false,
  hostUserId: "host",
  eventTime: "18:00",
  address: "Main St 1",
  expectedUserIds: [],
  definite: [],
  tentative: [],
  invitedNoAnswer: [],
  voters: new Set(),
  voting: false,
  exitAttendees: null,
  answeredByHand: new Set(),
  saidNo: new Set(),
  hyped: new Set(),
  staleVotes: new Map(),
  exitVoted: new Set(),
};

const kinds = (m: Map<string, { kind: string }[]>, id: string) =>
  (m.get(id) ?? []).map((i) => i.kind);

describe("nightOutstanding", () => {
  it("asks an open night's unconfirmed and maybe people to RSVP, not the host or those who answered", () => {
    const out = nightOutstanding({
      ...base,
      expectedUserIds: ["gone"],
      definite: ["host", "auto", "manual"],
      tentative: ["maybe", "no"],
      answeredByHand: new Set(["manual", "no"]),
      saidNo: new Set(["no"]),
    });
    expect(out.get("auto")).toEqual([
      { kind: "rsvp", dateKey: "2026-11-29", title: null, reason: "unconfirmed" },
    ]);
    expect(out.get("maybe")?.[0]).toMatchObject({ kind: "rsvp", reason: "maybe" });
    expect(out.get("gone")?.[0]).toMatchObject({ kind: "rsvp", reason: "unconfirmed" });
    expect(out.has("host")).toBe(false);
    expect(out.has("manual")).toBe(false);
    expect(out.has("no")).toBe(false);
  });

  it("asks a private night's silent invitees, nobody else", () => {
    const out = nightOutstanding({
      ...base,
      isPrivate: true,
      title: "TI4",
      definite: ["host", "seated"],
      invitedNoAnswer: ["silent"],
    });
    expect(out.get("silent")).toEqual([{ kind: "invite", dateKey: "2026-11-29", title: "TI4" }]);
    expect(out.has("seated")).toBe(false);
  });

  it("wants a hype from every voter while the night votes; teach alone doesn't count", () => {
    const night = {
      ...base,
      definite: ["host", "a", "b"],
      answeredByHand: new Set(["a", "b"]),
      voters: new Set(["host", "a", "b"]),
      hyped: new Set(["host", "a"]),
      staleVotes: new Map([["a", 2]]),
    };
    const out = nightOutstanding({ ...night, voting: true });
    expect(kinds(out, "b")).toEqual(["vote"]);
    expect(out.get("a")).toEqual([
      { kind: "stale-votes", dateKey: "2026-11-29", title: null, count: 2 },
    ]);
    expect(nightOutstanding({ ...night, voting: false }).size).toBe(0);
  });

  it("asks a voter whose only votes are outdated to re-check them, not to vote", () => {
    // Voted at 4 on 2–4 games; a fifth said yes, so none of them counts now.
    const out = nightOutstanding({
      ...base,
      definite: ["host", "max"],
      answeredByHand: new Set(["max"]),
      voters: new Set(["host", "max"]),
      hyped: new Set(["host"]),
      staleVotes: new Map([["max", 3]]),
      voting: true,
    });
    expect(out.get("max")).toEqual([
      { kind: "stale-votes", dateKey: "2026-11-29", title: null, count: 3 },
    ]);
  });

  it("wants an EXIT box from every attendee who hasn't picked one", () => {
    const out = nightOutstanding({
      ...base,
      exitAttendees: ["host", "a"],
      exitVoted: new Set(["host"]),
    });
    expect(kinds(out, "a")).toEqual(["exit-vote"]);
    expect(out.has("host")).toBe(false);
  });

  it("tells the host what the night is missing", () => {
    const out = nightOutstanding({ ...base, eventTime: null, address: "  " });
    expect(out.get("host")).toEqual([
      { kind: "host-details", dateKey: "2026-11-29", title: null, missing: ["time", "address"] },
    ]);
  });
});

describe("sortOutstanding", () => {
  it("orders by night, then urgency, then the nightless items", () => {
    const sorted = sortOutstanding([
      { kind: "collection" },
      { kind: "vote", dateKey: "2026-11-29", title: null },
      { kind: "rsvp", dateKey: "2026-12-05", title: null, reason: "maybe" },
      { kind: "rsvp", dateKey: "2026-11-29", title: null, reason: "unconfirmed" },
      { kind: "purchase-vote", pollId: 1, title: null, votesLeft: 3, votesTotal: 3 },
    ]);
    expect(sorted.map((i) => ("dateKey" in i ? `${i.kind}@${i.dateKey}` : i.kind))).toEqual([
      "rsvp@2026-11-29",
      "vote@2026-11-29",
      "rsvp@2026-12-05",
      "purchase-vote",
      "collection",
    ]);
  });
});

describe("outdatedVotes", () => {
  const playable = new Set(["senji", "7-wonders", "betrayal"]);
  const v = (user_id: string, game_slug: string, headcount: number | null) => ({
    user_id,
    game_slug,
    headcount,
  });

  it("ignores votes the new headcount knocked off the list, and clears once they vote again", () => {
    // Voted 2–4 games at 4; now 6 are coming and those games are off the list.
    const before = [v("max", "old-kings-crown", 4), v("max", "hot-pot", 4)];
    expect(outdatedVotes(before, 6, playable).size).toBe(0);
    // A counted vote at 4 is outdated…
    const counted = [...before, v("max", "senji", 4)];
    expect(outdatedVotes(counted, 6, playable).get("max")).toEqual({ count: 1, headcounts: [4] });
    // …until they vote at the current headcount: they kept the rest.
    expect(outdatedVotes([...counted, v("max", "betrayal", 6)], 6, playable).size).toBe(0);
  });

  it("lists every old headcount, sorted, and skips votes from before headcounts were kept", () => {
    const rows = [v("a", "senji", 5), v("a", "betrayal", 3), v("a", "7-wonders", null)];
    expect(outdatedVotes(rows, 6, playable).get("a")).toEqual({ count: 2, headcounts: [3, 5] });
  });
});
