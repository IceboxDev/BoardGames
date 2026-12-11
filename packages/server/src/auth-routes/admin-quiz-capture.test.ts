// Quiz Capture: the real migration chain on in-memory libsql, the real routes behind an auth stub, and the
// music pipeline end to end on a fake Gemini that answers from the audio itself (no network, no key).
import { createHash } from "node:crypto";
import { CaptureRoundsResponseSchema, MusicAcceptResponseSchema } from "@boardgames/core/protocol";
import { type Client, createClient } from "@libsql/client";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../auth/types.ts";
import { GeminiClient } from "../lib/quiz-capture/gemini.ts";
import { runMigrations } from "../migrations/migrator.ts";

const db = vi.hoisted(() => ({ current: null as Client | null }));
vi.mock("../db.ts", () => ({
  getDb: () => db.current,
  getDbConnectionConfig: () => ({ url: ":memory:", authToken: undefined }),
}));

const { adminQuizCaptureRoutes } = await import("./admin-quiz-capture.ts");
const { reveal, segmentRecording, wavBuffer } = await import("../lib/quiz-capture/music.ts");

const ADMIN = "admin-1";
const OTHER = "admin-2";
const QUIET = { info() {}, warn() {} };
const NIGHT = "2026-11-23";

function app(userId = ADMIN) {
  const a = new Hono<AppEnv>();
  a.use("*", async (c, next) => {
    c.set("user", { id: userId, role: "admin" } as AppEnv["Variables"]["user"]);
    await next();
  });
  a.route("/api/admin", adminQuizCaptureRoutes);
  return a;
}
const send = (method: string, path: string, body?: unknown, userId = ADMIN) =>
  app(userId).request(`/api/admin/quiz-capture${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  await client.execute("PRAGMA foreign_keys = ON");
  await runMigrations(client, { logger: QUIET });
  db.current = client;
  for (const id of [ADMIN, OTHER])
    await client.execute({
      sql: `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role) VALUES (?, ?, ?, 0, '2020-01-01', '2020-01-01', 'admin')`,
      args: [id, id, `${id}@example.com`],
    });
});

describe("rounds", () => {
  it("saves and lists a round per admin", async () => {
    const slot = { text: "Who is the current mayor of Munich?", src: "audio" };
    const res = await send("POST", "/rounds", {
      night: NIGHT,
      round: 2,
      kind: "quiz",
      slots: [slot, null],
      startedAt: 1,
      endedAt: 2,
    });
    expect(res.status).toBe(200);
    const mine = CaptureRoundsResponseSchema.parse(
      await (await send("GET", `/rounds?night=${NIGHT}`)).json(),
    );
    expect(mine.rounds).toHaveLength(1);
    expect(mine.rounds[0]?.slots[0]?.text).toBe(slot.text);
    const theirs = CaptureRoundsResponseSchema.parse(
      await (await send("GET", `/rounds?night=${NIGHT}`, undefined, OTHER)).json(),
    );
    expect(theirs.rounds).toHaveLength(0);
  });

  it("saves the round's category with where it came from, and keeps it on a later save without one", async () => {
    const base = { night: NIGHT, round: 4, kind: "quiz", slots: [], startedAt: 1, endedAt: 2 };
    await send("POST", "/rounds", { ...base, category: "Geography", categorySource: "host" });
    await send("POST", "/rounds", base);
    const { rounds } = CaptureRoundsResponseSchema.parse(
      await (await send("GET", `/rounds?night=${NIGHT}`)).json(),
    );
    expect(rounds.find((r) => r.round === 4)).toMatchObject({
      category: "Geography",
      categorySource: "host",
    });
  });

  it("rejects a malformed round", async () => {
    const res = await send("POST", "/rounds", {
      night: "23.11.",
      round: 2,
      kind: "quiz",
      slots: [],
      startedAt: null,
      endedAt: null,
    });
    expect(res.status).toBe(400);
  });

  it("answers 503 for model routes when no key is configured", async () => {
    vi.stubEnv("QUIZ_CAPTURE_GEMINI_KEY", "");
    const res = await send("POST", "/detect", {
      round: 1,
      n: 6,
      a: "[3s] Question one.",
      known: [],
    });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { code: string }).code).toBe("GEMINI_CONFIG");
    vi.unstubAllEnvs();
  });

  it("takes a recording in chunks; a cut or reveal of a missing upload is 410 UPLOAD_GONE", async () => {
    const wav = Buffer.from("RIFF0000WAVEfmt the music round, in two chunks");
    const sha256 = createHash("sha256").update(wav).digest("hex");
    const start = await send("POST", "/music/upload/start", {
      bytes: wav.length,
      chunks: 2,
      sha256,
    });
    expect(start.status).toBe(200);
    const { upload } = (await start.json()) as { upload: string };
    const half = Math.ceil(wav.length / 2);
    const first = await send("POST", "/music/upload/chunk", {
      upload,
      index: 0,
      data: wav.subarray(0, half).toString("base64"),
    });
    expect(await first.json()).toEqual({ received: 1, of: 2, complete: false });
    const second = await send("POST", "/music/upload/chunk", {
      upload,
      index: 1,
      data: wav.subarray(half).toString("base64"),
    });
    expect(((await second.json()) as { complete: boolean }).complete).toBe(true);
    // Another admin cannot see it.
    const theirs = await send(
      "POST",
      "/music/upload/chunk",
      { upload, index: 0, data: "AAAA" },
      OTHER,
    );
    expect(theirs.status).toBe(410);
    const gone = await send("POST", "/music/segment", {
      night: NIGHT,
      round: 7,
      n: 12,
      upload: "up-0000000000000000",
    });
    expect(gone.status).toBe(410);
    expect(((await gone.json()) as { code: string }).code).toBe("UPLOAD_GONE");
    const reveal = await send("POST", "/music/reveal", {
      seg: "nope",
      upload: "up-0000000000000000",
    });
    expect(reveal.status).toBe(410);
  });

  it("an unknown job is a 404", async () => {
    expect((await send("GET", "/music/job?id=nope")).status).toBe(404);
  });
});

// ── The music pipeline on a fake Gemini ──────────────────────────────────
const RATE = 8000;
const SONGS: Record<number, { title: string; artist: string; lyrics: string }> = {
  1: {
    title: "Jolene",
    artist: "Dolly Parton",
    lyrics: "jolene jolene jolene jolene I'm begging of you please don't take my man",
  },
  2: {
    title: "Dreams",
    artist: "Fleetwood Mac",
    lyrics: "thunder only happens when it's raining players only love you when they're playing",
  },
};
/** song 1, song 2, song 1, song 2 — 10 s each at amplitude 1000 × song, 2 s of silence between. */
function recording(): Buffer {
  const parts: number[] = [];
  for (const song of [1, 2, 1, 2]) {
    for (let i = 0; i < 10 * RATE; i++) parts.push(song * 1000 * (i % 2 ? 1 : -1));
    for (let i = 0; i < 2 * RATE; i++) parts.push(0);
  }
  return wavBuffer(Int16Array.from(parts), RATE);
}
const songOfWav = (b64: string) => {
  const pcm = Buffer.from(b64, "base64").subarray(44);
  let peak = 0;
  for (let i = 0; i + 1 < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
  return Math.round(peak / 1000);
};
const reply = (text: string, searched = false) => ({
  candidates: [
    {
      content: { parts: [{ text }] },
      finishReason: "STOP",
      ...(searched
        ? {
            groundingMetadata: {
              webSearchQueries: ["q"],
              groundingChunks: [
                { web: { uri: "https://lyrics.example/x", title: "lyrics.example" } },
              ],
            },
          }
        : {}),
    },
  ],
});

function fakeGemini(log: string[]) {
  return new GeminiClient({
    fetch: (async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        contents: { parts: { text?: string; inlineData?: { data: string } }[] }[];
      };
      const parts = body.contents[0]?.parts ?? [];
      const text = parts.map((p) => p.text ?? "").join("");
      const pro = url.includes("pro");
      let out: unknown;
      if (text.includes("List EVERY clip")) {
        log.push("S1");
        out = reply(
          JSON.stringify({ clips: [0, 12, 24, 36].map((s) => ({ start: s, end: s + 10 })) }),
        );
      } else if (text.includes("Write down ONLY what is sung")) {
        log.push("R1");
        const song = songOfWav(parts.find((p) => p.inlineData)?.inlineData?.data ?? "");
        out = reply(
          JSON.stringify({
            lyrics: SONGS[song]?.lyrics ?? "",
            vocals: "solo",
            sound: "pop",
            songChanges: false,
          }),
        );
      } else if (text.includes("Which of these songs")) {
        log.push("R6");
        const i = text.includes("1) Dreams") ? 1 : 2;
        out = reply(`Checked.\n\`\`\`json\n{"choice": ${i}}\n\`\`\``, true);
      } else if (text.includes("lyrics page")) {
        const song = text.includes("thunder") ? 2 : 1;
        // Flash (per take) gets song 2 wrong from memory; Pro (per slot) searches and gets it right.
        const s = !pro && song === 2 ? { title: "Rhiannon", artist: "Fleetwood Mac" } : SONGS[song];
        log.push(pro ? "R5-slot" : "R5-take");
        out = reply(
          `\`\`\`json\n${JSON.stringify({ title: s?.title, artist: s?.artist })}\n\`\`\``,
          pro,
        );
      } else out = { error: { message: "unexpected call" } };
      return new Response(JSON.stringify(out), { status: "error" in (out as object) ? 400 : 200 });
    }) as typeof fetch,
    sleep: async () => {},
    now: () => Date.now(),
    apiBase: "http://fake/models",
    key: () => "k",
    concurrency: 4,
    log: () => {},
  });
}

