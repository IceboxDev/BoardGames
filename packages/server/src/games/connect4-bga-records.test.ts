// A bridged BGA Connect Four table: folded from the relayed events and saved
// once to its owner's Match History when it ends. Clients can't post one.

import { readFileSync } from "node:fs";
import type { BgaEvent } from "@boardgames/core/protocol";
import { CompanionRecordListSchema } from "@boardgames/core/protocol";
import { type Client, createClient } from "@libsql/client";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../auth/types.ts";
import { activityWritesSettled } from "../lib/activity-log.ts";
import { companionRecords } from "../migrations/0053-companion-records.ts";

const db = vi.hoisted(() => ({ current: null as Client | null }));
vi.mock("../db.ts", () => ({
  getDb: () => db.current,
  getDbConnectionConfig: () => ({ url: ":memory:", authToken: undefined }),
}));

const { recordConnect4BgaEvents } = await import("./connect4-bga-records.ts");
const { persistenceRoutes } = await import("../persistence/routes.ts");

function app(userId = "u1") {
  const a = new Hono<AppEnv>();
  a.use("*", async (c, next) => {
    c.set("user", { id: userId, role: "user" } as AppEnv["Variables"]["user"]);
    await next();
  });
  a.route("/api/games", persistenceRoutes);
  return a;
}

const URL = "/api/games/connect-4/companion-records";
let seq = 0;
const event = (kind: BgaEvent["kind"], payload: unknown): BgaEvent => ({
  seq: seq++,
  kind,
  payload,
  ts: Date.parse("2026-12-12T18:00:00Z") + seq * 1000,
});
const gamedatas = event("gamedatas", {
  table_id: 777123,
  players: {
    "11": { id: "11", name: "Ann", color: "ff0000", player_no: 1 },
    "22": { id: "22", name: "Bo", color: "ffff00", player_no: 2 },
  },
});
const disc = (player: string, col: number, uid: string) =>
  event("notif", {
    data: { data: [{ type: "playDisc", args: { player_id: player, x: String(col + 1) }, uid }] },
  });

describe("BGA Connect Four records", () => {
  beforeEach(async () => {
    db.current = createClient({ url: ":memory:" });
    for (const sql of companionRecords.statements) {
      await db.current.execute(sql.replace(/REFERENCES "user"\(id\) ON DELETE CASCADE/, ""));
    }
    await db.current.execute(`CREATE TABLE activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL, type TEXT NOT NULL, meta_json TEXT NOT NULL, logged_at_ms INTEGER)`);
  });

  afterEach(() => {
    db.current?.close();
  });

  it("saves a finished table once, for the bridge's owner", async () => {
    const moves = [
      ["11", 0],
      ["22", 1],
      ["11", 0],
      ["22", 1],
      ["11", 0],
      ["22", 1],
    ] as const;
    await recordConnect4BgaEvents("s1", "u1", [
      gamedatas,
      ...moves.map(([p, c], i) => disc(p, c, `m${i}`)),
    ]);
    const before = await app().request(URL);
    expect(CompanionRecordListSchema.parse(await before.json())).toHaveLength(0);

    const winning = disc("11", 0, "m6");
    await recordConnect4BgaEvents("s1", "u1", [winning]);
    await recordConnect4BgaEvents("s1", "u1", [winning]); // a re-sent batch

    const entries = CompanionRecordListSchema.parse(await (await app().request(URL)).json());
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      clientId: "bga-c4-777123",
      record: { game: "connect-4", tableId: "777123", cols: 7, rows: 6 },
    });
    const record = entries[0].record;
    if (record.game !== "connect-4") throw new Error("wrong game");
    expect(record.result).toMatchObject({ winner: 0, reason: "connect" });
    expect(record.result.moves).toHaveLength(7);
    expect(record.players.map((p) => p.name)).toEqual(["Ann", "Bo"]);
    // Only the owner sees it.
    expect(CompanionRecordListSchema.parse(await (await app("u2").request(URL)).json())).toEqual(
      [],
    );
    await activityWritesSettled();
  });

  it("saves a real BGA table as it arrives, batch by batch", async () => {
    const fixture = new globalThis.URL(
      "../../../core/src/games/connect-4/bga/fixtures/real-capture.jsonl",
      import.meta.url,
    );
    const events = readFileSync(fixture, "utf8")
      .trim()
      .split("\n")
      .map((line, i) => ({ seq: i, ...(JSON.parse(line) as Omit<BgaEvent, "seq">) }));
    // The userscript sends a batch about every 750 ms: a few events at a time.
    for (let i = 0; i < events.length; i += 4) {
      await recordConnect4BgaEvents("s3", "u1", events.slice(i, i + 4));
    }
    const entries = CompanionRecordListSchema.parse(await (await app().request(URL)).json());
    expect(entries).toHaveLength(1);
    const record = entries[0].record;
    if (record.game !== "connect-4") throw new Error("wrong game");
    expect(entries[0].clientId).toBe("bga-c4-900000001");
    expect(record.players.map((p) => p.name)).toEqual(["Ann", "Bo"]);
    expect(record.result).toMatchObject({ winner: 1, reason: "connect", firstPlayer: 1 });
    expect(record.result.moves).toHaveLength(27);
    expect(record.ungraded).toBe(0);
    await activityWritesSettled();
  });

  it("never takes a Connect 4 record from a client", async () => {
    const res = await app().request(URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId: "bga-c4-1", record: { game: "connect-4" } }),
    });
    expect(res.status).toBe(404);
  });

  it("survives events it can't read", async () => {
    await expect(
      recordConnect4BgaEvents("s2", "u1", [event("notif", "garbage"), event("gamedatas", null)]),
    ).resolves.toBeUndefined();
  });
});
