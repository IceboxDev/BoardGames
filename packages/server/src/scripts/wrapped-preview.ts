// READ-ONLY dry run of Board Games Wrapped against real data.
//
// Loads the period exactly as the admin's "build draft" does, composes every
// member's story through the production code path, and prints it as text —
// so the numbers can be checked against people you know before building for
// real. Writes nothing and calls no AI.
//
//   pnpm --filter @boardgames/server exec tsx src/scripts/wrapped-preview.ts
//   pnpm --filter @boardgames/server exec tsx src/scripts/wrapped-preview.ts --user=<id|name> --end=2026-12-14
//   … --summary        one line per member (slides, archetype, awards)
//   … --prod           against production (read-only)
//   … --json=<file>    also write the matching members' stories as JSON (for a visual check)

import "../env.ts";
import { writeFileSync } from "node:fs";
import { composeWrapped } from "@boardgames/core/wrapped/compose";
import { createClient } from "@libsql/client";
import { describeDbTarget, resolveDbTarget } from "../lib/db-target.ts";
import { loadWrappedInputs } from "../lib/wrapped/load.ts";

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit?.slice(name.length + 3);
}

async function main() {
  // Its own read-only client, not initDb: the preview reads only the source
  // tables, so it works before the database has the wrapped tables.
  const target = resolveDbTarget({ argv: process.argv, env: process.env, writes: false });
  console.log(describeDbTarget(target, "preview Wrapped"));
  const db = createClient({ url: target.url, authToken: target.authToken });
  const year = Number(arg("year") ?? new Date().getFullYear());
  const end = arg("end") ?? `${year}-12-31`;
  const who = arg("user")?.toLowerCase();
  const started = Date.now();
  const inputs = await loadWrappedInputs(db, { year, start: `${year}-01-01`, end });
  const loadedMs = Date.now() - started;
  const result = composeWrapped(inputs);
  console.log(
    `[wrapped] ${inputs.members.length} members, ${inputs.nights.length} nights, ${inputs.matches.length} matches (all time), ${inputs.activity.length} activity rows · load ${loadedMs} ms, compose ${Date.now() - started - loadedMs} ms`,
  );
  console.log(
    `[wrapped] awards: ${result.awards.map((a) => `${a.name} → ${inputs.people[a.userId]?.name} (${a.valueLabel})`).join("; ")}`,
  );

  const dump: Record<string, unknown> = {};
  for (const member of inputs.members) {
    if (who && member.id.toLowerCase() !== who && !member.name.toLowerCase().includes(who))
      continue;
    const composed = result.members[member.id];
    const { slides } = composed.story;
    dump[member.id] = composed.story;
    if (process.argv.includes("--summary")) {
      console.log(
        `${member.name.padEnd(24)} ${String(slides.length).padStart(3)} slides · ${composed.archetype.name} · ${composed.awards.map((a) => a.name).join(", ")}`,
      );
      continue;
    }
    console.log(
      `\n══ ${member.name} (${member.id}) — ${slides.length} slides, ${composed.archetype.name}`,
    );
    for (const s of slides) {
      if (s.chapter === "group" && s.kind !== "chapter") continue;
      const extra =
        s.kind === "stat"
          ? ` [${s.value}${s.unit ? ` ${s.unit}` : ""}${s.rank ? ` · #${s.rank.place}/${s.rank.of}` : ""}]`
          : s.kind === "ranking" || s.kind === "chart"
            ? ` [${s.items.map((i) => `${i.label}: ${i.valueLabel}`).join(", ")}]`
            : "";
      const text = s.kind === "verdict" ? s.text : s.headline;
      console.log(
        `  ${s.chapter.padEnd(12)} ${s.id.padEnd(30)} ${text}${s.body ? ` — ${s.body}` : ""}${extra}`,
      );
    }
  }
  const jsonPath = arg("json");
  if (jsonPath) {
    writeFileSync(jsonPath, JSON.stringify(dump, null, 2));
    console.log(`[wrapped] wrote ${Object.keys(dump).length} stories to ${jsonPath}`);
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
