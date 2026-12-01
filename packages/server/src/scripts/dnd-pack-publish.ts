// Publish a pack's current draft as a new immutable version (refused while it has errors).
//   pnpm --filter @boardgames/server exec tsx src/scripts/dnd-pack-publish.ts <pack-id> [--prod]

import "../env.ts";
import {
  packProblems,
  publishable,
} from "@boardgames/core/games/dungeons-and-dragons/pack/problems";
import { AdventurePackSchema } from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import { getDb } from "../db.ts";
import { connectDbTarget } from "../lib/db-target.ts";
import { getPackRow, publishDraft } from "../lib/dnd-solo/store.ts";

const packId = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!packId) {
  console.error("usage: tsx src/scripts/dnd-pack-publish.ts <pack-id> [--prod]");
  process.exit(1);
}
await connectDbTarget({ writes: true, purpose: "publish a D&D adventure pack" });
const row = await getPackRow(packId);
if (!row) {
  console.error(`no pack "${packId}"`);
  process.exit(1);
}
const pack = AdventurePackSchema.parse(row.draft_json);
const problems = packProblems(pack);
if (!publishable(problems)) {
  for (const p of problems.filter((x) => x.severity === "error"))
    console.error(`✗ ${p.where}: ${p.message}`);
  process.exit(1);
}
const owner = String(
  (
    await getDb().execute({
      sql: "SELECT created_by FROM dnd_adventure_packs WHERE id = ?",
      args: [packId],
    })
  ).rows[0]?.created_by ?? "",
);
const version = await publishDraft(packId, owner);
console.log(`published ${packId} v${version}`);
process.exit(0);
