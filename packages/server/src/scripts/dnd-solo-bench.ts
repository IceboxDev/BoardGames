// D&D Singleplayer playtest / bench: plays a published pack through the real run service and DM.
//
//   pnpm --filter @boardgames/server exec tsx src/scripts/dnd-solo-bench.ts <pack-id> --yes [--turns=8] [--style=curious|bold|talker] [--prod]
//
// Starts a run (a quick hero + the pack's premades as companions), lets the DM open, then sends
// scripted player moves of one play style; whenever the DM pauses for a roll it presses Roll;
// whenever a battle starts the hero fights with the tactics AI (same commands the player would
// send). Prints every narration with its rolls, and a summary: turns, refusals the DM hit,
// narrations that leaked mechanics, seconds and dollars per turn. Notes → scratch/bench/dnd-solo/.
// Spends real AI money (`--yes` required).

import "../env.ts";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { nextTacticalCommand } from "@boardgames/core/games/dungeons-and-dragons/ai/tactics";
import { z } from "zod";
import { getDb } from "../db.ts";
import { parseRows } from "../lib/db-rows.ts";
import { connectDbTarget } from "../lib/db-target.ts";
import { leaksMechanics } from "../lib/dnd-solo/prompts.ts";
import {
  battleCommand,
  beginTurn,
  loadRun,
  rollForTurn,
  startRun,
} from "../lib/dnd-solo/runner.ts";
import { getTurn, listPublished, openTurn } from "../lib/dnd-solo/store.ts";

const args = process.argv.slice(2);
const packId = args.find((a) => !a.startsWith("--"));
const turns = Number(args.find((a) => a.startsWith("--turns="))?.slice(8) ?? 8);
const style = args.find((a) => a.startsWith("--style="))?.slice(8) ?? "curious";
if (!packId || !args.includes("--yes")) {
  console.error(
    "usage: tsx src/scripts/dnd-solo-bench.ts <pack-id> --yes [--turns=8] [--style=curious|bold|talker] [--prod]",
  );
  process.exit(1);
}

const MOVES: Record<string, string[]> = {
  curious: [
    "I look around carefully. What do I notice?",
    "I ask the nearest person what happened here.",
    "I examine the strangest thing in sight more closely.",
    "We follow the most promising path onward.",
    "I search the area for anything hidden.",
    "I ask my companions what they make of it.",
    "We press on toward where the trouble is.",
    "I try to find out who is behind all this.",
  ],
  bold: [
    "We head straight for the danger.",
    "I draw my weapon and advance.",
    "I kick the door open.",
    "I attack the closest enemy.",
    "We charge on ahead.",
    "I demand answers, loudly.",
    "I climb up to get a better view.",
    "We push deeper.",
  ],
  talker: [
    "I greet everyone warmly and introduce myself.",
    "I try to persuade them to help us.",
    "I ask about local rumours.",
    "I offer to help with their problem.",
    "I ask my companion to tell me about themselves.",
    "I try to calm everyone down.",
    "I bargain for a better price.",
    "I tell a joke to break the tension.",
  ],
};

await connectDbTarget({ writes: true, purpose: "D&D singleplayer bench run" });
const pack = (await listPublished()).find((p) => p.pack.meta.id === packId);
if (!pack) {
  console.error(`pack "${packId}" isn't published here`);
  process.exit(1);
}
const owner = parseRows(
  z.object({ created_by: z.string() }),
  (
    await getDb().execute({
      sql: "SELECT created_by FROM dnd_adventure_packs WHERE id = ?",
      args: [packId],
    })
  ).rows,
  "dnd_adventure_packs",
)[0]?.created_by;
if (!owner) process.exit(1);

const runId = await startRun(owner, {
  packId,
  party: [
    {
      kind: "quick",
      name: "Wren",
      speciesId: "halfling",
      classId: "rogue",
      backgroundId: "criminal",
      control: "player",
    },
    ...pack.pack.premades
      .slice(0, 2)
      .map((p) => ({ kind: "premade" as const, premadeId: p.id, control: "companion" as const })),
  ],
  options: { difficulty: "standard", narration: "standard", language: "en" },
});
console.log(`run ${runId}`);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stats = { turns: 0, seconds: 0, leaks: 0, refusals: 0, rolls: 0, battles: 0, errors: 0 };

