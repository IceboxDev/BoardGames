// Counts how often the (removed, 2026-12-16) evil self-exposure filter would drop an evil bot's
// raw public line, from scratch/ai-traces/*.jsonl. Run from packages/server:
//   pnpm exec tsx ../../research/blood-on-the-clocktower/runs/exposure-count.mts ../../scratch/ai-traces/<day>.jsonl …
// Needs a checkout before the removal (givesAwayEvil is gone from sanitize.ts since).
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { givesAwayEvil } from "@boardgames/core/src/games/blood-on-the-clocktower/online/ai/sanitize.ts";

const files = process.argv.slice(2);
const c = { evilCalls: 0, publicLines: 0, dropped: 0, byKind: {} as Record<string, [number, number]>, byPrompt: {} as Record<string, [number, number]> };
const samples: string[] = [];
for (const f of files) {
  const rl = createInterface({ input: createReadStream(f), crlfDelay: Infinity });
  for await (const l of rl) {
    if (!l.includes('"feature":"botc"') && !l.includes('"botc"')) continue;
    let r: any; try { r = JSON.parse(l); } catch { continue; }
    const key: string = r.meta?.key ?? "";
    const kind = key.split(":")[0];
    if (!["floor", "nominate", "whisper-reply", "talk"].includes(kind)) continue;
    const m = /You were told you are the (.+?) \((minion|demon|townsfolk|outsider), evil\)/.exec(r.user ?? "");
    if (!m) continue;
    const brief: any = { you: { alignment: "evil", characterType: m[2], character: m[1] } };
    let out: any = r.output; if (typeof out === "string") { try { out = JSON.parse(out); } catch { continue; } }
    if (!out || typeof out !== "object") continue;
    c.evilCalls++;
    const texts: string[] = [];
    if (typeof out.say === "string") texts.push(out.say);
    if (typeof out.accusation === "string") texts.push(out.accusation);
    for (const t of texts) {
      const p = r.meta?.prompt ?? "?";
      c.publicLines++;
      c.byKind[kind] ??= [0, 0]; c.byKind[kind][0]++;
      c.byPrompt[p] ??= [0, 0]; c.byPrompt[p][0]++;
      if (givesAwayEvil(t, brief)) {
        c.dropped++; c.byKind[kind][1]++; c.byPrompt[p][1]++;
        samples.push(`[${p} ${m[1]}] ${t.slice(0, 200)}`);
      }
    }
  }
}
console.log(JSON.stringify(c, null, 1));
(await import("node:fs")).writeFileSync("dropped.txt", samples.join("\n"));
