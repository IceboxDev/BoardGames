// The skill queue (intro, then spotlights) is group news: it greets only the
// members who were here when it happened. A member who joined after the
// skill-profiles launch never gets the "skill profiles are live" intro, and
// a spotlight published before their account existed is history, not news.

import { type Client, createClient } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../migrations/migrator.ts";

const db = vi.hoisted(() => ({ current: null as Client | null }));
vi.mock("../db.ts", () => ({
  getDb: () => db.current,
  getDbConnectionConfig: () => ({ url: ":memory:", authToken: undefined }),
}));

const { ackSkillIntro, nextGreetingFor } = await import("./greetings.ts");
type State = Parameters<typeof nextGreetingFor>[1];

const QUIET = { info() {}, warn() {} };
const PAYLOAD = JSON.stringify({
  event: { kind: "streak-lead", length: 4 },
  runnersUp: [],
  proof: null,
});

/** A rating state in which `ids` each have a headline fact (so the intro is due). */
const ranked = (...ids: string[]) =>
  ({
    players: Object.fromEntries(
      ids.map((id) => [id, { highlights: [{ kind: "trait-first", trait: "int" }] }]),
    ),
  }) as unknown as State;

describe("nextGreetingFor: news only for members who were here", () => {
  let client: Client;

  async function addUser(id: string, createdAt: string) {
    await client.execute({
      sql: `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
            VALUES (?, ?, ?, 0, ?, ?)`,
      args: [id, id, `${id}@example.com`, createdAt, createdAt],
    });
  }

  async function spotlight(createdAt: string): Promise<number> {
    const { lastInsertRowid } = await client.execute({
      sql: "INSERT INTO skill_greetings (created_at, subject_user_id, payload_json) VALUES (?, 'old', ?)",
      args: [createdAt, PAYLOAD],
    });
    return Number(lastInsertRowid);
  }

  beforeEach(async () => {
    client = createClient({ url: ":memory:" });
    await runMigrations(client, { logger: QUIET });
    db.current = client;
    // Stored the way better-auth stores it: ISO text.
    await addUser("old", "2026-06-01T10:00:00.000Z");
    await addUser("new", "2026-11-08T17:54:46.780Z");
  });

  afterEach(() => {
    client.close();
    db.current = null;
  });

  it("gives a member from before the launch the intro, then the spotlight", async () => {
    const id = await spotlight("2026-11-03 21:22:58");
    expect((await nextGreetingFor("old", ranked("old")))?.kind).toBe("skill-intro");
    await ackSkillIntro("old");
    const next = await nextGreetingFor("old", ranked("old"));
    expect(next?.kind === "spotlight" && next.id).toBe(id);
  });

  it("never tells a member who joined after the launch that skill profiles are new", async () => {
    expect(await nextGreetingFor("new", ranked("new"))).toBeNull();
  });

  it("skips a spotlight published before the member joined, and serves one published after", async () => {
    await spotlight("2026-11-03 21:22:58");
    expect(await nextGreetingFor("new", null)).toBeNull();

    const later = await spotlight("2026-11-23 10:03:41");
    const next = await nextGreetingFor("new", null);
    expect(next?.kind === "spotlight" && next.id).toBe(later);
  });
});
