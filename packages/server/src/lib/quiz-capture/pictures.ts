// Quiz Capture, picture rounds. The table answers on paper; afterwards the phone photographs the sheet and
// this job:
//   1. reads the sheet (Gemini Pro, vision): what the paper asks for, where each picture is, and the table's
//      handwritten answer under it — readable, unreadable or empty;
//   2. cuts each picture out of the photo (sharp);
//   3. identifies each picture against the task (Gemini Pro);
//   4. finds it online: Cloud Vision web detection (a reverse image search: exact → partial → visually
//      similar images, and the pages showing them) when credentials exist, otherwise a Gemini web search for
//      what was identified (marked "search": a page about the subject, not an image match);
//   5. saves the round (migration 0076).
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PictureItem, PictureJob, PictureRound } from "@boardgames/core/protocol";
import type { Client } from "@libsql/client";
import sharp from "sharp";
import { type GeminiClient, GeminiError, geminiClient } from "./gemini.ts";

export const PICTURE_MODELS = {
  sheet: "gemini-3.1-pro-preview",
  identify: "gemini-3.1-pro-preview",
  search: "gemini-3.1-pro-preview",
};
const newId = () =>
  `${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}-${randomBytes(3).toString("hex")}`;
const errText = (e: unknown) =>
  (e instanceof GeminiError ? `${e.kind}: ${e.message}` : String((e as Error)?.message ?? e)).slice(
    0,
    200,
  );

// ── 1. The sheet ─────────────────────────────────────────────────────────
interface SheetItem {
  n: number;
  box: [number, number, number, number]; // ymin, xmin, ymax, xmax on 0–1000
  answer: string;
  answerStatus: "readable" | "unreadable" | "empty";
}
const SHEET_SCHEMA = {
  type: "object",
  properties: {
    task: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          n: { type: "integer" },
          box_2d: { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4 },
          answer: { type: "string" },
          answerStatus: { type: "string", enum: ["readable", "unreadable", "empty"] },
        },
        required: ["n", "box_2d", "answer", "answerStatus"],
      },
    },
  },
  required: ["task", "items"],
};
export function checkSheet(d: unknown): { task: string | null; items: SheetItem[] } {
  const o = d as { task?: unknown; items?: unknown } | null;
  if (!o || !Array.isArray(o.items)) throw new Error("items missing");
  const items: SheetItem[] = [];
  for (const raw of o.items as Record<string, unknown>[]) {
    const b = raw?.box_2d;
    if (
      !Array.isArray(b) ||
      b.length !== 4 ||
      !b.every((v) => typeof v === "number" && v >= 0 && v <= 1000)
    )
      continue;
    const [ymin, xmin, ymax, xmax] = b as number[];
    if (!(ymax > ymin + 10 && xmax > xmin + 10)) continue;
    const status =
      raw.answerStatus === "readable" || raw.answerStatus === "unreadable"
        ? raw.answerStatus
        : "empty";
    const answer = typeof raw.answer === "string" ? raw.answer.trim().slice(0, 200) : "";
    items.push({
      n: typeof raw.n === "number" ? raw.n : items.length + 1,
      box: [ymin, xmin, ymax, xmax] as SheetItem["box"],
      answer: status === "readable" ? answer : "",
      answerStatus: status === "readable" && !answer ? "empty" : status,
    });
  }
  if (!items.length) throw new Error("no pictures found on the sheet");
  // Numbered as printed when the sheet numbers them; otherwise reading order (rows top to bottom).
  items.sort((a, b) => a.n - b.n || a.box[0] - b.box[0] || a.box[1] - b.box[1]);
  return {
    task: typeof o.task === "string" && o.task.trim() ? o.task.trim().slice(0, 300) : null,
    items,
  };
}

/** Rows and columns of the printed grid, from the pictures' boxes: a new row starts where a box's centre
 *  is lower than the row's by more than half a typical picture height; columns are left-to-right order. */
export function gridOf(boxes: [number, number, number, number][]): { row: number; col: number }[] {
  const heights = boxes.map(([ymin, , ymax]) => ymax - ymin).sort((a, b) => a - b);
  const typical = heights[Math.floor(heights.length / 2)] ?? 100;
  const order = boxes
    .map((b, i) => ({ i, y: (b[0] + b[2]) / 2, x: (b[1] + b[3]) / 2 }))
    .sort((a, b) => a.y - b.y);
  const rows: { i: number; y: number; x: number }[][] = [];
  for (const p of order) {
    const row = rows.at(-1);
    if (row && Math.abs(p.y - row.reduce((s, q) => s + q.y, 0) / row.length) < typical / 2)
      row.push(p);
    else rows.push([p]);
  }
  const out: { row: number; col: number }[] = Array(boxes.length);
  rows.forEach((row, r) => {
    row.sort((a, b) => a.x - b.x);
    row.forEach((p, c) => {
      out[p.i] = { row: r, col: c };
    });
  });
  return out;
}

