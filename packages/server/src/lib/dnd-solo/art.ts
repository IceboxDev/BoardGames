// The pipeline's art stage: a cover, a scene per location, art under each battle map, and
// portraits for the premades and the named NPCs — generated once per adventure, never per turn.
//
// Images live on disk next to the draft (`scratch/dnd-packs/<pack>/art/<key>.webp`) and the
// draft points at them as `local:<key>`. Publishing uploads them into the target database's
// file store (kind `adventure-art`) and swaps each reference for its file id, so a pack
// reviewed on staging publishes to production without generating anything twice.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AdventurePack } from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import sharp from "sharp";
import { generateImage } from "../ai/image.ts";
import { insertFile } from "../dnd-files-db.ts";

const STYLE =
  "Painterly fantasy illustration in the style of a classic tabletop adventure module: rich matte-painting brushwork, warm lamplight and deep shadow, muted earthy palette with one accent colour, no people at a table, no dice, no text.";

export interface ArtJob {
  readonly key: string;
  readonly prompt: string;
  readonly aspect: "16:9" | "1:1" | "3:4";
  readonly label: string;
}

function clip(s: string, n: number): string {
  return s.replace(/\s+/g, " ").trim().slice(0, n);
}

/** Every image the pack should have (keys are stable, so a re-run only fills what's missing). */
export function artPlan(pack: AdventurePack): ArtJob[] {
  const jobs: ArtJob[] = [];
  jobs.push({
    key: "cover",
    label: "cover",
    aspect: "16:9",
    prompt: `${STYLE}\nCover art for the adventure "${pack.meta.title}": ${clip(pack.meta.tagline, 240)} ${clip(pack.meta.blurb, 500)}`,
  });
  for (const l of pack.locations) {
    jobs.push({
      key: `scene-${l.id}`,
      label: `scene ${l.name}`,
      aspect: "16:9",
      prompt: `${STYLE}\nAn establishing view of a place: ${l.name}. ${clip(l.readAloud || l.description, 900)} Light: ${l.light}. Seen at eye level, as a traveller arriving.`,
    });
    if (l.map) {
      const legend =
        "Map legend for the layout: '#' walls, 'T' trees or pillars, 'o' low cover, 'O' high obstacles, '~' rough ground, 'w'/'W' water, 'D'/'d' doors, '.' open floor.";
      jobs.push({
        key: `map-${l.id}`,
        label: `battle map ${l.name}`,
        aspect: l.map.width >= l.map.height ? "16:9" : "3:4",
        prompt: `${STYLE}\nA top-down battle map seen straight from above (orthographic, no perspective, no grid lines, no tokens) of: ${l.name}. ${clip(l.description, 500)} Follow this layout, top row first, each character one 5-foot square:\n${l.map.rows.join("\n")}\n${legend}`,
      });
    }
  }
  for (const p of pack.premades) {
    jobs.push({
      key: `portrait-${p.id}`,
      label: `portrait ${p.builder.name}`,
      aspect: "3:4",
      prompt: `${STYLE}\nA head-and-shoulders portrait of ${p.builder.name}, a ${p.builder.speciesId} ${p.builder.classId}: ${clip(p.persona, 400)}`,
    });
  }
  for (const n of pack.npcs) {
    jobs.push({
      key: `npc-${n.id}`,
      label: `portrait ${n.name}`,
      aspect: "3:4",
      prompt: `${STYLE}\nA head-and-shoulders portrait of ${n.name}, ${n.role}. ${clip(n.appearance, 400)} ${clip(n.personality, 200)}`,
    });
  }
  return jobs;
}

/** Point the draft at the images that exist on disk. */
export function attachArt(pack: AdventurePack, artDir: string): AdventurePack {
  const has = (key: string) => existsSync(join(artDir, `${key}.webp`));
  const ref = (key: string) => (has(key) ? `local:${key}` : null);
  return {
    ...pack,
    meta: { ...pack.meta, art: ref("cover") ?? pack.meta.art },
    locations: pack.locations.map((l) => ({
      ...l,
      scene: ref(`scene-${l.id}`) ?? l.scene,
      mapArt: ref(`map-${l.id}`) ?? l.mapArt,
    })),
    premades: pack.premades.map((p) => ({ ...p, portrait: ref(`portrait-${p.id}`) ?? p.portrait })),
    npcs: pack.npcs.map((n) => ({ ...n, portrait: ref(`npc-${n.id}`) ?? n.portrait })),
  };
}

/** Generate what's missing. Returns how many images were made. */
export async function generateArt(
  pack: AdventurePack,
  artDir: string,
  opts: { only?: (job: ArtJob) => boolean; log?: (line: string) => void } = {},
): Promise<number> {
  mkdirSync(artDir, { recursive: true });
  let made = 0;
  let failedInARow = 0;
  for (const job of artPlan(pack)) {
    if (opts.only && !opts.only(job)) continue;
    const file = join(artDir, `${job.key}.webp`);
    if (existsSync(file)) continue;
    try {
      const raw = await generateImage(job.prompt, { aspect: job.aspect });
      const webp = await sharp(raw)
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      writeFileSync(file, webp);
      made += 1;
      failedInARow = 0;
      opts.log?.(`[art] ${job.label}: ok (${Math.round(webp.length / 1024)} KB)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      opts.log?.(`[art] ${job.label}: failed — ${msg.slice(0, 300)}`);
      // The model itself can't be reached (no access, no key, no credit): stop, don't try 25 more.
      failedInARow += 1;
      if (failedInARow >= 3) throw new Error(`three images failed in a row (${msg.slice(0, 160)})`);
      if (
        /not have access|not configured|no image model|unauthori[sz]ed|forbidden|credit|quota|403|401|model_not_found/i.test(
          msg,
        )
      ) {
        throw new Error(
          `the image model is unavailable — ${msg.slice(0, 200)}. Set AI_MODEL_DND_ART (e.g. openai:gpt-image-2).`,
        );
      }
    }
  }
  return made;
}

/**
 * Upload every `local:` image into the current database's file store and return the pack with
 * file ids in their place. References whose file is missing on disk are cleared.
 */
export async function uploadArt(
  pack: AdventurePack,
  artDir: string,
  ownerUserId: string,
): Promise<AdventurePack> {
  const cache = new Map<string, string>();
  const swap = async (ref: string | null): Promise<string | null> => {
    if (!ref?.startsWith("local:")) return ref;
    const key = ref.slice("local:".length);
    const hit = cache.get(key);
    if (hit) return hit;
    const file = join(artDir, `${key}.webp`);
    if (!existsSync(file)) return null;
    const bytes = readFileSync(file);
    const id = await insertFile({
      userId: ownerUserId,
      campaignId: null,
      kind: "adventure-art",
      filename: `${pack.meta.id}-${key}.webp`,
      base64: bytes.toString("base64"),
      sizeBytes: bytes.length,
    });
    cache.set(key, id);
    return id;
  };
  const locations = [];
  for (const l of pack.locations)
    locations.push({ ...l, scene: await swap(l.scene), mapArt: await swap(l.mapArt) });
  const premades = [];
  for (const p of pack.premades) premades.push({ ...p, portrait: await swap(p.portrait) });
  const npcs = [];
  for (const n of pack.npcs) npcs.push({ ...n, portrait: await swap(n.portrait) });
  return {
    ...pack,
    meta: { ...pack.meta, art: await swap(pack.meta.art) },
    locations,
    premades,
    npcs,
  };
}
