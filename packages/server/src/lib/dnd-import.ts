// Importing an adventure module PDF into the DM tool — stage 1 of the adventure pipeline.
//
// One code path for the DM tool's upload route (POST /api/dnd/campaigns, which runs it in the
// background) and the admin's pipeline CLI (scripts/dnd-adventure.ts, which awaits it): store the
// PDF (chunked), extract the campaign's waypoints and NPC cards in parallel, then the read-aloud
// templates. The result is a ready DM-tool campaign — the Companion — and the curated material the
// Singleplayer / Multiplayer pack compile builds on.

import { randomUUID } from "node:crypto";
import type { Campaign } from "@boardgames/core/protocol";
import {
  getCampaignFileId,
  insertCampaign,
  setCampaignError,
  setCampaignFile,
  setCampaignReady,
} from "./dnd-campaigns-db.ts";
import {
  type CampaignExtraction,
  extractCampaign,
  extractNpcs,
  extractReadAloudNodes,
} from "./dnd-extract.ts";
import { insertFile, renameFile } from "./dnd-files-db.ts";
import { replaceNodeTemplates } from "./dnd-node-templates-db.ts";
import { insertNpcs } from "./dnd-npcs-db.ts";

/** "Area 4: Forgotten Shrine" / "Part 3" / "Chapter 2": each enumerated series must ascend. */
export function inModuleOrder(titles: readonly string[]): boolean {
  for (const prefix of ["area", "part", "chapter"]) {
    // One series per label in front of the word ("Dockside Area 3" and "Old Ruins Area 3" are
    // different maps), and a series may start again at 1 (each map numbers its own areas).
    const series = new Map<string, number[]>();
    for (const t of titles) {
      const m = t.match(new RegExp(`^(.*?)\\b${prefix}\\s+(\\d+)`, "i"));
      if (!m) continue;
      const key = (m[1] ?? "").trim().toLowerCase();
      const list = series.get(key) ?? [];
      list.push(Number(m[2]));
      series.set(key, list);
    }
    for (const seq of series.values()) {
      for (let i = 1; i < seq.length; i++) {
        const current = seq[i];
        const previous = seq[i - 1];
        if (current === undefined || previous === undefined) return false;
        if (prefix === "area" && current === 1 && previous > 1) continue; // a new map's numbering
        if (current <= previous) return false;
      }
    }
  }
  return true;
}

/**
 * The module's waypoints, in module order: retried (up to `attempts`) while any enumerated
 * Area/Part/Chapter series comes back out of order; the last attempt is kept either way.
 */
export async function extractInOrder(
  pdfDataUri: string,
  filename: string,
  attempts = 3,
  log: (line: string) => void = () => {},
): Promise<CampaignExtraction> {
  let last: CampaignExtraction | null = null;
  for (let i = 1; i <= attempts; i++) {
    last = await extractCampaign(pdfDataUri, filename);
    if (inModuleOrder(last.checkpoints.map((c) => c.title))) return last;
    log(`[import] waypoints out of module order (attempt ${i}/${attempts}) — retrying`);
  }
  if (!last) throw new Error("no extraction");
  return last;
}

function dataUriBase64(pdfDataUri: string): string {
  return pdfDataUri.slice(pdfDataUri.indexOf(",") + 1);
}

export function pdfSizeBytes(pdfDataUri: string): number {
  return Math.floor(((pdfDataUri.length - pdfDataUri.indexOf(",") - 1) * 3) / 4);
}

export interface ImportInput {
  readonly userId: string;
  readonly filename: string;
  /** `data:application/pdf;base64,…` */
  readonly pdfDataUri: string;
  readonly log?: (line: string) => void;
  /** Turn the extraction error into the message stored on the campaign row. */
  readonly errorMessage?: (err: unknown) => string;
}

/** Create the campaign row (status `processing`). The row is the job. */
export async function createImportRow(input: ImportInput): Promise<Campaign> {
  return insertCampaign({
    id: randomUUID(),
    userId: input.userId,
    sourceFilename: input.filename,
    sourceSizeBytes: pdfSizeBytes(input.pdfDataUri),
  });
}

export interface ImportResult {
  readonly campaignId: string;
  readonly ok: boolean;
  readonly error: string | null;
  readonly npcs: number;
  readonly templates: number;
}

/**
 * Run the import for a row made by `createImportRow`. Never throws: a failed extraction is
 * recorded on the row (`error`) and returned. A failed NPC or read-aloud pass degrades to none.
 */
export async function runImport(campaign: Campaign, input: ImportInput): Promise<ImportResult> {
  const ref = { id: campaign.id, userId: input.userId };
  const log = input.log ?? (() => {});
  const sizeBytes = pdfSizeBytes(input.pdfDataUri);
  // The PDF first, so NPC re-extraction, the Sources screen and the pack compile all work even
  // if the extraction below fails.
  try {
    const fileId = await insertFile({
      userId: input.userId,
      campaignId: campaign.id,
      kind: "module",
      filename: input.filename,
      base64: dataUriBase64(input.pdfDataUri),
      sizeBytes,
    });
    await setCampaignFile(ref, fileId);
  } catch (err) {
    console.error("[dnd] failed to persist module PDF (campaign continues)", err);
  }
  let npcCount = 0;
  let templateCount = 0;
  try {
    const [extracted, npcs] = await Promise.all([
      extractInOrder(input.pdfDataUri, input.filename, 3, log),
      extractNpcs(input.pdfDataUri, input.filename).catch((err) => {
        console.error("[dnd] npc extraction failed (campaign continues)", err);
        return [];
      }),
    ]);
    await setCampaignReady(ref, extracted);
    log(
      `[import] "${extracted.title}": ${extracted.checkpoints.length} waypoints, ${npcs.length} NPC cards`,
    );
    try {
      const storedFileId = await getCampaignFileId(campaign.id, input.userId);
      if (storedFileId)
        await renameFile({ id: storedFileId, userId: input.userId }, `${extracted.title}.pdf`);
    } catch (err) {
      console.error("[dnd] module rename failed (continuing)", err);
    }
    await insertNpcs(campaign.id, input.userId, npcs);
    npcCount = npcs.length;
    try {
      const blocks = await extractReadAloudNodes(
        input.pdfDataUri,
        input.filename,
        extracted.checkpoints,
      );
      await replaceNodeTemplates(campaign.id, input.userId, blocks);
      templateCount = blocks.length;
      log(`[import] ${blocks.length} read-aloud templates`);
    } catch (err) {
      console.error("[dnd] read-aloud extraction failed (campaign continues)", err);
    }
    return {
      campaignId: campaign.id,
      ok: true,
      error: null,
      npcs: npcCount,
      templates: templateCount,
    };
  } catch (err) {
    const message = input.errorMessage ? input.errorMessage(err) : String(err).slice(0, 500);
    try {
      await setCampaignError(ref, message);
    } catch (dbErr) {
      console.error("[dnd] failed to record campaign error", dbErr);
    }
    return {
      campaignId: campaign.id,
      ok: false,
      error: message,
      npcs: npcCount,
      templates: templateCount,
    };
  }
}