// ── 4a. Cloud Vision web detection ───────────────────────────────────────
// Credentials, in order: QUIZ_CAPTURE_VISION_KEY (a Google Cloud API key allowed to call Vision), or the
// machine's application-default credentials (a user's `gcloud auth application-default login`: the refresh
// token is exchanged for an access token here, without a Google auth library).
let adcToken: { token: string; until: number } | null = null;
async function visionAuth(): Promise<{ query: string; headers: Record<string, string> } | null> {
  const key = process.env.QUIZ_CAPTURE_VISION_KEY;
  if (key) return { query: `?key=${encodeURIComponent(key)}`, headers: {} };
  let creds: {
    client_id?: string;
    client_secret?: string;
    refresh_token?: string;
    quota_project_id?: string;
    type?: string;
  };
  try {
    const file =
      process.env.GOOGLE_APPLICATION_CREDENTIALS ??
      join(homedir(), ".config/gcloud/application_default_credentials.json");
    creds = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
  if (creds.type !== "authorized_user" || !creds.refresh_token) return null;
  const project = process.env.QUIZ_CAPTURE_VISION_PROJECT ?? creds.quota_project_id ?? "allude-dev";
  if (!adcToken || Date.now() > adcToken.until) {
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: creds.client_id ?? "",
        client_secret: creds.client_secret ?? "",
        refresh_token: creds.refresh_token,
      }),
    });
    const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
    if (!r.ok || !j.access_token) return null;
    adcToken = { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 120) * 1000 };
  }
  return {
    query: "",
    headers: { authorization: `Bearer ${adcToken.token}`, "x-goog-user-project": project },
  };
}
interface WebDetection {
  fullMatchingImages?: { url?: string }[];
  partialMatchingImages?: { url?: string }[];
  visuallySimilarImages?: { url?: string }[];
  pagesWithMatchingImages?: {
    url?: string;
    pageTitle?: string;
    fullMatchingImages?: { url?: string }[];
  }[];
  bestGuessLabels?: { label?: string }[];
}
export function matchesFromWeb(w: WebDetection): {
  matches: PictureItem["matches"];
  bestGuess: string | null;
} {
  const page = w.pagesWithMatchingImages?.[0];
  const clean = (t?: string) => (t ? t.replace(/<[^>]+>/g, "").slice(0, 160) : null);
  const matches: PictureItem["matches"] = [];
  for (const m of (w.fullMatchingImages ?? []).slice(0, 3))
    if (m.url)
      matches.push({
        kind: "exact",
        imageUrl: m.url,
        pageUrl: page?.url ?? null,
        pageTitle: clean(page?.pageTitle),
      });
  if (!matches.length)
    for (const m of (w.partialMatchingImages ?? []).slice(0, 2))
      if (m.url)
        matches.push({
          kind: "partial",
          imageUrl: m.url,
          pageUrl: page?.url ?? null,
          pageTitle: clean(page?.pageTitle),
        });
  if (!matches.length)
    for (const m of (w.visuallySimilarImages ?? []).slice(0, 3))
      if (m.url) matches.push({ kind: "similar", imageUrl: m.url, pageUrl: null, pageTitle: null });
  for (const p of (w.pagesWithMatchingImages ?? []).slice(matches.length ? 1 : 0, 3))
    if (p.url)
      matches.push({
        kind: matches.some((x) => x.kind === "exact") ? "exact" : "partial",
        imageUrl: p.fullMatchingImages?.[0]?.url ?? null,
        pageUrl: p.url,
        pageTitle: clean(p.pageTitle),
      });
  return { matches: matches.slice(0, 5), bestGuess: w.bestGuessLabels?.[0]?.label ?? null };
}
async function webDetect(
  jpeg: Buffer,
): Promise<{ matches: PictureItem["matches"]; bestGuess: string | null } | null> {
  const auth = await visionAuth();
  if (!auth) return null;
  const r = await fetch(`https://vision.googleapis.com/v1/images:annotate${auth.query}`, {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: { "content-type": "application/json", ...auth.headers },
    body: JSON.stringify({
      requests: [
        {
          image: { content: jpeg.toString("base64") },
          features: [{ type: "WEB_DETECTION", maxResults: 10 }],
        },
      ],
    }),
  });
  const j = (await r.json().catch(() => ({}))) as {
    responses?: { webDetection?: WebDetection; error?: { message?: string } }[];
    error?: { message?: string };
  };
  const res = j.responses?.[0];
  if (!r.ok || res?.error)
    throw new Error(`vision: ${(j.error ?? res?.error)?.message ?? r.status}`);
  return matchesFromWeb(res?.webDetection ?? {});
}

