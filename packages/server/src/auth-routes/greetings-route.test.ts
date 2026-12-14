// The greeting ladder: announce → arrival → reminder → skill queue, with the
// online-mode gate in front. The arrival is one-shot per member, oldest
// unseen first, inside a freshness window, and carries voters as FACES only.
//
// Real migration chain, in-memory libsql, the real route behind a viewer
// stub. The skill queue is short-circuited to "nothing pending" — its own
// tests live beside lib/greetings.ts.

import { AppGreetingResponseSchema } from "@boardgames/core/protocol";
import { type Client, createClient } from "@libsql/client";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../auth/types.ts";
import { activityWritesSettled } from "../lib/activity-log.ts";
import { runMigrations } from "../migrations/migrator.ts";

const db = vi.hoisted(() => ({ current: null as Client | null }));
vi.mock("../db.ts", () => ({
  getDb: () => db.current,
  getDbConnectionConfig: () => ({ url: ":memory:", authToken: undefined }),
}));
vi.mock("../lib/skill-ratings.ts", () => ({ ensureSkillState: async () => null }));

const { greetingsRoutes } = await import("./greetings.ts");

const ADMIN = "admin-1";
const M1 = "member-1";
const M2 = "member-2";
const QUIET = { info() {}, warn() {} };
const PLACEHOLDER = "data:image/webp;base64,UklGRiIAAABXRUJQVlA4";

type Viewer = { id: string; role?: string; onlineMode: "offline" | "online" | "both" };

function app(viewer: Viewer) {
  const a = new Hono<AppEnv>();
  a.use("*", async (c, next) => {
    c.set("user", { role: "user", ...viewer } as unknown as AppEnv["Variables"]["user"]);
    await next();
  });
  a.route("/api/greetings", greetingsRoutes);
  return a;
}

async function greeting(a: Hono<AppEnv>) {
  const res = await a.request("/api/greetings");
  expect(res.status).toBe(200);
  return AppGreetingResponseSchema.parse(await res.json());
}

