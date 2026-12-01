// Compile a stored DM-tool campaign into an Adventure Pack DRAFT for D&D Singleplayer.
//
//   pnpm --filter @boardgames/server exec tsx src/scripts/dnd-pack-compile.ts "<campaign title substring>" [--pack-id=<id>] [--prod]
//
// Reads the campaign's stored module PDF and everything the DM tool curated for it (waypoints with
// arrival texts, read-aloud templates incl. danger tables, NPC cards), runs the six compile passes
// (lib/dnd-solo/compile.ts — several PDF-sized AI calls, a few dollars), and saves the result as
// the pack's draft with its problem list. It never publishes: review, then
// `dnd-pack-publish.ts`. Writes the draft JSON to scratch/dnd-packs/ too.

import "../env.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { getDb } from "../db.ts";
import { parseRows } from "../lib/db-rows.ts";
import { connectDbTarget } from "../lib/db-target.ts";
import { getCampaign, getCampaignFileId } from "../lib/dnd-campaigns-db.ts";
import { getFileBase64 } from "../lib/dnd-files-db.ts";
import { listNodeTemplates } from "../lib/dnd-node-templates-db.ts";
import { listNpcsForCampaign } from "../lib/dnd-npcs-db.ts";
import { compilePack } from "../lib/dnd-solo/compile.ts";
import { saveDraft } from "../lib/dnd-solo/store.ts";

const args = process.argv.slice(2);
const needle = args.find((a) => !a.startsWith("--"));
const packIdArg = args.find((a) => a.startsWith("--pack-id="))?.slice("--pack-id=".length);
if (!needle) {
  console.error(
    'usage: tsx src/scripts/dnd-pack-compile.ts "<campaign title substring>" [--pack-id=<id>] [--prod]',
  );
  process.exit(1);
}

await connectDbTarget({ writes: true, purpose: "compile a D&D adventure pack draft" });
const rows = parseRows(
  z.object({ id: z.string(), user_id: z.string(), title: z.string().nullable() }),
  (await getDb().execute("SELECT id, user_id, title FROM dnd_campaigns WHERE status = 'ready'"))
    .rows,
  "dnd_campaigns",
);
const hit = rows.filter((r) => (r.title ?? "").toLowerCase().includes(needle.toLowerCase()));
const row = hit[0];
if (hit.length !== 1 || !row) {
  console.error(
    `expected one campaign matching "${needle}", found ${hit.length}: ${rows.map((r) => r.title).join(" | ")}`,
  );
  process.exit(1);
}
const campaign = await getCampaign(row.id, row.user_id);
const fileId = await getCampaignFileId(row.id, row.user_id);
if (!campaign || !fileId) {
  console.error("campaign has no stored module PDF — re-upload it in the DM tool first");
  process.exit(1);
}
const base64 = await getFileBase64(fileId, row.user_id);
if (!base64) {
  console.error("module PDF missing");
  process.exit(1);
}
const templates = await listNodeTemplates(row.id, row.user_id);
const npcs = await listNpcsForCampaign(row.id, row.user_id);
const curated = [
  "WAYPOINTS (module order, with read-aloud arrival text):",
  ...campaign.checkpoints.map(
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
const packId =
  packIdArg ??
  (campaign.title ?? "adventure")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
console.log(
  `[compile] ${campaign.title} → pack "${packId}" (${templates.length} templates, ${npcs.length} cards, PDF ${(base64.length / 1.37 / 1e6).toFixed(1)} MB)`,
);
const result = await compilePack({
  packId,
  pdfDataUri: `data:application/pdf;base64,${base64}`,
  filename: `${campaign.title ?? "module"}.pdf`,
  sourceCampaignId: row.id,
  curated,
  log: (l) => console.log(l),
  ...(args.includes("--fresh")
    ? {}
    : { cacheDir: join(process.cwd(), "..", "..", "scratch", "dnd-packs", "passes") }),
});
await saveDraft({
  pack: result.pack,
  problems: result.problems,
  compile: { at: new Date().toISOString(), costUsd: result.costUsd, passes: result.passes },
  userId: row.user_id,
});
const dir = join(process.cwd(), "..", "..", "scratch", "dnd-packs");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${packId}.draft.json`), JSON.stringify(result.pack, null, 2));
const errors = result.problems.filter((p) => p.severity === "error");
console.log(
  `[compile] done: ${result.pack.locations.length} locations, ${result.pack.npcs.length} npcs, ${result.pack.encounters.length} encounters, ${result.pack.clues.length} clues, ${result.pack.endings.length} endings; $${result.costUsd.toFixed(2)}`,
);
console.log(
  `[compile] ${errors.length} errors, ${result.problems.length - errors.length} warnings`,
);
for (const p of result.problems)
  console.log(`  ${p.severity === "error" ? "✗" : "·"} ${p.where}: ${p.message}`);
process.exit(0);
