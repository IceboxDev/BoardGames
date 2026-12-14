// The D&D adventure pipeline: one module PDF → the Companion (DM tool), Singleplayer and
// Multiplayer. Admin-run, staged, resumable; every stage's output lives in
// scratch/dnd-packs/<pack>/ (passes/, art/, draft.json, report.json, playtest.json).
//
//   pnpm --filter @boardgames/server exec tsx src/scripts/dnd-adventure.ts <stage> [args] [--prod]
//
//   import  <pdf> [--owner=<email>]           PDF → a DM-tool campaign (Companion ready)
//   compile --campaign=<title|id> [--pack-id=] campaign → pack draft (+ up to 2 fix rounds)
//   art     --pack-id= [--yes]                cover, scenes, battle-map art, portraits
//   playtest --pack-id= [--styles=a,b] [--turns=12]   staging only: publish + scripted play
//   publish --pack-id= [--force]              freeze a version (needs a passed playtest)
//   status  --pack-id=                        what each stage produced
//   all     <pdf> [--art --yes]               import → compile → (art) → playtest; never publishes
//
// Writes go to staging unless --prod. Playtests never run on prod. AI stages cost money:
// compile ≈ $3 per module, art ≈ a few cents an image, playtest ≈ $0.05 a turn.

import "../env.ts";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  encounterDifficulty,
  PACK_PASSES,
  type PackPass,
  type PackProblem,
  packProblems,
  publishable,
} from "@boardgames/core/games/dungeons-and-dragons/pack/problems";
import {
  type AdventurePack,
  AdventurePackSchema,
} from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import { researchData } from "@boardgames/core/lib/research";
import { z } from "zod";
import { getDb } from "../db.ts";
import { parseRows } from "../lib/db-rows.ts";
import { connectDbTarget, type DbTarget } from "../lib/db-target.ts";
import { getCampaign, getCampaignFileId } from "../lib/dnd-campaigns-db.ts";
import { extractReadAloudNodes } from "../lib/dnd-extract.ts";
import { getFileBase64 } from "../lib/dnd-files-db.ts";
import { createImportRow, runImport } from "../lib/dnd-import.ts";
import { listNodeTemplates, replaceNodeTemplates } from "../lib/dnd-node-templates-db.ts";
import { listNpcsForCampaign } from "../lib/dnd-npcs-db.ts";
import { artPlan, attachArt, generateArt, uploadArt } from "../lib/dnd-solo/art.ts";
import { compilePack } from "../lib/dnd-solo/compile.ts";
import { PLAY_STYLES, type PlayStyle, runPlaytest } from "../lib/dnd-solo/playtest.ts";
import {
  getPackRow,
  listPublished,
  publishDraft,
  saveDraft,
  spendToday,
} from "../lib/dnd-solo/store.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../../..");
const packsRoot = join(repoRoot, "scratch", "dnd-packs");

const argv = process.argv.slice(2);
const stage = argv[0] ?? "";
const positional = argv.slice(1).filter((a) => !a.startsWith("--"));
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

const log = (line: string) => console.log(line);
const die = (msg: string): never => {
  console.error(`✗ ${msg}`);
  process.exit(1);
};

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

