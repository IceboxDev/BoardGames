#!/usr/bin/env node
// Turn generated card-art PNGs (Sensō, The Hunger, 7 Wonders) into the small webp blocks the
// compositor draws. Re-run after dropping new PNGs into art-src. Idempotent:
// skips blocks whose webp is newer than the source, the manifest and this
// script.
//
//   pnpm --filter @boardgames/web card-art            # convert what changed
//   pnpm --filter @boardgames/web card-art --force    # convert everything
//   pnpm --filter @boardgames/web card-art --only=crest-oda
//   pnpm --filter @boardgames/web card-art --strict   # exit 1 on orphans / budget
//   pnpm --filter @boardgames/web card-art --game=hunger   # The Hunger's blocks instead
//   pnpm --filter @boardgames/web card-art --game=relics   # campaign-night relics
//   pnpm --filter @boardgames/web card-art --game=lost-cities   # Lost Cities' cards, trails, insignia
//   pnpm --filter @boardgames/web card-art --game=decrypto   # Decrypto's Wireless Room desk
//   pnpm --filter @boardgames/web card-art --game=blood-on-the-clocktower   # BotC's town square
//   pnpm --filter @boardgames/web card-art --game=the-resistance   # The Resistance's safehouse
//   pnpm --filter @boardgames/web card-art --game=quiz-domains   # quiz trainer section icons
//   pnpm --filter @boardgames/web card-art --game=quiz-sources   # quiz question source marks
//   pnpm --filter @boardgames/web card-art --game=dnd-covers     # D&D adventure covers
//   pnpm --filter @boardgames/web card-art --game=exit-covers    # EXIT box paintings
//
// Why: the raw PNGs are 1–3 MB each and never enter git (`packages/web/art-src`
// is gitignored and backed up in the assets bucket — `pnpm assets push art-src`,
// docs/assets.md). Each block is trimmed to its alpha bounds so the layout can rely on
// the art filling its box, shrunk to the manifest's `maxPx` (2× DPR at its
// largest on-screen use: a figure is 85 px wide in the fan and 170 px in the
// preview, a ribbon kanji 29 px, a back at most 160 px) and encoded lossy —
// the pigments carry paper grain, which near-lossless cannot compress. The
// two textures are full-bleed layers, not repeats: a mirror-tiled seigaiha
// would flip its scallops at every seam. Budget: 1 MB for the whole deck,
// loaded only by this game and warmed while the lobby is up.

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);

