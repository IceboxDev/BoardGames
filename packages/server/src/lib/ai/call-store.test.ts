// The AI call log in the database: every call written in full, system prompts
// once each, read back newest first by feature or game, pruned past retention.

import { type Client, createClient } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aiCalls } from "../../migrations/0077-ai-calls.ts";
import { runMigrations } from "../../migrations/migrator.ts";
import { type AiCallStore, createAiCallStore } from "./call-store.ts";
import { type AiCallRecord, EMPTY_USAGE } from "./ledger.ts";

const QUIET = { info() {}, warn() {} };

function call(id: string, over: Partial<AiCallRecord> = {}): AiCallRecord {
  return {
    id,
    at: "2026-12-12T16:00:00.000Z",
    feature: "botc",
    label: "botc",
    model: "anthropic:claude-haiku-5-5",
    transport: "generate",
    ms: 1200,
    ok: true,
    error: null,
    usage: { ...EMPTY_USAGE, costUsd: 0.002 },
    attempts: 1,
    meta: { game: 3065800919, key: "floor:2:14:3", seat: 3 },
    system: "You are one player…",
    user: "the brief",
    output: { say: "I'm the Chef, I got a 1." },
    ...over,
  };
}

let client: Client;
let store: AiCallStore;

beforeEach(async () => {
  client = createClient({ url: ":memory:" });
  await runMigrations(client, { logger: QUIET });
  store = createAiCallStore(() => client);
});

afterEach(() => {
  store.stop();
  client.close();
});

describe("AI call store", () => {
  it("is the last migration", () => {
    expect(aiCalls.version).toBe(77);
  });

  it("writes calls in full and reads them back", async () => {
    store.add(call("ai_1"));
    store.add(
      call("ai_2", { at: "2026-12-12T16:00:05.000Z", output: null, ok: false, error: "x" }),
    );
    await store.flush();
    const found = await store.find("ai_1");
    expect(found).toMatchObject({
      id: "ai_1",
      system: "You are one player…",
      user: "the brief",
      output: { say: "I'm the Chef, I got a 1." },
      meta: { game: 3065800919, seat: 3 },
      ok: true,
    });
    expect((await store.find("ai_2"))?.ok).toBe(false);
    expect(await store.find("nope")).toBeUndefined();
    // One system prompt row for both calls.
    const systems = await client.execute("SELECT COUNT(*) AS n FROM ai_call_systems");
    expect(systems.rows[0]?.n).toBe(1);
  });

  it("lists newest first, by feature and by game", async () => {
    store.add(call("ai_1"));
    store.add(call("ai_2", { at: "2026-12-12T16:01:00.000Z", meta: { game: 7 } }));
    store.add(call("ai_3", { at: "2026-12-12T16:02:00.000Z", feature: "codenames" }));
    await store.flush();
    expect((await store.list({ limit: 10 })).map((c) => c.id)).toEqual(["ai_3", "ai_2", "ai_1"]);
    expect((await store.list({ feature: "botc", limit: 10 })).map((c) => c.id)).toEqual([
      "ai_2",
      "ai_1",
    ]);
    expect((await store.list({ game: "3065800919", limit: 10 })).map((c) => c.id)).toEqual([
      "ai_3",
      "ai_1",
    ]);
  });

  it("prunes calls past the retention window", async () => {
    store.add(call("old", { at: "2026-10-01T00:00:00.000Z", system: "old system" }));
    store.add(call("new"));
    await store.flush();
    await store.prune(new Date("2026-12-12T17:00:00.000Z"));
    expect(await store.find("old")).toBeUndefined();
    expect(await store.find("new")).toBeDefined();
    const systems = await client.execute("SELECT COUNT(*) AS n FROM ai_call_systems");
    expect(systems.rows[0]?.n).toBe(1);
  });

  it("never throws when the database is gone", async () => {
    const broken = createAiCallStore(() => {
      throw new Error("no db");
    });
    broken.add(call("ai_1"));
    await expect(broken.flush()).resolves.toBeUndefined();
    expect(await broken.list({ limit: 5 })).toEqual([]);
    broken.stop();
  });
});