function packDir(packId: string): string {
  const dir = join(packsRoot, packId);
  mkdirSync(dir, { recursive: true });
  return dir;
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

function readDraft(packId: string): AdventurePack {
  const file = join(packDir(packId), "draft.json");
  if (!existsSync(file)) die(`no draft for "${packId}" — run compile first`);
  return AdventurePackSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}

function writeDraft(packId: string, pack: AdventurePack): string {
  const text = `${JSON.stringify(pack, null, 2)}\n`;
  writeFileSync(join(packDir(packId), "draft.json"), text);
  return hash(text);
}

function draftHash(packId: string): string {
  return hash(readFileSync(join(packDir(packId), "draft.json"), "utf8"));
}

async function resolveOwner(): Promise<string> {
  const email = opt("owner");
  const rows = parseRows(
    z.object({ id: z.string() }),
    (
      await getDb().execute(
        email
          ? { sql: `SELECT id FROM "user" WHERE email = ?`, args: [email] }
          : `SELECT id FROM "user" WHERE role = 'admin' ORDER BY "createdAt" LIMIT 1`,
      )
    ).rows,
    "user",
  );
  return rows[0]?.id ?? die(email ? `no user ${email}` : "no admin user");
}

/** The party style's second member: --partner=<email>, else any other account. */
async function resolvePartner(owner: string): Promise<string> {
  const email = opt("partner");
  const rows = parseRows(
    z.object({ id: z.string() }),
    (
      await getDb().execute(
        email
          ? { sql: `SELECT id FROM "user" WHERE email = ?`, args: [email] }
          : {
              sql: `SELECT id FROM "user" WHERE id != ? ORDER BY "createdAt" LIMIT 1`,
              args: [owner],
            },
      )
    ).rows,
    "user",
  );
  return rows[0]?.id ?? die("no second account for the party playtest");
}

function printProblems(problems: readonly PackProblem[]): void {
  const errors = problems.filter((p) => p.severity === "error");
  log(`problems: ${errors.length} errors, ${problems.length - errors.length} warnings`);
  for (const p of problems)
    log(`  ${p.severity === "error" ? "✗" : "·"} [${p.pass ?? "?"}] ${p.where}: ${p.message}`);
}

/* ---------------------------------------------------------------- import */

async function stageImport(pdfPath: string): Promise<string> {
  if (!existsSync(pdfPath)) die(`no file ${pdfPath}`);
  const owner = await resolveOwner();
  const bytes = readFileSync(pdfPath);
  if (bytes.length > 20 * 1024 * 1024) die("PDFs over 20 MB don't fit the model's file limit");
  const input = {
    userId: owner,
    filename: basename(pdfPath),
    pdfDataUri: `data:application/pdf;base64,${bytes.toString("base64")}`,
    log,
  };
  const row = await createImportRow(input);
  log(`[import] ${basename(pdfPath)} → campaign ${row.id} (owner ${owner})`);
  const r = await runImport(row, input);
  if (!r.ok) die(`import failed: ${r.error}`);
  log(
    `[import] ready: ${r.npcs} NPC cards, ${r.templates} read-aloud templates — playable in the DM tool now`,
  );
  return row.id;
}

/* --------------------------------------------------------------- compile */

async function findCampaign(
  needle: string,
): Promise<{ id: string; userId: string; title: string }> {
  const rows = parseRows(
    z.object({ id: z.string(), user_id: z.string(), title: z.string().nullable() }),
    (await getDb().execute("SELECT id, user_id, title FROM dnd_campaigns WHERE status = 'ready'"))
      .rows,
    "dnd_campaigns",
  );
  const hit = rows.filter(
    (r) => r.id === needle || (r.title ?? "").toLowerCase().includes(needle.toLowerCase()),
  );
  const row = hit[0];
  if (hit.length !== 1 || !row)
    die(
      `expected one ready campaign matching "${needle}", found ${hit.length}: ${rows.map((r) => r.title).join(" | ")}`,
    );
  return { id: row.id, userId: row.user_id, title: row.title ?? "adventure" };
}

async function stageCompile(campaignNeedle: string): Promise<string> {
  const found = await findCampaign(campaignNeedle);
  const campaign = await getCampaign(found.id, found.userId);
  const fileId = await getCampaignFileId(found.id, found.userId);
  if (!campaign || !fileId) die("the campaign has no stored module PDF — re-import it");
  const base64 = (await getFileBase64(fileId as string, found.userId)) ?? die("module PDF missing");
  let templates = await listNodeTemplates(found.id, found.userId);
  if (templates.length === 0 && campaign?.checkpoints.length) {
    // An import cut short (a killed process, a failed call) leaves a ready campaign with no
    // read-aloud text: fill it in, for the DM tool and for this compile alike.
    log("[compile] the campaign has no read-aloud templates — extracting them");
    const blocks = await extractReadAloudNodes(
      `data:application/pdf;base64,${base64}`,
      `${campaign.title}.pdf`,
      campaign.checkpoints,
    );
    await replaceNodeTemplates(found.id, found.userId, blocks);
    templates = await listNodeTemplates(found.id, found.userId);
  }
  const npcs = await listNpcsForCampaign(found.id, found.userId);
  const curated = [
    "WAYPOINTS (module order, with read-aloud arrival text):",
    ...(campaign?.checkpoints ?? []).map(
      (c, i) =>
        `${i}. ${c.title} [${c.kind}] — ${c.description}\n   ARRIVAL: ${c.arrivalText ?? "(none)"}`,
    ),
    "",
    "READ-ALOUD TEMPLATES (waypoint index · type · trigger → summary; read text):",
    ...templates.map(
      (t) =>
        `w${t.waypointIndex} · ${t.nodeType} · ${t.trigger} → ${t.summary}\n   ${t.readText.slice(0, 600)}${t.dangerTable ? `\n   DANGER TABLE ${t.dangerTable.die}: ${t.dangerTable.entries.map((e) => `${e.roll}: ${e.text}`).join(" | ")}` : ""}`,
    ),
    "",
    "NPC / MONSTER CARDS:",
    ...npcs.map(
      (n) =>
        `${n.name} (${n.category}, ${n.role}${n.location ? `, at ${n.location}` : ""}): ${n.description} AC ${n.armorClass ?? "?"} HP ${n.maxHp ?? "?"}${n.secrets ? ` SECRETS: ${n.secrets}` : ""}`,
    ),
  ].join("\n");
  const packId = opt("pack-id") ?? slugify(campaign?.title ?? found.title);
  const dir = packDir(packId);
  const pdfSha = createHash("sha256").update(base64).digest("hex");
  log(
    `[compile] ${campaign?.title} → pack "${packId}" (${templates.length} templates, ${npcs.length} cards)`,
  );

  const base = {
    packId,
    pdfSha,
    pdfDataUri: `data:application/pdf;base64,${base64}`,
    filename: `${campaign?.title ?? "module"}.pdf`,
    sourceCampaignId: found.id,
    curated,
    log,
    cacheDir: join(dir, "passes"),
    legacyCacheDir: join(packsRoot, "passes"),
  };
  let result = await compilePack(base);
  let cost = result.costUsd;
  // The fix stage: re-ask each pass the errors blame (and every pass after it, for fresh ids).
  for (let round = 1; round <= Number(opt("rounds") ?? 2); round++) {
    const errors = result.problems.filter((p) => p.severity === "error" && p.pass);
    if (errors.length === 0) break;
    const fixes: Partial<Record<PackPass, string>> = {};
    for (const p of errors)
      fixes[p.pass as PackPass] = `${fixes[p.pass as PackPass] ?? ""}- ${p.where}: ${p.message}\n`;
    const first = Math.min(...Object.keys(fixes).map((k) => PACK_PASSES.indexOf(k as PackPass)));
    const fresh = new Set<string>(PACK_PASSES.slice(first));
    log(
      `[fix] round ${round}: ${errors.length} errors → re-asking ${Object.keys(fixes).join(", ")} (and after: ${[...fresh].join(", ")})`,
    );
    for (const p of errors) log(`  ✗ [${p.pass}] ${p.where}: ${p.message}`);
    result = await compilePack({ ...base, fixes, fresh });
    cost += result.costUsd;
  }
  const withArt = attachArt(result.pack, join(dir, "art"));
  writeDraft(packId, withArt);
  writeFileSync(
    join(dir, "report.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        costUsd: cost,
        passes: result.passes,
        problems: result.problems,
      },
      null,
      2,
    ),
  );
  const owner = await resolveOwner();
  await saveDraft({
    pack: withArt,
    problems: result.problems,
    compile: { at: new Date().toISOString(), costUsd: cost, passes: result.passes },
    userId: owner,
  });
  log(
    `[compile] done: ${withArt.locations.length} locations, ${withArt.npcs.length} NPCs, ${withArt.encounters.length} encounters, ${withArt.clues.length} clues, ${withArt.endings.length} endings; $${cost.toFixed(2)}`,
  );
  printProblems(result.problems);
  return packId;
}

