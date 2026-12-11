#!/usr/bin/env node
// Precomputes the edge maps behind Wrapped's contoured holo foil
// (components/wrapped/holo-edges.ts), so no phone ever runs edge detection.
//
// For every picture that can be the shiny one — each place tile
// (src/assets/wrapped/place-*.webp) and every game's thumbnail
// (src/games/<slug>/assets/thumbnail.webp) — it writes
// src/assets/wrapped/edges/<key>.webp: white, its alpha the strength of the
// painting's lines (Sobel on brightness over black, so a cut-out's outline is
// a line too), scaled by the image's own 97th percentile so busy and calm
// paintings shine alike, and thinned so only the real lines stay — fine,
// like the etched foil on a rare card. Keys: `place-<name>`, `game-<slug>`.
//
//   pnpm --filter @boardgames/web wrapped-edges [--force]

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "src/assets/wrapped/edges");
const EDGE_PX = 400;
const force = process.argv.includes("--force");

async function sources() {
  const list = [];
  const wrapped = path.join(ROOT, "src/assets/wrapped");
  for (const f of await fs.readdir(wrapped)) {
    if (/^place-.+\.webp$/.test(f))
      list.push({ key: f.replace(/\.webp$/, ""), file: path.join(wrapped, f) });
  }
  const games = path.join(ROOT, "src/games");
  for (const slug of await fs.readdir(games)) {
    const file = path.join(games, slug, "assets/thumbnail.webp");
    try {
      await fs.access(file);
      list.push({ key: `game-${slug}`, file });
    } catch {}
  }
  return list;
}

async function upToDate(src, dest) {
  if (force) return false;
  try {
    const [a, b] = await Promise.all([fs.stat(src), fs.stat(dest)]);
    return b.mtimeMs >= a.mtimeMs;
  } catch {
    return false;
  }
}

async function edges(file) {
  const { data, info } = await sharp(file)
    .resize(EDGE_PX, EDGE_PX, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255;
    lum[i] = ((0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255) * a;
  }
  const mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const at = (dx, dy) => lum[(y + dy) * w + x + dx];
      const gx = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1);
      const gy = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1);
      mag[y * w + x] = Math.hypot(gx, gy);
    }
  }
  const top = Float32Array.from(mag).sort()[Math.floor(w * h * 0.97)] || 1;
  const line = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    // Below a fifth of a strong line is texture, not a line: it stays dark.
    const v = Math.min(1, Math.max(0, (mag[i] / top - 0.2) / 0.8));
    line[i] = v * v * (3 - 2 * v);
  }
  // The faintest softening, so a line isn't jagged.
  const out = Buffer.alloc(w * h * 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
          sum += line[yy * w + xx];
          n++;
        }
      }
      const v = 0.72 * line[y * w + x] + 0.28 * (sum / n);
      out[(y * w + x) * 2] = 255;
      out[(y * w + x) * 2 + 1] = Math.round(Math.min(1, v) * 255);
    }
  }
  return sharp(out, { raw: { width: w, height: h, channels: 2 } })
    .webp({ quality: 70, alphaQuality: 70 })
    .toBuffer();
}

await fs.mkdir(OUT, { recursive: true });
const list = await sources();
let made = 0;
let bytes = 0;
for (const { key, file } of list) {
  const dest = path.join(OUT, `${key}.webp`);
  if (!(await upToDate(file, dest))) {
    await fs.writeFile(dest, await edges(file));
    made++;
  }
  bytes += (await fs.stat(dest)).size;
}
// Drop maps whose picture is gone.
const keep = new Set(list.map((s) => `${s.key}.webp`));
for (const f of await fs.readdir(OUT)) if (!keep.has(f)) await fs.rm(path.join(OUT, f));
console.log(`${list.length} edge maps (${made} rebuilt), ${(bytes / 1024).toFixed(0)} KB`);
