#!/usr/bin/env node
// ── Briefing geometry check ──────────────────────────────────────────────
//
// A game's main screen (/play/<slug>, the mode picker) and its setup screen
// (/play/<slug>/solo) are both briefings: one hero, then one row of
// BriefingCards. Opening Singleplayer must not move anything. jsdom has no
// layout, so no unit test can see a card that grew by 20px; this measures the
// real pages in a real browser.
//
// For every game whose web folder uses the briefing (found by scanning the
// source, so a new game is checked without touching this file), at 1280×800
// and 1440×900 it checks:
//   • the first section's heading and its card row start at the same y on
//     both screens, and the row ends at the same y;
//   • every card in a row has the same height;
//   • Start sits centred under the briefing.
//
// Usage (the dev server must be running: `pnpm dev:all`):
//   BRIEFING_CHECK_EMAIL=… BRIEFING_CHECK_PASSWORD=… pnpm check:briefing [base-url] [--only=chess,go]
// The account is any member of the dev database (the staging preview account).
// CHROMIUM_PATH points at a browser when playwright-core can't find its own.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith("--")) ?? "http://localhost:5173";
const only = args
  .find((a) => a.startsWith("--only="))
  ?.slice(7)
  .split(",");
const email = process.env.BRIEFING_CHECK_EMAIL;
const password = process.env.BRIEFING_CHECK_PASSWORD;
if (!email || !password) {
  console.error("Set BRIEFING_CHECK_EMAIL and BRIEFING_CHECK_PASSWORD (a dev-database member).");
  process.exit(2);
}

// Where a game's AI briefing lives when it isn't /solo (its solo card opens
// something else: Duet's campaign map, the Clocktower companion).
const SETUP_PATH = {
  "codenames-duet": "solo/free",
  "blood-on-the-clocktower": "solo/bots",
};

const GAMES_DIR = new URL("../packages/web/src/games/", import.meta.url).pathname;
const usesBriefing = (dir) => {
  const stack = [dir];
  while (stack.length > 0) {
    const d = stack.pop();
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (/\.tsx$/.test(e.name) && !/\.test\./.test(e.name)) {
        if (/\b(?:PvAISetupScreen|SetupBriefing)\b/.test(readFileSync(p, "utf8"))) return true;
      }
    }
  }
  return false;
};
const games = readdirSync(GAMES_DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory() && usesBriefing(join(GAMES_DIR, e.name)))
  .map((e) => e.name)
  .filter((slug) => !only || only.includes(slug))
  .sort();

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);

/** The first briefing section's heading and card row, and Start's centre offset. */
function probe() {
  const section = document.querySelector("section");
  const heading = section?.querySelector("h2");
  const cards = [...(section?.querySelectorAll("button") ?? [])].map((b) =>
    b.getBoundingClientRect(),
  );
  const start = [...document.querySelectorAll("button")].find((b) =>
    b.closest(".sticky.bottom-0"),
  );
  const s = start?.getBoundingClientRect();
  const frame = section?.parentElement?.getBoundingClientRect();
  return {
    heading: heading ? Math.round(heading.getBoundingClientRect().top) : null,
    top: cards.length ? Math.round(Math.min(...cards.map((c) => c.top))) : null,
    bottom: cards.length ? Math.round(Math.max(...cards.map((c) => c.bottom))) : null,
    heights: [...new Set(cards.map((c) => Math.round(c.height)))],
    startOffset: s && frame ? Math.round(s.left + s.width / 2 - (frame.left + frame.width / 2)) : null,
  };
}

const failures = [];
for (const [w, h] of [
  [1280, 800],
  [1440, 900],
]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  const signIn = await page.request.post(`${base}/api/auth/sign-in/email`, {
    data: { email, password },
  });
  if (!signIn.ok()) {
    console.error(`Sign-in failed (${signIn.status()}). Is the dev server up at ${base}?`);
    process.exit(2);
  }
  for (const slug of games) {
    const look = async (path) => {
      await page.goto(`${base}/play/${slug}${path}`, { waitUntil: "networkidle" });
      await page.waitForSelector("section h2", { timeout: 10_000 }).catch(() => {});
      return page.evaluate(probe);
    };
    const main = await look("");
    const setup = await look(`/${SETUP_PATH[slug] ?? "solo"}`);
    const where = `${slug} @${w}`;
    const fail = (msg) => failures.push(`${where}: ${msg}`);
    if (main.heading === null) fail("main screen has no briefing section");
    if (setup.heading === null) fail("setup screen has no briefing section");
    if (main.heading === null || setup.heading === null) continue;
    if (main.heading !== setup.heading) fail(`heading y ${main.heading} → ${setup.heading}`);
    if (main.top !== setup.top) fail(`card row top ${main.top} → ${setup.top}`);
    if (main.bottom !== setup.bottom) fail(`card row bottom ${main.bottom} → ${setup.bottom}`);
    for (const [name, m] of [
      ["main", main],
      ["setup", setup],
    ]) {
      if (m.heights.length > 1) fail(`${name} cards differ in height: ${m.heights.join("/")}`);
    }
    if (setup.startOffset === null) fail("setup screen has no Start footer");
    else if (Math.abs(setup.startOffset) > 1) fail(`Start is ${setup.startOffset}px off centre`);
    console.log(`${failures.some((f) => f.startsWith(where)) ? "✗" : "✓"} ${where}`);
  }
  await ctx.close();
}
await browser.close();

if (failures.length > 0) {
  console.error(`\n✖ briefing geometry: ${failures.length} problem(s)`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`\n✓ briefing geometry: ${games.length} games line up`);