// One target per game that composes its faces from generated art. The Hunger
// has far more blocks (every Human, Familiar, Vampire and icon) and loads them
// per face, so its budget is larger.
const GAMES = {
  senso: { src: "senso-cards", out: "senso-battle-for-japan", budgetKb: 1024 },
  hunger: { src: "hunger-cards", out: "the-hunger", budgetKb: 12 * 1024 },
  // 7 Wonders: wonder boards, backdrops, Edifice plans and the icon set
  // (ART-PROMPTS.md). Loaded per image as each view needs it.
  "7-wonders": { src: "7-wonders", out: "7-wonders", dir: "art", budgetKb: 12 * 1024 },
  // Lost Cities (ART-PROMPTS.md): the 60 card paintings, the five trail
  // backdrops behind the board's columns, the medallions and insignia, and
  // the card back. Cards are drawn at most ~130 px wide in the fan (2× DPR →
  // 540 px tall at 2:3), a trail at most ~800 px tall.
  "lost-cities": { src: "lost-cities", out: "lost-cities", dir: "art", budgetKb: 8 * 1024 },
  // Decrypto (ART-PROMPTS.md): the Wireless Room desk's parts — code
  // screens, windows, plates, tokens, lamps, dials, teletype paper, desk
  // textures, insignia and the five debrief scenes. Small parts are drawn
  // at most ~60 px; a screen at most ~700 px wide, a debrief ~800 px.
  decrypto: { src: "decrypto", out: "decrypto", dir: "art", budgetKb: 4 * 1024 },
  // Blood on the Clocktower (ART-PROMPTS.md): the town square's plaza and
  // seat-token parts, vote and chat markers, phase medallions, announcement
  // scenes, crests and seals, the Grimoire's reminder tokens and notes, and
  // the twenty AI residents' portraits. A plaza is drawn at most ~800 px, a
  // token ~110 px, a marker ~32 px, a scene ~900 px wide.
  "blood-on-the-clocktower": {
    src: "blood-on-the-clocktower",
    out: "blood-on-the-clocktower",
    dir: "art",
    budgetKb: 6 * 1024,
  },
  // The Resistance's safehouse (games/the-resistance/ART-PROMPTS.md): 112 parts.
  "the-resistance": {
    src: "the-resistance",
    out: "the-resistance",
    dir: "art",
    budgetKb: 6 * 1024,
  },
  // Campaign-night relics (components/offline/CAMPAIGN-RELIC-PROMPTS.md): one
  // per headcount per campaign game plus the un-numbered relic, drawn at most
  // 112 px wide (the RSVP hero). Not a game's: they live under src/assets.
  relics: { src: "campaign-relics", outDir: "assets/campaign-relics", budgetKb: 3 * 1024 },
  // The quiz trainer's domain icons (trainers/quiz/DOMAIN-ICON-PROMPTS.md): the
  // newspaper's printer's cuts, drawn at most 56 px (a section kicker on the
  // front page), so 128 px covers 2× DPR with room to spare.
  "quiz-domains": { src: "quiz-domains", outDir: "trainers/quiz/assets/domains", budgetKb: 512 },
  // The question cards' source marks (same file, "Source marks"): square
  // stamps drawn at most 20 px, so 64 px covers 2× DPR.
  "quiz-sources": { src: "quiz-sources", outDir: "trainers/quiz/assets/sources", budgetKb: 128 },
  // The goodbye screen's illustration (root PROMPTS.md, "Site — goodbye
  // screen"): a transparent figure drawn at most 288 px tall, so 640 px
  // covers 2× DPR. Shown only while the site hibernates.
  goodbye: { src: "goodbye", outDir: "assets/goodbye", budgetKb: 256 },
  // Board Games Wrapped (components/wrapped/ART-PROMPTS.md, "The Year in
  // the Box"): the table, the member's box, meeples, cubes, dice, props,
  // cards, tracks, place tiles, chapter and award tokens, personality cards.
  // Pieces are drawn at most ~160 px (320 covers 2× DPR), the box cover
  // 1600 px for the 1080 px share card. Loaded only by the story.
  wrapped: { src: "wrapped", outDir: "assets/wrapped", budgetKb: 6 * 1024 },
  // Campaign covers for the campaign gallery (components/setup/CampaignGallery):
  // one 16:9 painting per D&D adventure and per EXIT box (each game's
  // ART-PROMPTS.md). A tile is at most ~460 px wide (2× DPR → 920), and the
  // same image heads the campaign's own screen, so 1280 px wide. Lazy-loaded.
  "dnd-covers": {
    src: "dungeons-and-dragons",
    out: "dungeons-and-dragons",
    dir: "campaigns",
    budgetKb: 3 * 1024,
  },
  "exit-covers": { src: "exit", out: "exit", dir: "campaigns", budgetKb: 8 * 1024 },
};

const args = process.argv.slice(2);
const force = args.includes("--force");
const strict = args.includes("--strict");
const only = args.find((a) => a.startsWith("--only="))?.slice("--only=".length);
const gameId = args.find((a) => a.startsWith("--game="))?.slice("--game=".length) ?? "senso";
const GAME = GAMES[gameId];
if (!GAME) {
  console.error(`Unknown --game=${gameId}; expected one of ${Object.keys(GAMES).join(", ")}`);
  process.exit(1);
}

const SRC_DIR = path.resolve(__dirname, "..", "art-src", GAME.src);
const OUT_DIR = GAME.outDir
  ? path.resolve(__dirname, "..", "src", GAME.outDir)
  : path.resolve(__dirname, "..", "src", "games", GAME.out, "assets", GAME.dir ?? "cards");
const MANIFEST = path.join(OUT_DIR, "manifest.json");
const BUDGET_BYTES = GAME.budgetKb * 1024;

const ENCODE = {
  crest: { quality: 80, alphaQuality: 75, smartSubsample: true, effort: 6 },
  kanji: { quality: 78, alphaQuality: 70, effort: 6 },
  seal: { quality: 80, alphaQuality: 75, effort: 6 },
  emblem: { quality: 78, alphaQuality: 70, effort: 6 },
  figure: { quality: 76, alphaQuality: 70, smartSubsample: true, effort: 6 },
  halo: { quality: 70, alphaQuality: 60, effort: 6 },
  tile: { quality: 55, alphaQuality: 55, effort: 6 },
  ornament: { quality: 80, alphaQuality: 75, effort: 6 },
  // The Hunger's kinds.
  portrait: { quality: 78, alphaQuality: 72, smartSubsample: true, effort: 6 },
  icon: { quality: 82, alphaQuality: 80, effort: 6 },
  scene: { quality: 72, effort: 6 },
  // Campaign relics: glossy painted objects with a painted numeral.
  relic: { quality: 82, alphaQuality: 80, smartSubsample: true, effort: 6 },
};