describe("music pipeline (fake Gemini)", () => {
  it("cuts, reveals, accepts — and never overwrites a confirmed song", async () => {
    const client = fakeGemini([]);
    const log: string[] = [];
    const gem = fakeGemini(log);
    const wav = recording();
    const seg = await segmentRecording(
      db.current as Client,
      ADMIN,
      { night: NIGHT, round: 7, n: 2, wav },
      client,
    );
    expect(seg.clips.map((c) => c.takes)).toEqual([2, 2]);

    const progress: string[] = [];
    const rec = await reveal(
      db.current as Client,
      ADMIN,
      { seg: seg.seg, wav, samples: 2 },
      {
        signal: new AbortController().signal,
        onProgress: (p) => progress.push(p.stage),
        client: gem,
      },
    );
    expect(rec.answers.map((a) => `${a.title} — ${a.artist}`)).toEqual([
      "Jolene — Dolly Parton",
      "Dreams — Fleetwood Mac",
    ]);
    expect(rec.answers[0]?.unanimous).toBe(true);
    expect(rec.answers[1]?.searchedVotes).toBeGreaterThan(0);
    expect(rec.answers[1]?.sources?.[0]?.uri).toBe("https://lyrics.example/x");
    expect(log.filter((x) => x === "R1")).toHaveLength(8);
    expect(log.filter((x) => x === "R6")).toHaveLength(1);
    expect(new Set(progress)).toEqual(new Set(["listening", "identifying clips", "naming songs"]));

    // A second reveal reuses the cached hearings.
    log.length = 0;
    await reveal(
      db.current as Client,
      ADMIN,
      { seg: seg.seg, wav, samples: 2 },
      { signal: new AbortController().signal, onProgress: () => {}, client: gem },
    );
    expect(log.filter((x) => x === "R1")).toHaveLength(0);

    // Your correction, then Save answers: the correction stays.
    const confirm = await send("POST", "/music/confirm", {
      night: NIGHT,
      round: 7,
      n: 2,
      text: "Dreams — Fleetwood Mac (live)",
    });
    expect(confirm.status).toBe(200);
    const accept = MusicAcceptResponseSchema.parse(
      await (await send("POST", "/music/accept", { night: NIGHT, round: 7, run: rec.id })).json(),
    );
    expect(accept.kept).toEqual([2]);
    expect(accept.slots[0]?.text).toBe("Jolene — Dolly Parton");
    expect(accept.slots[1]).toMatchObject({
      text: "Dreams — Fleetwood Mac (live)",
      confirmed: true,
    });

    // A different recording is refused; another admin cannot use this segment.
    await expect(
      reveal(
        db.current as Client,
        ADMIN,
        { seg: seg.seg, wav: wavBuffer(new Int16Array(100), RATE), samples: 1 },
        { signal: new AbortController().signal, onProgress: () => {}, client: gem },
      ),
    ).rejects.toThrow(/not the one that was cut/);
    await expect(
      reveal(
        db.current as Client,
        OTHER,
        { seg: seg.seg, wav, samples: 1 },
        { signal: new AbortController().signal, onProgress: () => {}, client: gem },
      ),
    ).rejects.toThrow(/no such segment/);
    // Another admin cannot accept this run.
    expect(
      (await send("POST", "/music/accept", { night: NIGHT, round: 7, run: rec.id }, OTHER)).status,
    ).toBe(400);
  });
});