/* ------------------------------------------------------------------- art */

async function stageArt(packId: string): Promise<void> {
  const draft = readDraft(packId);
  const artDir = join(packDir(packId), "art");
  const todo = artPlan(draft).filter((j) => !existsSync(join(artDir, `${j.key}.webp`)));
  log(`[art] ${todo.length} images to make (≈ $${(todo.length * 0.05).toFixed(2)})`);
  if (todo.length === 0) return;
  if (!flag("yes")) die("add --yes to generate them");
  let made = 0;
  try {
    made = await generateArt(draft, artDir, { log });
  } catch (err) {
    // Art is optional: report it and carry on with what exists.
    log(`[art] stopped: ${err instanceof Error ? err.message : String(err)}`);
  }
  const pack = attachArt(draft, artDir);
  writeDraft(packId, pack);
  await saveDraft({ pack, problems: packProblems(pack), userId: await resolveOwner() });
  log(`[art] ${made} made`);
}

/* -------------------------------------------------------------- playtest */

async function publishTo(packId: string, target: DbTarget): Promise<number> {
  const draft = readDraft(packId);
  const owner = await resolveOwner();
  const uploaded = await uploadArt(draft, join(packDir(packId), "art"), owner);
  await saveDraft({ pack: uploaded, problems: packProblems(uploaded), userId: owner });
  const version = await publishDraft(packId, owner);
  log(`[publish] ${packId} v${version} on ${target.kind}`);
  return version;
}

