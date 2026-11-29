// Wrapped end to end on the real migration chain: the admin builds a draft
// from seeded nights, votes and matches; members see nothing until it is
// published, then only their own story; progress and the greeting follow.

import {
  AppGreetingResponseSchema,
  WrappedAdminCardsResponseSchema,
  WrappedAdminResponseSchema,
  WrappedIndexResponseSchema,
  WrappedStoryResponseSchema,
} from "@boardgames/core/protocol";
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
// No AI in tests: the verdict falls back to the archetype's tagline.
vi.mock("../lib/wrapped/verdict.ts", () => ({ writeVerdict: async () => null }));

const { adminWrappedRoutes, wrappedRoutes } = await import("./wrapped.ts");
const { greetingsRoutes } = await import("./greetings.ts");

const ADMIN = "admin-1";
const ANN = "ann";
const BOB = "bob";
const QUIET = { info() {}, warn() {} };

function app(id: string, role = "user") {
  const a = new Hono<AppEnv>();
  a.use("*", async (c, next) => {
    c.set("user", { id, role, onlineMode: "both" } as unknown as AppEnv["Variables"]["user"]);
    await next();
  });
  a.route("/api/wrapped", wrappedRoutes);
  a.route("/api/admin", adminWrappedRoutes);
  a.route("/api/greetings", greetingsRoutes);
  return a;
}

