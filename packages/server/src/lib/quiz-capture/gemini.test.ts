// The Quiz Capture Gemini client against a scripted fake: no network, no key, no real time.
import { describe, expect, it } from "vitest";
import {
  classifyHttpError,
  GeminiClient,
  GeminiError,
  msUntilPacificMidnight,
  parseStrictJson,
} from "./gemini.ts";

type Reply =
  | { status?: number; json: unknown }
  | "timeout"
  | "network"
  | ((body: Record<string, unknown>) => Promise<{ status?: number; json: unknown }>);

function fake(script: Reply[], concurrency = 8) {
  const seen: Record<string, unknown>[] = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  let clock = 1_000_000;
  const client = new GeminiClient({
    fetch: (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      seen.push(body);
      const step = script.shift() ?? {
        status: 500,
        json: { error: { message: "script ran out" } },
      };
      if (step === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
      if (step === "network") throw new Error("socket hang up");
      const r = typeof step === "function" ? await step(body) : step;
      clock += 5;
      return new Response(JSON.stringify(r.json), {
        status: r.status ?? 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => clock,
    apiBase: "http://fake/models",
    key: () => "test-key",
    concurrency,
    log: (l) => logs.push(l),
  });
  return { client, seen, sleeps, logs };
}
const ok = (text: string, extra: Record<string, unknown> = {}) => ({
  json: {
    candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP", ...extra }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
  },
});
const quota = (quotaId: string, retryDelay?: string) => ({
  status: 429,
  json: {
    error: {
      status: "RESOURCE_EXHAUSTED",
      message: "You exceeded your current quota",
      details: [
        {
          "@type": "type.googleapis.com/google.rpc.QuotaFailure",
          violations: [{ quotaId, quotaMetric: "generativelanguage.googleapis.com/x" }],
        },
        ...(retryDelay
          ? [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay }]
          : []),
      ],
    },
  },
});
const schema = { type: "object", properties: { x: { type: "integer" } }, required: ["x"] };

describe("GeminiClient", () => {
  it("parses a schema answer and keeps no prompt text in the ledger", async () => {
    const { client, seen } = fake([ok('{"x": 3}')]);
    const r = await client.call({
      model: "m",
      parts: [{ text: "friends talking" }],
      schema,
      run: "r1",
      label: "T",
    });
    expect(r.data).toEqual({ x: 3 });
    expect(seen[0]?.store).toBe(false);
    expect(JSON.stringify(client.ledgerRecords())).not.toContain("friends");
    expect(client.usageOf("r1")?.byModel.m?.promptTokens).toBe(10);
  });

  it("retries a 503 and a timeout, never a 400", async () => {
    const a = fake([{ status: 503, json: { error: { message: "overloaded" } } }, ok('{"x": 1}')]);
    expect((await a.client.call({ model: "m", parts: [], schema })).data).toEqual({ x: 1 });
    const b = fake(["timeout", ok('{"x": 2}')]);
    expect((await b.client.call({ model: "m", parts: [], schema })).data).toEqual({ x: 2 });
    const c = fake([{ status: 400, json: { error: { message: "bad" } } }, ok('{"x": 1}')]);
    await expect(c.client.call({ model: "m", parts: [], schema })).rejects.toMatchObject({
      kind: "client",
    });
    expect(c.seen).toHaveLength(1);
  });

  it("a per-minute 429 waits for RetryInfo and never turns search off", async () => {
    const { client, seen, sleeps } = fake([
      quota("GenerateRequestsPerMinutePerProjectPerModel", "0.05s"),
      ok('{"title":"a","artist":"b"}', { groundingMetadata: { webSearchQueries: ["q"] } }),
    ]);
    const r = await client.call({ model: "m", parts: [], search: true, schema });
    expect(r.searched).toBe(true);
    expect(sleeps).toEqual([50]);
    expect(client.searchOk()).toBe(true);
    expect(seen[1]?.tools).toBeDefined();
  });

  it("a daily search quota turns search off until midnight Pacific and retries without the tool", async () => {
    const { client, seen } = fake([
      quota("SearchGroundingRequestsPerDayPerProject"),
      ok('{"x": 2}'),
    ]);
    const r = await client.call({ model: "m", parts: [], search: true, schema, attempts: 1 });
    expect(r.data).toEqual({ x: 2 });
    expect(r.groundingOffered).toBe(false);
    expect(seen[0]?.tools).toBeDefined();
    expect(seen[1]?.tools).toBeUndefined();
    expect(
      (seen[1]?.generationConfig as { responseSchema?: unknown }).responseSchema,
    ).toBeDefined();
    expect(client.searchOk()).toBe(false);
  });

  it("does not retry a generic daily quota", async () => {
    const { client, seen } = fake([
      quota("GenerateRequestsPerDayPerProjectPerModel"),
      ok('{"x": 1}'),
    ]);
    await expect(client.call({ model: "m", parts: [], schema })).rejects.toMatchObject({
      kind: "daily",
    });
    expect(seen).toHaveLength(1);
  });

  it("five unclassified 429s on searched calls turn search off", async () => {
    const bare = { status: 429, json: { error: { message: "Resource exhausted" } } };
    const { client } = fake([bare, bare, bare, bare, bare]);
    for (let i = 0; i < 5; i++)
      await expect(
        client.call({ model: "m", parts: [], search: true, attempts: 1 }),
      ).rejects.toBeInstanceOf(GeminiError);
    expect(client.searchOk()).toBe(false);
  });

  it("types a blocked answer and does not retry it", async () => {
    const { client, seen } = fake([
      { json: { candidates: [{ content: { parts: [] }, finishReason: "RECITATION" }] } },
      ok('{"x":1}'),
    ]);
    await expect(client.call({ model: "m", parts: [], schema })).rejects.toMatchObject({
      kind: "blocked",
      finishReason: "RECITATION",
    });
    expect(seen).toHaveLength(1);
  });

  it("a searched answer is one JSON object; prose around it is retried; a closing fence is fine", async () => {
    const { client, seen } = fake([
      ok('The song is {"title":"Dreams","artist":"Fleetwood Mac"} I think.'),
      ok(
        'I found it on a lyrics page.\n```json\n{"title":"Dreams","artist":"Fleetwood Mac"}\n```',
        {
          groundingMetadata: {
            groundingChunks: [{ web: { uri: "https://x", title: "lyrics.example" } }],
          },
        },
      ),
    ]);
    const r = await client.call<{ title: string }>({ model: "m", parts: [], search: true });
    expect(seen).toHaveLength(2);
    expect(r.data.title).toBe("Dreams");
    expect(r.sources).toEqual([{ title: "lyrics.example", uri: "https://x" }]);
  });

  it("retries a failed validation once, then reports it", async () => {
    const { client, seen } = fake([ok('{"x": 99}'), ok('{"x": 98}'), ok('{"x": 1}')]);
    const validate = (d: unknown) => {
      if ((d as { x: number }).x > 10) throw new Error("x too big");
      return d;
    };
    await expect(
      client.call({ model: "m", parts: [], schema, validate, attempts: 3 }),
    ).rejects.toMatchObject({ kind: "invalid" });
    expect(seen).toHaveLength(2);
  });

  it("never runs more than its concurrency at once, and a cancelled queue empties", async () => {
    const gates: (() => void)[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const held = () => async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise<void>((r) => gates.push(r));
      inFlight--;
      return ok('{"x":1}');
    };
    const { client } = fake([held(), held(), held(), held()], 2);
    const ac = new AbortController();
    const calls = [1, 2, 3, 4].map(() =>
      client.call({ model: "m", parts: [], schema, signal: ac.signal }),
    );
    expect(client.pool()).toMatchObject({ active: 2, waiting: 2 });
    while (gates.length < 2) await new Promise((r) => setImmediate(r));
    ac.abort();
    for (const g of gates.splice(0)) g();
    const res = await Promise.allSettled(calls);
    expect(maxInFlight).toBe(2);
    expect(res.filter((r) => r.status === "rejected")).toHaveLength(2);
    expect(client.pool().active).toBe(0);
  });

  it("refuses to run without a key", async () => {
    const c = new GeminiClient({
      fetch: fetch,
      sleep: async () => {},
      now: () => 0,
      apiBase: "x",
      key: () => {
        throw new Error("QUIZ_CAPTURE_GEMINI_KEY is not set");
      },
      concurrency: 1,
      log: () => {},
    });
    await expect(c.call({ model: "m", parts: [] })).rejects.toMatchObject({ kind: "config" });
  });
});

describe("helpers", () => {
  it("strict JSON: one object, or a fence that ends the answer", () => {
    expect(() => parseStrictJson('{"a":1} {"b":2}')).toThrow();
    expect(() => parseStrictJson("no idea")).toThrow();
    expect(() => parseStrictJson('```json\n{"a":2}\n```\nThat is my answer.')).toThrow();
    expect(parseStrictJson('I searched.\n```json\n{"a":2}\n```')).toEqual({ a: 2 });
  });
  it("classifies quota errors", () => {
    expect(classifyHttpError(429, quota("SearchGroundingRequestsPerDayPerProject").json).kind).toBe(
      "grounding-daily",
    );
    expect(classifyHttpError(503, {}).kind).toBe("server");
  });
  it("midnight Pacific is within a day", () => {
    const ms = msUntilPacificMidnight(new Date("2026-11-30T12:00:00Z"));
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(24 * 3600_000);
  });
});