function ack(a: Hono<AppEnv>, body: object) {
  return a.request("/api/greetings/ack", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GET /api/greetings ladder", () => {
  let client: Client;
  let seq = 0;

  /** A member; `newMember` = joined after onboarding shipped (the tour is due). */
  async function addUser(
    id: string,
    role = "user",
    accent: string | null = null,
    newMember = false,
  ) {
    await client.execute({
      sql: `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role)
            VALUES (?, ?, ?, 0, '2020-01-01', '2020-01-01', ?)`,
      args: [id, `Name ${id}`, `${id}@example.com`, role],
    });
    if (!newMember) {
      // What migration 0051 does for everyone who already had an account.
      await client.execute({
        sql: `INSERT INTO user_onboarding (user_id, state_json) VALUES (?, '{"existingMember":true,"hints":{}}')`,
        args: [id],
      });
    }
    if (accent) {
      await client.execute({
        sql: "INSERT INTO user_profiles (user_id, accent_hex) VALUES (?, ?)",
        args: [id, accent],
      });
    }
  }

  async function poll(
    opts: { closed?: boolean; title?: string; blurb?: string } = {},
  ): Promise<number> {
    const { rows } = await client.execute({
      sql: `INSERT INTO purchase_polls
              (candidate_slugs_json, required_voters, closed_at, winner_slug, title, blurb)
            VALUES ('["azul","catan"]', 5, ?, ?, ?, ?) RETURNING id`,
      args: [
        ...(opts.closed ? ["2026-09-01 10:00:00", "azul"] : [null, null]),
        opts.title ?? null,
        opts.blurb ?? null,
      ],
    });
    return Number(rows[0]?.id);
  }

  async function vote(pollId: number, userId: string, slug: string) {
    await client.execute({
      sql: "INSERT INTO purchase_poll_votes (poll_id, user_id, slug) VALUES (?, ?, ?)",
      args: [pollId, userId, slug],
    });
  }

  async function arrival(
    pollId: number,
    games: { slug: string; purchaser: string }[],
    publishedAt?: string,
  ): Promise<string> {
    const n = ++seq;
    const id = `arr-${n}`;
    // Distinct, ascending publish times so "oldest first" is deterministic.
    publishedAt ??= `datetime('now', '-${100 - n} minutes')`;
    await client.execute({
      sql: `INSERT INTO purchase_arrivals (id, poll_id, published_at, published_by)
            VALUES (?, ?, ${publishedAt}, ?)`,
      args: [id, pollId, ADMIN],
    });
    for (const [position, g] of games.entries()) {
      await client.execute({
        sql: `INSERT INTO purchase_arrival_games
                (arrival_id, slug, position, purchaser_user_id, photo, photo_placeholder,
                 photo_w, photo_h, photo_bytes)
              VALUES (?, ?, ?, ?, 'data:image/webp;base64,AA==', ?, 1280, 1600, 1)`,
        args: [id, g.slug, position, g.purchaser, PLACEHOLDER],
      });
    }
    return id;
  }

  beforeEach(async () => {
    client = createClient({ url: ":memory:" });
    await client.execute("PRAGMA foreign_keys = ON");
    await runMigrations(client, { logger: QUIET });
    db.current = client;
    await addUser(ADMIN, "admin");
    await addUser(M1, "user", "#d36830");
    await addUser(M2);
  });

  afterEach(() => {
    client.close();
    db.current = null;
  });

  it("serves nothing to an online-only account", async () => {
    await arrival(await poll({ closed: true }), [{ slug: "azul", purchaser: M1 }]);
    expect((await greeting(app({ id: M2, onlineMode: "online" }))).greeting).toBeNull();
  });

  it("is silent when a poll has merely closed — the reveal card is gone", async () => {
    const id = await poll({ closed: true });
    await vote(id, M1, "azul");
    expect((await greeting(app({ id: M2, onlineMode: "both" }))).greeting).toBeNull();
    // The retired ack kind is refused at the boundary.
    const res = await ack(app({ id: M2, onlineMode: "both" }), {
      kind: "purchase-vote-result",
      pollId: id,
      action: "later",
    });
    expect(res.status).toBe(400);
  });

  it("serves an unseen arrival and a new vote as one takeover, then the reminder", async () => {
    // The vote surfaces look at the LATEST poll, so the open one goes last.
    const closed = await poll({ closed: true });
    const open = await poll({ title: "The October vote", blurb: "Games for the whole table." });
    await arrival(closed, [{ slug: "azul", purchaser: M1 }]);
    const a = app({ id: M2, onlineMode: "both" });

    const first = await greeting(a);
    if (first.greeting?.kind !== "arrival") throw new Error("expected arrival");
    expect(first.greeting.pollId).toBe(closed);
    expect(first.greeting.nextVote).toMatchObject({
      kind: "purchase-vote-announce",
      pollId: open,
      title: "The October vote",
      blurb: "Games for the whole table.",
      candidates: ["azul", "catan"],
    });

    // The client acks both pages when the takeover closes.
    expect(
      (await ack(a, { kind: "arrival", arrivalId: first.greeting.arrivalId, action: "cta" }))
        .status,
    ).toBe(200);
    expect(
      (await ack(a, { kind: "purchase-vote-announce", pollId: open, action: "cta" })).status,
    ).toBe(200);

    const second = await greeting(a);
    expect(second.greeting).toMatchObject({
      kind: "purchase-vote-reminder",
      title: "The October vote",
    });
  });

  it("ranks announce first, then the arrival above the reminder, then the reminder", async () => {
    const closed = await poll({ closed: true });
    const open = await poll();
    const a = app({ id: M2, onlineMode: "both" });

    // No arrival yet: the announce stands alone, without a theme.
    const first = await greeting(a);
    expect(first.greeting).toMatchObject({
      kind: "purchase-vote-announce",
      title: null,
      blurb: null,
    });
    expect(
      (await ack(a, { kind: "purchase-vote-announce", pollId: open, action: "later" })).status,
    ).toBe(200);

    // Published after the announce was seen: a plain arrival, no second page.
    await arrival(closed, [{ slug: "azul", purchaser: M1 }]);
    const second = await greeting(a);
    expect(second.greeting?.kind).toBe("arrival");
    expect(second.players).toEqual({});
    if (second.greeting?.kind !== "arrival") throw new Error("expected arrival");
    expect(second.greeting.nextVote).toBeUndefined();
    expect(
      (await ack(a, { kind: "arrival", arrivalId: second.greeting.arrivalId, action: "cta" }))
        .status,
    ).toBe(200);

    const third = await greeting(a);
    expect(third.greeting?.kind).toBe("purchase-vote-reminder");
    // The arrival was one-shot: acking again is a no-op and it never returns.
    expect((await greeting(a)).greeting?.kind).toBe("purchase-vote-reminder");
  });

  async function privateNight(date: string, host: string, invitees: string[], seatCount = 4) {
    await client.execute({
      sql: `INSERT INTO locked_dates
              (date_key, locked_by, expected_user_ids_json, host_user_id, host_name,
               event_time, private, seat_count, pick_mode, title)
            VALUES (?, ?, ?, ?, ?, '19:30', 1, ?, 'host', 'TI4 marathon')`,
      args: [date, ADMIN, JSON.stringify([host, ...invitees]), host, `Name ${host}`, seatCount],
    });
    await client.execute({
      sql: "INSERT INTO rsvps (date_key, user_id, status, auto) VALUES (?, ?, 'yes', 1)",
      args: [date, host],
    });
  }

  it("serves an unanswered private-night invitation above the arrival, with the host in the side-car", async () => {
    const closed = await poll({ closed: true });
    await arrival(closed, [{ slug: "azul", purchaser: M1 }]);
    await privateNight("2999-01-10", M1, [M2]);
    const a = app({ id: M2, onlineMode: "both" });

    const served = await greeting(a);
    expect(served.greeting?.kind).toBe("night-invite");
    if (served.greeting?.kind !== "night-invite") throw new Error("expected night-invite");
    expect(served.greeting.date).toBe("2999-01-10");
    expect(served.greeting.hostUserId).toBe(M1);
    expect(served.greeting.title).toBe("TI4 marathon");
    expect(served.greeting.eventTime).toBe("19:30");
    expect(served.greeting.seats).toEqual({ total: 4, taken: 1, waitlisted: 0, held: 0 });
    expect(served.greeting.pickMode).toBe("host");
    expect(Object.keys(served.players)).toEqual([M1]);

    // Dismissed → the arrival is next; the invite never returns.
    expect(
      (await ack(a, { kind: "night-invite", date: "2999-01-10", action: "later" })).status,
    ).toBe(200);
    expect((await greeting(a)).greeting?.kind).toBe("arrival");
    const { rows } = await client.execute({
      sql: "SELECT type, meta_json FROM activity_log WHERE user_id = ? AND type = 'greeting-response'",
      args: [M2],
    });
    expect(JSON.parse(String(rows[0]?.meta_json))).toMatchObject({
      kind: "night-invite",
      action: "later",
      date: "2999-01-10",
    });
  });

  it("does not invite the host, an outsider, someone who already answered, or to a past night", async () => {
    await privateNight("2999-01-10", M1, [M2]);
    expect((await greeting(app({ id: M1, onlineMode: "both" }))).greeting).toBeNull();
    expect(
      (await greeting(app({ id: ADMIN, role: "admin", onlineMode: "both" }))).greeting,
    ).toBeNull();

    await client.execute({
      sql: "INSERT INTO rsvps (date_key, user_id, status, auto) VALUES ('2999-01-10', ?, 'no', 0)",
      args: [M2],
    });
    expect((await greeting(app({ id: M2, onlineMode: "both" }))).greeting).toBeNull();

    await privateNight("2000-01-10", M1, [ADMIN]);
    expect(
      (await greeting(app({ id: ADMIN, role: "admin", onlineMode: "both" }))).greeting,
    ).toBeNull();
  });

  it("serves the earliest of two pending invitations first", async () => {
    await privateNight("2999-03-01", M1, [M2]);
    await privateNight("2999-02-01", ADMIN, [M2]);
    const served = await greeting(app({ id: M2, onlineMode: "both" }));
    if (served.greeting?.kind !== "night-invite") throw new Error("expected night-invite");
    expect(served.greeting.date).toBe("2999-02-01");
  });

  it("skips the reminder for an admin but still serves the arrival", async () => {
    const closed = await poll({ closed: true });
    const open = await poll();
    const a = app({ id: ADMIN, role: "admin", onlineMode: "both" });
    expect((await greeting(a)).greeting?.kind).toBe("purchase-vote-announce");
    // Announce acked → the arrival, then nothing (no reminder for admins).
    await ack(a, { kind: "purchase-vote-announce", pollId: open, action: "later" });
    await arrival(closed, [{ slug: "azul", purchaser: M1 }]);
    const served = await greeting(a);
    expect(served.greeting?.kind).toBe("arrival");
    if (served.greeting?.kind !== "arrival") throw new Error("expected arrival");
    await ack(a, { kind: "arrival", arrivalId: served.greeting.arrivalId, action: "later" });
    expect((await greeting(a)).greeting).toBeNull();
  });

  it("serves the oldest unseen arrival first, within the freshness window, skipping gameless ones", async () => {
    const closed = await poll({ closed: true });
    const stale = await arrival(
      closed,
      [{ slug: "azul", purchaser: M1 }],
      "datetime('now', '-61 days')",
    );
    const older = await arrival(
      closed,
      [{ slug: "catan", purchaser: M2 }],
      "datetime('now', '-2 days')",
    );
    const newer = await arrival(
      closed,
      [{ slug: "azul", purchaser: M2 }],
      "datetime('now', '-1 days')",
    );
    const gameless = await arrival(closed, [], "datetime('now', '-3 days')");
    const a = app({ id: M1, onlineMode: "both" });

    const first = await greeting(a);
    if (first.greeting?.kind !== "arrival") throw new Error("expected arrival");
    expect(first.greeting.arrivalId).toBe(older);
    await ack(a, { kind: "arrival", arrivalId: older, action: "later" });

    const second = await greeting(a);
    if (second.greeting?.kind !== "arrival") throw new Error("expected arrival");
    expect(second.greeting.arrivalId).toBe(newer);
    await ack(a, { kind: "arrival", arrivalId: newer, action: "later" });

    expect((await greeting(a)).greeting).toBeNull();
    expect([stale, gameless].includes(first.greeting.arrivalId)).toBe(false);
  });

  it("never shows a member an arrival published before they joined", async () => {
    const closed = await poll({ closed: true });
    await arrival(closed, [{ slug: "azul", purchaser: M1 }], "datetime('now', '-5 days')");
    await client.execute({
      sql: `UPDATE "user" SET "createdAt" = ? WHERE id = ?`,
      args: [new Date(Date.now() - 2 * 86_400_000).toISOString(), M2],
    });
    const a = app({ id: M2, onlineMode: "both" });
    expect((await greeting(a)).greeting).toBeNull();

    const fresh = await arrival(closed, [{ slug: "catan", purchaser: M1 }]);
    const next = await greeting(a);
    expect(next.greeting?.kind === "arrival" && next.greeting.arrivalId).toBe(fresh);
  });

  it("carries purchasers by name and voters as faces only", async () => {
    const closed = await poll({ closed: true });
    await vote(closed, M1, "azul");
    await vote(closed, M2, "azul");
    await vote(closed, M2, "catan");
    await client.execute({
      sql: "UPDATE user SET image = 'data:image/webp;base64,QUJD' WHERE id = ?",
      args: [M2],
    });
    await arrival(closed, [{ slug: "azul", purchaser: M1 }]);

    const served = await greeting(app({ id: M2, onlineMode: "both" }));
    if (served.greeting?.kind !== "arrival") throw new Error("expected arrival");
    const [game] = served.greeting.games;
    expect(game).toMatchObject({
      slug: "azul",
      votes: 2,
      purchaser: { id: M1, name: `Name ${M1}`, image: null, accentHex: "#d36830" },
      width: 1280,
      height: 1600,
    });
    expect(game?.photoUrl).toBe(`/api/arrivals/${served.greeting.arrivalId}/photos/azul`);
    expect(game?.voters).toEqual([
      { image: null, accentHex: "#d36830" },
      { image: "data:image/webp;base64,QUJD", accentHex: null },
    ]);
    for (const voter of game?.voters ?? []) {
      expect(Object.keys(voter).sort()).toEqual(["accentHex", "image"]);
    }
    expect(served.greeting.totals).toEqual({ voterCount: 2, votesCast: 3 });
  });

  it("records the ack in the activity trail with the arrival id", async () => {
    const closed = await poll({ closed: true });
    const id = await arrival(closed, [{ slug: "azul", purchaser: M1 }]);
    const a = app({ id: M2, onlineMode: "both" });
    expect((await ack(a, { kind: "arrival", arrivalId: id, action: "cta" })).status).toBe(200);
    await activityWritesSettled();
    const { rows } = await client.execute(
      "SELECT user_id, meta_json FROM activity_log WHERE type = 'greeting-response'",
    );
    expect(rows).toHaveLength(1);
    expect(JSON.parse(String(rows[0]?.meta_json))).toEqual({
      kind: "arrival",
      action: "cta",
      arrivalId: id,
    });
    // Acking a retracted arrival is a harmless no-op, not an FK error.
    await client.execute({ sql: "DELETE FROM purchase_arrivals WHERE id = ?", args: [id] });
    expect((await ack(a, { kind: "arrival", arrivalId: id, action: "later" })).status).toBe(200);
  });

  it("names the spotlight's subject in the ack's activity row", async () => {
    const { lastInsertRowid } = await client.execute({
      sql: `INSERT INTO skill_greetings (created_at, subject_user_id, payload_json)
            VALUES (datetime('now'), ?, '{}')`,
      args: [M1],
    });
    const id = Number(lastInsertRowid);
    const a = app({ id: M2, onlineMode: "both" });
    expect((await ack(a, { kind: "spotlight", id, action: "later" })).status).toBe(200);
    await activityWritesSettled();
    const { rows } = await client.execute(
      "SELECT meta_json FROM activity_log WHERE type = 'greeting-response'",
    );
    expect(JSON.parse(String(rows[0]?.meta_json))).toEqual({
      kind: "spotlight",
      action: "later",
      greetingId: id,
      subjectUserId: M1,
    });
  });

  describe("the welcome tour", () => {
    const NEW = "new-member";

    it("comes first for a new member, above an open vote's announcement", async () => {
      await addUser(NEW, "user", null, true);
      await poll();
      const a = app({ id: NEW, onlineMode: "offline" });
      expect((await greeting(a)).greeting).toEqual({ kind: "onboarding" });

      // Skipped at card 3: never served again, and the vote is next.
      expect((await ack(a, { kind: "onboarding", action: "later", reached: 3 })).status).toBe(200);
      expect((await greeting(a)).greeting?.kind).toBe("purchase-vote-announce");
      const { rows } = await client.execute({
        sql: "SELECT state_json FROM user_onboarding WHERE user_id = ?",
        args: [NEW],
      });
      expect(JSON.parse(String(rows[0]?.state_json)).deck).toMatchObject({
        outcome: "skipped",
        reached: 3,
      });
      const logged = await client.execute(
        "SELECT meta_json FROM activity_log WHERE type = 'greeting-response'",
      );
      expect(JSON.parse(String(logged.rows[0]?.meta_json))).toMatchObject({
        kind: "onboarding",
        action: "later",
        reached: 3,
      });
    });

    it("is never served to existing or online-only members", async () => {
      expect((await greeting(app({ id: M2, onlineMode: "offline" }))).greeting).toBeNull();
      await addUser(NEW, "user", null, true);
      expect((await greeting(app({ id: NEW, onlineMode: "online" }))).greeting).toBeNull();
    });

    it("keeps the first answer", async () => {
      await addUser(NEW, "user", null, true);
      const a = app({ id: NEW, onlineMode: "both" });
      await ack(a, { kind: "onboarding", action: "cta", reached: 9 });
      await ack(a, { kind: "onboarding", action: "later", reached: 1 });
      const { rows } = await client.execute({
        sql: "SELECT state_json FROM user_onboarding WHERE user_id = ?",
        args: [NEW],
      });
      expect(JSON.parse(String(rows[0]?.state_json)).deck).toMatchObject({
        outcome: "finished",
        reached: 9,
      });
    });
  });
});