async function mtime(file) {
  try {
    return (await fs.stat(file)).mtimeMs;
  } catch {
    return null;
  }
}

async function isUpToDate(src, dest) {
  const [s, d, m, self] = await Promise.all([
    mtime(src),
    mtime(dest),
    mtime(MANIFEST),
    mtime(SELF),
  ]);
  if (s == null || d == null) return false;
  return d >= Math.max(s, m ?? 0, self ?? 0);
}

async function convert(name, entry) {
  const src = path.join(SRC_DIR, `${entry.src ?? name}.png`);
  const dest = path.join(OUT_DIR, `${name}.webp`);
  if ((await mtime(src)) == null) return { name, status: "no-source" };
  if (!force && (await isUpToDate(src, dest))) {
    return { name, status: "up-to-date", bytes: (await fs.stat(dest)).size };
  }
  let image = sharp(src).ensureAlpha();
  if (entry.crop === "solid") image = await cropToSolid(image);
  else if (entry.trim !== false) image = image.trim({ threshold: 8 });
  const encode = ENCODE[entry.kind] ?? ENCODE.figure;
  image = image.resize({
    width: entry.maxPx,
    height: entry.maxPx,
    fit: "inside",
    withoutEnlargement: true,
    kernel: "lanczos3",
  });
  if (entry.ink) image = await inkOnly(image);
  const info = await image.webp(encode).toFile(dest);
  return { name, status: "written", bytes: info.size, width: info.width, height: info.height };
}

/**
 * Crop to the solid part of the image (alpha over half): for a frame or a
 * track whose soft shadow would otherwise leave a margin, so its slots sit at
 * known percentages of the picture.
 */
async function cropToSolid(image) {
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  let [left, top, right, bottom] = [info.width, info.height, -1, -1];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const raw = { width: info.width, height: info.height, channels: 4 };
  const cropped = sharp(data, { raw });
  if (right < left) return cropped;
  return cropped.extract({ left, top, width: right - left + 1, height: bottom - top + 1 });
}

/**
 * Keep only the dark ink of a stamp-style icon, baked white: paper-coloured
 * fills some icons came back with drop out, so every icon is one flat colour
 * the UI can draw as is on its dark surfaces or recolour as a CSS mask.
 */
async function inkOnly(image) {
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const INK = 70; // luminance at or below: solid ink
  const PAPER = 160; // at or above: paper, dropped
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const ink = Math.min(1, Math.max(0, (PAPER - lum) / (PAPER - INK)));
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = Math.round(data[i + 3] * ink);
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
}

async function main() {
  const manifest = JSON.parse(await fs.readFile(MANIFEST, "utf8"));
  await fs.mkdir(OUT_DIR, { recursive: true });
  const names = Object.keys(manifest).filter((n) => !only || n === only);
  const results = [];
  for (const name of names) results.push(await convert(name, manifest[name]));

  const present = (await fs.readdir(OUT_DIR)).filter((f) => f.endsWith(".webp"));
  const orphans = present.map((f) => f.replace(/\.webp$/, "")).filter((n) => !(n in manifest));
  let total = 0;
  for (const f of present) total += (await fs.stat(path.join(OUT_DIR, f))).size;

  const pad = (s, n) => String(s).padEnd(n);
  for (const r of results) {
    const size = r.width ? `${r.width}×${r.height}` : "";
    const kb = r.bytes != null ? `${(r.bytes / 1024).toFixed(1)} KB` : "";
    console.log(
      `${pad(r.name, 30)} ${pad(manifest[r.name].kind, 7)} ${pad(r.status, 11)} ${pad(size, 9)} ${kb}`,
    );
  }
  const missing = results.filter((r) => r.status === "no-source").map((r) => r.name);
  console.log(
    `\n${present.length}/${names.length} blocks on disk, ${(total / 1024).toFixed(1)} KB of ${BUDGET_BYTES / 1024} KB budget`,
  );
  if (missing.length) console.log(`no source yet: ${missing.join(", ")}`);
  if (orphans.length) console.log(`ORPHANS (not in manifest): ${orphans.join(", ")}`);
  const over = total > BUDGET_BYTES;
  if (over) console.log("OVER BUDGET");
  if (strict && (orphans.length || over)) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