// ── The job ──────────────────────────────────────────────────────────────
async function identify(client: GeminiClient, crop: Buffer, task: string | null, run: string) {
  return client.call<{ shows: string; identified: string }>({
    model: PICTURE_MODELS.identify,
    run,
    label: "PIC-ID",
    timeoutMs: 90000,
    attempts: 2,
    schema: {
      type: "object",
      properties: { shows: { type: "string" }, identified: { type: "string" } },
      required: ["shows", "identified"],
    },
    validate: (d) => {
      const o = (d ?? {}) as { shows?: unknown; identified?: unknown };
      return {
        shows: String(o.shows ?? "").slice(0, 300),
        identified: String(o.identified ?? "").slice(0, 200),
      };
    },
    parts: [
      {
        text:
          `A picture cut from a pub quiz picture-round sheet.${task ? ` The sheet asks: "${task}".` : ""}\n` +
          "shows = what the picture shows, in one short sentence (who or what, the setting, anything notable). " +
          "identified = the answer the sheet asks for (a name, a place, a title…), or an empty string if you cannot tell. Never invent one.",
      },
      { inlineData: { mimeType: "image/jpeg", data: crop.toString("base64") } },
    ],
  });
}
async function searchSimilar(
  client: GeminiClient,
  what: string,
  run: string,
): Promise<PictureItem["matches"]> {
  const r = await client.call<{ found: string }>({
    model: PICTURE_MODELS.search,
    run,
    label: "PIC-SEARCH",
    timeoutMs: 60000,
    attempts: 1,
    search: true,
    schema: { type: "object", properties: { found: { type: "string" } }, required: ["found"] },
    validate: (d) => ({ found: String((d as { found?: unknown } | null)?.found ?? "") }),
    parts: [
      {
        text:
          `Search Google for a well-known photo of: ${what}. Name the page that shows it.\n` +
          'End your answer with ONE JSON object in a ```json block: {"found": "<page title>"}',
      },
    ],
  });
  return r.sources
    .slice(0, 3)
    .map((s) => ({ kind: "search" as const, imageUrl: null, pageUrl: s.uri, pageTitle: s.title }));
}
/** The model searches only some of the time (Pro ≈ 40 %, measured 2026-11-30): ask up to twice. */
async function searchSimilarTwice(
  client: GeminiClient,
  what: string,
  run: string,
): Promise<PictureItem["matches"]> {
  const first = await searchSimilar(client, what, run);
  return first.length ? first : searchSimilar(client, what, run);
}

interface Job {
  id: string;
  userId: string;
  status: PictureJob["status"];
  progress: PictureJob["progress"];
  error: string | null;
  result?: PictureRound;
  startedAt: number;
}
const jobs = new Map<string, Job>();
export const pictureJobView = (j: Job): PictureJob => ({
  id: j.id,
  status: j.status,
  progress: j.progress,
  error: j.error,
  ...(j.result ? { result: j.result } : {}),
});
export function getPictureJob(userId: string, id: string): Job | null {
  const j = jobs.get(id);
  return j && j.userId === userId ? j : null;
}