async function stagePlaytest(packId: string, target: DbTarget): Promise<boolean> {
  if (target.kind === "production") die("playtests run on staging only");
  const problems = packProblems(readDraft(packId));
  if (!publishable(problems)) {
    printProblems(problems);
    die("fix the errors before a playtest");
  }
  const hashBefore = draftHash(packId);
  await publishTo(packId, target);
  const styles = (opt("styles") ?? "curious,bold,talker,party")
    .split(",")
    .filter((x): x is PlayStyle => x in PLAY_STYLES);
  const owner = await resolveOwner();
  const partner = styles.includes("party") ? await resolvePartner(owner) : null;
  // A playtest has its own budget on top of what the owner already spent today: it must never be
  // stopped by (or use up) the owner's daily Dungeon Master limit.
  const budget = Number(opt("budget") ?? 60);
  process.env.DND_SOLO_DAILY_USD = String((await spendToday(owner)) + budget);
  log(`[playtest] budget USD ${budget} (the owner's daily limit is lifted for this run)`);
  const report = await runPlaytest({
    packId,
    owner,
    partner,
    styles,
    turns: Number(opt("turns") ?? 12),
    log,
  });
  writeFileSync(
    join(packDir(packId), "playtest.json"),
    JSON.stringify({ draftHash: hashBefore, ...report }, null, 2),
  );
  // Reports name a commercial adventure: they go to the private data/ folder, never git.
  const runsDir = researchData("dungeons-and-dragons", "playtests");
  mkdirSync(runsDir, { recursive: true });
  writeFileSync(
    join(runsDir, `playtest-${packId}-${report.at.slice(0, 19).replace(/[:T]/g, "-")}.json`),
    JSON.stringify(report, null, 2),
  );
  for (const s of report.styles) {
    log(
      `[playtest] ${s.style}: ${s.turns} turns, ${s.rolls} rolls, ${s.battlesWon}/${s.battles} fights won, ${s.locations} places, ${s.leaks} leaks, ${s.errors} errors${s.stuck ? ", STUCK" : ""}, $${s.spendUsd.toFixed(2)}, ${s.secondsPerTurn.toFixed(0)} s/turn`,
    );
    if (s.queued !== undefined)
      log(
        `    party: ${s.queued} lines queued while the DM spoke; guard failures: ${(s.guardFailures ?? []).join("; ") || "none"}`,
      );
    for (const [k, n] of Object.entries(s.refusals)) log(`    refused ×${n}: ${k}`);
  }
  log(report.passed ? "[playtest] PASSED" : `[playtest] FAILED\n  ${report.reasons.join("\n  ")}`);
  return report.passed;
}

/* --------------------------------------------------------------- publish */

async function stagePublish(packId: string, target: DbTarget): Promise<void> {
  const problems = packProblems(readDraft(packId));
  if (!publishable(problems)) {
    printProblems(problems);
    die("the draft has errors");
  }
  const ptFile = join(packDir(packId), "playtest.json");
  const pt = existsSync(ptFile)
    ? z
        .object({ draftHash: z.string(), passed: z.boolean() })
        .parse(JSON.parse(readFileSync(ptFile, "utf8")))
    : null;
  if (!flag("force")) {
    if (!pt) die("no playtest yet — run playtest (on staging) or pass --force");
    if (pt?.draftHash !== draftHash(packId))
      die("the draft changed since its playtest — playtest again or pass --force");
    if (!pt?.passed) die("the last playtest failed — fix it or pass --force");
  }
  await publishTo(packId, target);
}