async function settle(): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const open = await openTurn(runId);
    if (!open) return;
    if (open.status === "awaiting-roll") {
      stats.rolls += 1;
      console.log(
        `   🎲 roll asked: ${open.pending_json?.label} (${open.pending_json?.reason}) DC ${open.pending_json?.dc}`,
      );
      await rollForTurn(runId, owner as string, open.id);
    }
    await wait(1500);
  }
}

async function fight(): Promise<void> {
  for (let i = 0; i < 300; i++) {
    const loaded = await loadRun(runId, owner as string);
    const b = loaded.state.world.battle;
    if (!b) return;
    if (i === 0) stats.battles += 1;
    const actor = b.turnState.unit;
    if (loaded.state.world.units[actor]?.control !== "player") return;
    const cmd = nextTacticalCommand(loaded.state.world, actor);
    const r = await battleCommand(runId, owner as string, loaded.state.seq, cmd);
    if (r.refused)
      await battleCommand(runId, owner as string, r.view.seq, { type: "end-turn", unit: actor });
  }
}

async function report(turnId: string): Promise<void> {
  const t = await getTurn(turnId);
  if (!t) return;
  if (t.status === "error") stats.errors += 1;
  const leak = leaksMechanics(t.narration);
  if (leak) stats.leaks += 1;
  console.log(`\n▶ ${t.input_json.text}\n${t.narration}${leak ? "  ⚠ LEAK" : ""}`);
  for (const s of t.speech_json) console.log(`   ${s.name}: “${s.text}”`);
  if (t.suggestions_json.length) console.log(`   ⟶ ${t.suggestions_json.join(" | ")}`);
  if (t.error) console.log(`   ✗ ${t.error}`);
  console.log(`   ($${t.cost_usd.toFixed(3)})`);
}

const t0 = Date.now();
await settle();
const first = await getDb().execute({
  sql: "SELECT id FROM dnd_solo_turns WHERE run_id = ? ORDER BY created_at LIMIT 1",
  args: [runId],
});
if (first.rows[0]) await report(String(first.rows[0].id));
const moves = MOVES[style] ?? MOVES.curious ?? [];
for (let i = 0; i < turns; i++) {
  await fight();
  await settle();
  const loaded = await loadRun(runId, owner);
  if (loaded.state.status !== "active") break;
  const started = Date.now();
  const text = moves[i % moves.length] ?? "I look around.";
  // A finished fight starts an aftermath turn a moment later — let it land first.
  await wait(2500);
  await settle();
  try {
    const turn = await beginTurn(runId, owner, { text, to: null }).catch(async (err) => {
      if (!String(err).includes("still speaking")) throw err;
      await settle();
      return beginTurn(runId, owner, { text, to: null });
    });
    await settle();
    stats.turns += 1;
    stats.seconds += (Date.now() - started) / 1000;
    await report(turn.id);
  } catch (err) {
    console.log(`   ✗ ${String(err)}`);
    stats.errors += 1;
    await wait(2000);
  }
}
await fight();
await settle();
const final = await loadRun(runId, owner);
const spend = final.row.spend_usd;
const summary = `${new Date().toISOString()} pack=${packId} style=${style} turns=${stats.turns} rolls=${stats.rolls} battles=${stats.battles} leaks=${stats.leaks} errors=${stats.errors} avg=${(stats.seconds / Math.max(1, stats.turns)).toFixed(1)}s spend=$${spend.toFixed(2)} ($${(spend / Math.max(1, stats.turns + 1)).toFixed(3)}/turn) location=${final.state.location} status=${final.state.status} wall=${Math.round((Date.now() - t0) / 1000)}s run=${runId}`;
console.log(`\n${summary}`);
const dir = join(process.cwd(), "..", "..", "scratch", "bench", "dnd-solo");
mkdirSync(dir, { recursive: true });
appendFileSync(join(dir, "runs.log"), `${summary}\n`);
process.exit(0);
