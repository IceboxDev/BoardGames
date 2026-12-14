#!/usr/bin/env node
// Encode the full-size game images the boards draw (Sushi Go's cards, Parks'
// passions, Pandemic's role portraits, Exploding Kittens' card back) as webp
// beside their PNG originals. The boards import the webp; the PNGs are the
// originals, git-ignored and kept in the assets bucket (`pnpm assets pull web`
// fetches them — docs/assets.md).
//
//   pnpm --filter @boardgames/web game-images          # convert what changed
//   pnpm --filter @boardgames/web game-images --force  # convert everything
//
// Same pixel size as the original and a high quality (the thumbnails' 88):
// these were shipped as 2–3 MB PNGs, so the only change a player can see is
// the download. Idempotent: skips a webp newer than its PNG and this script.

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const SELF = fileURLToPath(import.meta.url);
const gamesDir = path.resolve(path.dirname(SELF), "..", "src", "games");

/** Folders (under src/games) whose every PNG is drawn by a board. */
const DIRS = ["sushi-go/assets/cards", "parks/assets/passions", "pandemic/assets/roles"];
/** Single PNGs drawn by a board. */
const FILES = ["exploding-kittens/assets/card-back.png"];

const WEBP = { quality: 88, alphaQuality: 90, smartSubsample: true, effort: 6 };

async function sources() {
  const out = FILES.map((f) => path.join(gamesDir, f));
  for (const dir of DIRS) {
    const abs = path.join(gamesDir, dir);
    for (const name of await fs.readdir(abs))
      if (name.endsWith(".png")) out.push(path.join(abs, name));
  }
  return out.sort();
}

async function mtime(p) {
  try {
    return (await fs.stat(p)).mtimeMs;
  } catch {
    return 0;
  }
}

const force = process.argv.includes("--force");
const selfTime = await mtime(SELF);
let converted = 0;
let before = 0;
let after = 0;
const list = await sources();
for (const png of list) {
  const webp = png.replace(/\.png$/, ".webp");
  const out = await mtime(webp);
  if (!force && out > (await mtime(png)) && out > selfTime) continue;
  const meta = await sharp(png).metadata();
  await sharp(png).webp(WEBP).toFile(webp);
  const check = await sharp(webp).metadata();
  if (check.width !== meta.width || check.height !== meta.height) {
    throw new Error(
      `${webp}: size changed ${meta.width}×${meta.height} → ${check.width}×${check.height}`,
    );
  }
  before += (await fs.stat(png)).size;
  after += (await fs.stat(webp)).size;
  converted++;
  console.log(`[game-images] ${path.relative(gamesDir, webp)}  ${meta.width}×${meta.height}`);
}
if (converted === 0) console.log(`[game-images] all ${list.length} webp up to date`);
else
  console.log(
    `[game-images] ${converted} converted: ${(before / 1e6).toFixed(1)} MB → ${(after / 1e6).toFixed(1)} MB`,
  );
