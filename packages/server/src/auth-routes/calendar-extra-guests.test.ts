// Unnamed guests (migration 0081): an admin counts "+N" people with no
// account into an open night's headcount without naming them. The playable
// games, the votes' headcount stamps and the counts all fit the real group.

import { AvailableGamesSchema, CalendarLocksSchema } from "@boardgames/core/protocol";
import { type Client, createClient } from "@libsql/client";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../auth/types.ts";
import { runMigrations } from "../migrations/migrator.ts";

const db = vi.hoisted(() => ({ current: null as Client | null }));
vi.mock("../db.ts", () => ({
  getDb: () => db.current,
  getDbConnectionConfig: () => ({ url: ":memory:", authToken: undefined }),
}));

const { adminCalendarLocksRoutes, calendarLocksRoutes } = await import("./calendar-locks.ts");

const ADMIN = "admin-1";
const HOST = "host-1";
const A = "guest-a";
const DATE = "2999-06-06";
const QUIET = { info() {}, warn() {} };

function app(viewer: { id: string; role?: string }) {
  const a = new Hono<AppEnv>();
  a.use("*", async (c, next) => {
    c.set("user", {
      role: "user",
      onlineMode: "both",
      ...viewer,
    } as unknown as AppEnv["Variables"]["user"]);
    await next();
  });
  a.route("/api/calendar", calendarLocksRoutes);
  a.route("/api/admin/calendar", adminCalendarLocksRoutes);
  return a;
}
const admin = () => app({ id: ADMIN, role: "admin" });
const as = (id: string) => app({ id });
const post = (a: Hono<AppEnv>, path: string, body: object) =>
  a.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("unnamed guests on an open night", () => {
  let client: Client;

  async function addUser(id: string, role = "user") {
    await client.execute({
      sql: `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role, guest)
            VALUES (?, ?, ?, 0, '2020-01-01', '2020-01-01', ?, 0)`,
      args: [id, `Name ${id}`, `${id}@example.com`, role],
    });
  }

  const setExtra = (count: number, who = admin()) =>
    post(who, "/api/admin/calendar/night-extra-guests", { date: DATE, count });

  async function locks() {
    const res = await as(A).request("/api/calendar/locks");
    expect(res.status).toBe(200);
    return CalendarLocksSchema.parse(await res.json());
  }

  async function games() {
    const res = await as(A).request(`/api/calendar/games?date=${DATE}`);
    expect(res.status).toBe(200);
    return AvailableGamesSchema.parse(await res.json());
  }

  const vote = (slug: string) =>
    post(as(A), "/api/calendar/games/reaction", { date: DATE, slug, reaction: "hype", on: true });

  beforeEach(async () => {
    client = createClient({ url: ":memory:" });
    await client.execute("PRAGMA foreign_keys = ON");
    await runMigrations(client, { logger: QUIET });
    db.current = client;
    await addUser(ADMIN, "admin");
    await addUser(HOST);
    await addUser(A);
    await client.execute({
      sql: "INSERT INTO user_availability_days (user_id, date_key, status) VALUES (?, ?, 'can'), (?, ?, 'can')",
      args: [HOST, DATE, A, DATE],
    });
    // Azul seats 2–4, Codenames 2–8.
    await client.execute({
      sql: `INSERT INTO user_inventory (user_id, game_slugs_json) VALUES (?, '["azul","codenames"]')`,
      args: [HOST],
    });
    const res = await post(admin(), "/api/admin/calendar/lock", {
      date: DATE,
      hostUserId: HOST,
      hostName: "Name host-1",
      eventTime: "18:15",
    });
    expect(res.status).toBe(200);
  });

  afterEach(() => {
    client.close();
    db.current = null;
  });

  it("widens the headcount, so only games that fit the whole group take votes", async () => {
    expect((await games()).playerWindow).toBeNull();
    expect((await setExtra(3)).status).toBe(200);

    const night = (await locks())[DATE];
    expect(night?.extraGuests).toBe(3);
    expect(night?.attendance.definite).toBe(5);

    const body = await games();
    expect(body.extraGuests).toBe(3);
    expect(body.definiteCount).toBe(2);
    expect(body.playerWindow).toEqual({ lo: 5, hi: 5 });
    // Nobody is named for them.
    expect(body.attendees.map((a) => a.userId).sort()).toEqual([A, HOST].sort());

    expect((await vote("azul")).status).toBe(409);
    expect((await vote("codenames")).status).toBe(200);
    const { rows } = await client.execute("SELECT headcount FROM game_requests");
    expect(rows[0]?.headcount).toBe(5);

    // Back to 0: Azul fits again, and the stored value is cleared.
    expect((await setExtra(0)).status).toBe(200);
    expect((await games()).playerWindow).toBeNull();
    expect((await vote("azul")).status).toBe(200);
    const stored = await client.execute("SELECT extra_guests FROM locked_dates");
    expect(stored.rows[0]?.extra_guests).toBeNull();
  });

  it("refuses a private night, an unlocked date and a count out of range", async () => {
    expect((await setExtra(-1)).status).toBe(400);
    expect((await setExtra(201)).status).toBe(400);
    const other = await post(admin(), "/api/admin/calendar/night-extra-guests", {
      date: "2999-06-07",
      count: 2,
    });
    expect(other.status).toBe(400);

    await client.execute({
      sql: "UPDATE locked_dates SET private = 1, seat_count = 6 WHERE date_key = ?",
      args: [DATE],
    });
    const priv = await setExtra(4);
    expect(priv.status).toBe(400);
    expect(((await priv.json()) as { code?: string }).code).toBe("PRIVATE_NIGHT");
  });
});