function post(a: Hono<AppEnv>, path: string, body: object = {}) {
  return a.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Wrapped", () => {
  let client: Client;

  async function user(id: string, role = "user") {
    await client.execute({
      sql: `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role)
            VALUES (?, ?, ?, 0, '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z', ?)`,
      args: [id, id.toUpperCase(), `${id}@example.com`, role],
    });
    await client.execute({
      sql: `INSERT INTO user_onboarding (user_id, state_json) VALUES (?, '{"existingMember":true,"hints":{}}')`,
      args: [id],
    });
  }

  async function night(dateKey: string) {
    await client.execute({
      sql: `INSERT INTO locked_dates (date_key, locked_by, locked_at, expected_user_ids_json, host_user_id, host_name, host_at_home)
            VALUES (?, ?, ?, ?, ?, 'ANN', 1)`,
      args: [dateKey, ADMIN, `${dateKey} 08:00:00`, JSON.stringify([ANN, BOB]), ANN],
    });
  }

  async function match(dateKey: string, scores: Record<string, number>) {
    const outcome = {
      kind: "free-for-all",
      players: Object.entries(scores).map(([userId, score]) => ({
        userId,
        displayName: userId,
        score,
      })),
    };
    await client.execute({
      sql: `INSERT INTO match_results (date_key, played_at, game_slug, game_title, outcome_json, recorded_by, sort_order)
            VALUES (?, ?, 'azul', 'Azul', ?, ?, 0)`,
      args: [dateKey, `${dateKey}T19:00Z`, JSON.stringify(outcome), ADMIN],
    });
  }

  beforeEach(async () => {
    client = createClient({ url: ":memory:" });
    await client.execute("PRAGMA foreign_keys = ON");
    await runMigrations(client, { logger: QUIET });
    db.current = client;
    await user(ADMIN, "admin");
    await user(ANN);
    await user(BOB);
    for (const d of ["2026-03-06", "2026-03-13", "2026-03-20"]) {
      await night(d);
      await match(d, { [ANN]: 50, [BOB]: 40 });
      await client.execute({
        sql: `INSERT INTO game_requests (date_key, user_id, game_slug, reaction, created_at)
              VALUES (?, ?, 'azul', 'hype', ?)`,
        args: [d, ANN, `${d} 08:05:00`],
      });
    }
  });

  afterEach(async () => {
    await activityWritesSettled();
    client.close();
    db.current = null;
  });

  async function build(end = "2026-12-14") {
    return post(app(ADMIN, "admin"), "/api/admin/wrapped/build", {
      year: 2026,
      end,
      verdicts: false,
    });
  }

  it("keeps a draft from members and serves a published story to its owner only", async () => {
    expect((await build()).status).toBe(200);

    expect((await app(ANN).request("/api/wrapped/2026")).status).toBe(404);
    expect(
      WrappedIndexResponseSchema.parse(await (await app(ANN).request("/api/wrapped")).json()),
    ).toEqual({ editions: [] });

    // The admin can preview any member's draft.
    const preview = await app(ADMIN, "admin").request(`/api/admin/wrapped/2026/preview/${BOB}`);
    expect(preview.status).toBe(200);

    expect((await post(app(ADMIN, "admin"), "/api/admin/wrapped/2026/publish")).status).toBe(200);
    const res = await app(ANN).request("/api/wrapped/2026");
    expect(res.status).toBe(200);
    const { story, lastSlide, finished } = WrappedStoryResponseSchema.parse(await res.json());
    expect(story.userId).toBe(ANN);
    expect(lastSlide).toBe(0);
    expect(finished).toBe(false);
    expect(story.slides.find((s) => s.id === "nights-attended")).toMatchObject({
      headline: "You came to 3 of 3 nights.",
    });
    // A member with no story for the year (the admin played nothing) gets a 404.
    expect((await app(ADMIN, "admin").request("/api/wrapped/2026")).status).toBe(404);
  });

  it("refuses to rebuild a published edition", async () => {
    await build();
    await post(app(ADMIN, "admin"), "/api/admin/wrapped/2026/publish");
    expect((await build()).status).toBe(409);
    await post(app(ADMIN, "admin"), "/api/admin/wrapped/2026/retract");
    expect((await build()).status).toBe(200);
  });

  it("greets once, comes back after Later, and stops when opened", async () => {
    await build();
    const greeting = async (id: string) =>
      AppGreetingResponseSchema.parse(await (await app(id).request("/api/greetings")).json())
        .greeting;
    // Not published yet: nothing.
    expect(await greeting(ANN)).toBeNull();
    await post(app(ADMIN, "admin"), "/api/admin/wrapped/2026/publish");
    expect(await greeting(ANN)).toEqual({ kind: "wrapped", year: 2026 });

    await post(app(ANN), "/api/greetings/ack", { kind: "wrapped", year: 2026, action: "later" });
    expect(await greeting(ANN)).toEqual({ kind: "wrapped", year: 2026 });

    await post(app(ANN), "/api/wrapped/2026/progress", { slide: 4 });
    expect(await greeting(ANN)).toBeNull();
    // Bob still has his.
    expect(await greeting(BOB)).toEqual({ kind: "wrapped", year: 2026 });
  });

  it("stops offering after three Laters", async () => {
    await build();
    await post(app(ADMIN, "admin"), "/api/admin/wrapped/2026/publish");
    for (let i = 0; i < 3; i++) {
      await post(app(BOB), "/api/greetings/ack", { kind: "wrapped", year: 2026, action: "later" });
    }
    const res = await app(BOB).request("/api/greetings");
    expect(AppGreetingResponseSchema.parse(await res.json()).greeting).toBeNull();
    // The story itself is still there.
    expect((await app(BOB).request("/api/wrapped/2026")).status).toBe(200);
  });

  it("only moves progress forward and stamps finished once", async () => {
    await build();
    await post(app(ADMIN, "admin"), "/api/admin/wrapped/2026/publish");
    await post(app(ANN), "/api/wrapped/2026/progress", { slide: 6 });
    await post(app(ANN), "/api/wrapped/2026/progress", { slide: 2, finished: true });
    const body = WrappedStoryResponseSchema.parse(
      await (await app(ANN).request("/api/wrapped/2026")).json(),
    );
    expect(body.lastSlide).toBe(6);
    expect(body.finished).toBe(true);
    expect(
      WrappedIndexResponseSchema.parse(await (await app(ANN).request("/api/wrapped")).json()),
    ).toEqual({ editions: [{ year: 2026, finished: true }] });
  });

  it("keeps a hand-written verdict across rebuilds", async () => {
    await build();
    const set = await post(app(ADMIN, "admin"), `/api/admin/wrapped/2026/verdict/${ANN}`, {
      text: "The queen of Azul.",
    });
    expect(set.status).toBe(200);
    await build();
    const admin = WrappedAdminResponseSchema.parse(
      await (await app(ADMIN, "admin").request("/api/admin/wrapped")).json(),
    );
    expect(admin.members.find((m) => m.userId === ANN)).toMatchObject({
      verdict: "The queen of Azul.",
      verdictEdited: true,
    });
    const preview = await (
      await app(ADMIN, "admin").request(`/api/admin/wrapped/2026/preview/${ANN}`)
    ).json();
    expect(JSON.stringify(preview)).toContain("The queen of Azul.");
  });

  it("rejects a bad build body", async () => {
    const res = await post(app(ADMIN, "admin"), "/api/admin/wrapped/build", {
      year: 2026,
      end: "soon",
    });
    expect(res.status).toBe(400);
  });

  it("adds a cut card back, takes a kept one out, and keeps both across a rebuild", async () => {
    await build();
    const admin = app(ADMIN, "admin");
    const read = async () =>
      WrappedAdminCardsResponseSchema.parse(
        await (await admin.request(`/api/admin/wrapped/2026/cards/${ANN}`)).json(),
      );
    const before = await read();
    expect(before.editable).toBe(true);
    const kept = before.cards.find((c) => c.included && c.slide.chapter !== "intro");
    const cut = before.cards.find((c) => !c.included);
    expect(kept && cut).toBeTruthy();
    if (!kept || !cut) return;

    let res = await post(admin, `/api/admin/wrapped/2026/cards/${ANN}`, {
      id: cut.slide.id,
      on: true,
    });
    expect(res.status).toBe(200);
    res = await post(admin, `/api/admin/wrapped/2026/cards/${ANN}`, {
      id: kept.slide.id,
      on: false,
    });
    const after = WrappedAdminCardsResponseSchema.parse(await res.json());
    const ids = after.story.slides.map((s) => s.id);
    expect(ids).toContain(cut.slide.id);
    expect(ids).not.toContain(kept.slide.id);

    await build();
    const rebuilt = (await read()).story.slides.map((s) => s.id);
    expect(rebuilt).toContain(cut.slide.id);
    expect(rebuilt).not.toContain(kept.slide.id);

    const members = WrappedAdminResponseSchema.parse(
      await (await admin.request("/api/admin/wrapped")).json(),
    ).members.find((m) => m.userId === ANN);
    expect(members).toMatchObject({ cardsAdded: 1, cardsRemoved: 1 });

    // A card the story can't tell is refused; a published edition is frozen.
    expect(
      (await post(admin, `/api/admin/wrapped/2026/cards/${ANN}`, { id: "nope", on: true })).status,
    ).toBe(400);
    await post(admin, "/api/admin/wrapped/2026/publish");
    expect((await read()).editable).toBe(false);
    expect(
      (await post(admin, `/api/admin/wrapped/2026/cards/${ANN}`, { id: cut.slide.id, on: false }))
        .status,
    ).toBe(409);
  });
});
