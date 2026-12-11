// One-off: record the table rules on match 191 (Durak, 2026-11-29). Run only
// after the SCENARIO_MAX = 128 build is deployed — the live server parses
// outcome_json with the old 64-character cap.
//   pnpm exec tsx _durak_191.ts --prod            (dry run)
//   pnpm exec tsx _durak_191.ts --prod --apply
import "dotenv/config";
import { createClient } from "@libsql/client";
import { describeDbTarget, resolveDbTarget } from "./src/lib/db-target";

const apply = process.argv.includes("--apply");
const target = resolveDbTarget({ argv: process.argv, env: process.env, writes: apply });
console.log(describeDbTarget(target, "durak match 191"));
const db = createClient({ url: target.url, authToken: target.authToken });
const FROM = "Everyone throws in · Passing";
const TO = "Everyone throws in · Passing · Hand limit · Any time · Quickest first · Too late";

const { rows } = await db.execute({
  sql: "select outcome_json from match_results where id = 191 and game_slug = 'durak'",
  args: [],
});
const before = String(rows[0]?.outcome_json ?? "");
const outcome = JSON.parse(before);
console.log("BEFORE scenario:", outcome.scenario);
if (outcome.scenario !== FROM) throw new Error("scenario is not what was expected; stopping");
const after = JSON.stringify({ ...outcome, scenario: TO });
if (!apply) {
  console.log("AFTER (dry run):", TO);
  process.exit(0);
}
const res = await db.execute({
  sql: "update match_results set outcome_json = ?, updated_at = datetime('now') where id = 191 and outcome_json = ?",
  args: [after, before],
});
console.log("rows updated:", res.rowsAffected);
const check = await db.execute({
  sql: "select outcome_json from match_results where id = 191",
  args: [],
});
console.log("AFTER scenario:", JSON.parse(String(check.rows[0].outcome_json)).scenario);