export async function analysePictureRound(
  db: Client,
  userId: string,
  req: { night: string; afterRound: number; image: Buffer },
  onProgress: (p: PictureJob["progress"]) => void,
  client: GeminiClient = geminiClient(),
): Promise<PictureRound> {
  const run = `pictures-${newId()}`;
  // The photo, upright and at a size the models read well.
  const photo = await sharp(req.image)
    .rotate()
    .resize({ width: 3000, height: 3000, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer();
  const { width = 0, height = 0 } = await sharp(photo).metadata();
  onProgress({ stage: "reading the sheet", done: 0, total: 1 });
  const sheet = await client.call({
    model: PICTURE_MODELS.sheet,
    run,
    label: "PIC-SHEET",
    timeoutMs: 150000,
    attempts: 2,
    schema: SHEET_SCHEMA,
    validate: checkSheet,
    parts: [
      {
        text:
          "A photo of an answered pub quiz PICTURE ROUND sheet: printed pictures (usually 12), each with a space where the team handwrote its answer.\n" +
          'task = what the sheet asks you to identify, as printed (e.g. "Name the celebrities", "Which country is this flag from?").\n' +
          "items = one per printed picture: n = its printed number (or its position, rows top to bottom, left to right); box_2d = [ymin, xmin, ymax, xmax] of the PICTURE ONLY (not the answer line), on a 0–1000 scale; " +
          "answer = the team's handwritten answer for it, copied exactly as written; answerStatus = readable, unreadable (something is written but you cannot read it) or empty (nothing written).",
      },
      { inlineData: { mimeType: "image/jpeg", data: photo.toString("base64") } },
    ],
  });
  const { task, items } = sheet.data;
  const grid = gridOf(items.map((x) => x.box));
  const total = items.length;
  let done = 0;
  let usedVision = true;
  onProgress({ stage: "identifying the pictures", done: 0, total });
  const out: PictureItem[] = await Promise.all(
    items.map(async (it, idx): Promise<PictureItem> => {
      const [ymin, xmin, ymax, xmax] = it.box;
      const pad = 0.012;
      const left = Math.max(0, Math.floor((xmin / 1000 - pad) * width));
      const top = Math.max(0, Math.floor((ymin / 1000 - pad) * height));
      const w = Math.min(width - left, Math.ceil(((xmax - xmin) / 1000 + 2 * pad) * width));
      const h = Math.min(height - top, Math.ceil(((ymax - ymin) / 1000 + 2 * pad) * height));
      const errors: string[] = [];
      const crop = await sharp(photo)
        .extract({ left, top, width: Math.max(8, w), height: Math.max(8, h) })
        .jpeg({ quality: 88 })
        .toBuffer();
      const thumb = await sharp(crop)
        .resize({ width: 480, height: 480, fit: "inside" })
        .jpeg({ quality: 80 })
        .toBuffer();
      let shows = "";
      let identified: string | null = null;
      try {
        const id = await identify(client, crop, task, run);
        shows = id.data.shows;
        identified = id.data.identified.trim() || null;
      } catch (e) {
        errors.push(`identify: ${errText(e)}`);
      }
      let matches: PictureItem["matches"] = [];
      let bestGuess: string | null = null;
      try {
        const web = await webDetect(crop);
        if (web) ({ matches, bestGuess } = web);
        else usedVision = false;
      } catch (e) {
        usedVision = false;
        errors.push(errText(e));
      }
      if (!matches.length && (identified || shows)) {
        try {
          matches = await searchSimilarTwice(
            client,
            identified ? `${identified} (${shows})` : shows,
            run,
          );
        } catch (e) {
          errors.push(`search: ${errText(e)}`);
        }
      }
      onProgress({ stage: "identifying the pictures", done: ++done, total });
      return {
        n: it.n,
        ...grid[idx],
        crop: `data:image/jpeg;base64,${thumb.toString("base64")}`,
        shows,
        identified,
        ourAnswer: it.answerStatus === "readable" ? it.answer : null,
        ourAnswerStatus: it.answerStatus,
        matches,
        bestGuess,
        errors,
      };
    }),
  );
  const round: PictureRound = {
    id: newId(),
    night: req.night,
    afterRound: req.afterRound,
    task,
    items: out,
    matching: usedVision ? "vision" : "search",
    createdAt: new Date().toISOString(),
  };
  await db.execute({
    sql: "INSERT INTO quiz_capture_pictures (id, user_id, night, after_round, task, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    args: [
      round.id,
      userId,
      round.night,
      round.afterRound,
      round.task,
      JSON.stringify(round),
      round.createdAt,
    ],
  });
  console.log(
    `[quiz-capture] picture round after ${round.afterRound} (${round.night}): ${out.length} pictures, ${out.filter((x) => x.identified).length} identified, matching ${round.matching}`,
  );
  return round;
}

export function startPictureJob(
  db: Client,
  userId: string,
  req: { night: string; afterRound: number; image: Buffer },
): Job {
  const job: Job = {
    id: newId(),
    userId,
    status: "running",
    progress: { stage: "starting", done: 0, total: 0 },
    error: null,
    startedAt: Date.now(),
  };
  jobs.set(job.id, job);
  for (const [id, j] of jobs)
    if (j.status !== "running" && Date.now() - j.startedAt > 3600_000) jobs.delete(id);
  analysePictureRound(db, userId, req, (p) => {
    job.progress = p;
  })
    .then((r) => {
      job.status = "done";
      job.result = r;
    })
    .catch((e) => {
      job.status = "failed";
      job.error = errText(e);
      console.log(`[quiz-capture] picture job ${job.id} failed: ${job.error}`);
    });
  return job;
}

export async function listPictureRounds(
  db: Client,
  userId: string,
  night: string,
): Promise<PictureRound[]> {
  const { rows } = await db.execute({
    sql: "SELECT result_json FROM quiz_capture_pictures WHERE user_id = ? AND night = ? ORDER BY created_at",
    args: [userId, night],
  });
  return rows.map((r) => JSON.parse(String(r.result_json)) as PictureRound);
}