/* ---------------------------------------------------------------- status */

async function stageStatus(packId: string): Promise<void> {
  const draft = readDraft(packId);
  const dir = packDir(packId);
  log(
    `${draft.meta.title} (${packId}) — levels ${draft.meta.levelRange.min}–${draft.meta.levelRange.max}, start ${draft.meta.startLevel}`,
  );
  log(
    `  ${draft.chapters.length} chapters, ${draft.locations.length} locations (${draft.locations.filter((l) => l.map).length} with battle maps), ${draft.npcs.length} NPCs, ${draft.encounters.length} encounters, ${draft.clues.length} clues, ${draft.treasure.length} treasures, ${draft.quests.length} quests, ${draft.endings.length} endings, ${draft.premades.length} premades`,
  );
  const art = artPlan(draft);
  log(
    `  art: ${art.filter((j) => existsSync(join(dir, "art", `${j.key}.webp`))).length}/${art.length} images`,
  );
  log(
    "  fights by party size (difficulty at the start level, groups scaled to the party as in play):",
  );
  for (const e of draft.encounters.filter((x) => x.kind === "combat")) {
    const cells = [1, 2, 3, 4].map(
      (n) => `${n}:${encounterDifficulty(draft, e.id, draft.meta.startLevel, n, true).difficulty}`,
    );
    log(`    ${e.id.padEnd(32)} ${cells.join("  ")}`);
  }
  if (existsSync(join(dir, "report.json"))) {
    const r = z
      .object({ costUsd: z.number() })
      .passthrough()
      .parse(JSON.parse(readFileSync(join(dir, "report.json"), "utf8")));
    log(`  compile cost: $${r.costUsd.toFixed(2)}`);
  }
  printProblems(packProblems(draft));
  const pt = join(dir, "playtest.json");
  if (existsSync(pt)) {
    const p = z
      .object({ passed: z.boolean(), at: z.string(), draftHash: z.string() })
      .passthrough()
      .parse(JSON.parse(readFileSync(pt, "utf8")));
    log(
      `  playtest ${p.at}: ${p.passed ? "passed" : "FAILED"}${p.draftHash === draftHash(packId) ? "" : " (draft changed since)"}`,
    );
  } else log("  playtest: none yet");
  const row = await getPackRow(packId);
  const pub = (await listPublished()).find((x) => x.pack.meta.id === packId);
  log(
    `  here: ${row ? `draft saved, latest version v${row.latest_version}` : "not in this database"}${pub ? " (published)" : ""}`,
  );
}

/* ------------------------------------------------------------------ main */

const target = await connectDbTarget({
  writes: stage !== "status",
  purpose: `D&D adventure pipeline: ${stage}`,
});
const packIdArg = opt("pack-id");
const needPack = (): string => packIdArg ?? die("--pack-id=<id> is required");

switch (stage) {
  case "import":
    await stageImport(positional[0] ?? die("usage: import <pdf>"));
    break;
  case "compile":
    await stageCompile(opt("campaign") ?? die("--campaign=<title|id> is required"));
    break;
  case "art":
    await stageArt(needPack());
    break;
  case "playtest":
    await stagePlaytest(needPack(), target);
    break;
  case "publish":
    await stagePublish(needPack(), target);
    break;
  case "status":
    await stageStatus(needPack());
    break;
  case "all": {
    if (target.kind === "production")
      die("`all` runs on staging; publish to prod with `publish --prod` after review");
    const pdf = positional[0];
    const campaignId = opt("campaign")
      ? (await findCampaign(opt("campaign") as string)).id
      : await stageImport(pdf ?? die("usage: all <pdf> | all --campaign=<title>"));
    const packId = await stageCompile(campaignId);
    if (flag("art")) await stageArt(packId);
    const passed = await stagePlaytest(packId, target);
    log(
      `\nnext: review scratch/dnd-packs/${packId}/draft.json, then\n  dnd-adventure.ts publish --pack-id=${packId} --prod${passed ? "" : "   (playtest failed — fix first)"}`,
    );
    break;
  }
  default:
    die(
      "stages: import | compile | art | playtest | publish | status | all — see the header of this file",
    );
}
process.exit(0);
