/**
 * Module evidence for the Solver's spy-set worlds.
 *
 * Worlds stay sets of STARTING spies (exact: at most 210 of them). What the
 * modules add is folded in as certainties: a loyalty a seat looked at, a
 * Chief card an investigation showed, a Hunter or Deep Agent who revealed
 * themselves. Loyalties a Defector switch or a Blame swap could have changed
 * are left out — a world can't say who switched.
 */

import type { ResistanceRecord, Role } from "../record";
import type { ResistancePlayerView } from "../types";
import type { KnownLoyalty, Perspective } from "./posterior";

/** Change Allegiance flips up to and including round `r`. */
function swapsThrough(record: ResistanceRecord, r: number): number {
  return record.rounds
    .slice(0, r + 1)
    .flatMap((x) => x.events ?? [])
    .filter((e) => e.type === "loyalty-flip" && e.change).length;
}

/** Seats a correct Blame swapped, with the round it happened in. */
function blameSwaps(record: ResistanceRecord): { seats: number[]; round: number } | null {
  for (const [r, round] of record.rounds.entries()) {
    for (const e of round.events ?? []) {
      if (e.type === "blame" && e.correct) return { seats: [e.seat, e.target], round: r };
    }
  }
  return null;
}

/** Loyalties the whole table knows: Hunters who accused, a Deep Agent who blamed. */
export function publicLoyalties(record: ResistanceRecord): KnownLoyalty[] {
  const out: KnownLoyalty[] = [];
  for (const round of record.rounds) {
    for (const e of round.events ?? []) {
      if (e.type === "accusation") out.push({ seat: e.hunter, role: e.side });
      if (e.type === "blame") out.push({ seat: e.seat, role: "spy" });
    }
  }
  return dedupe(out);
}

function dedupe(known: KnownLoyalty[]): KnownLoyalty[] {
  const seen = new Map<number, Role>();
  for (const k of known) if (!seen.has(k.seat)) seen.set(k.seat, k.role);
  return [...seen].map(([seat, role]) => ({ seat, role }));
}

/** What a seat's own looks proved about STARTING loyalties. */
export function lookedLoyalties(view: ResistancePlayerView): KnownLoyalty[] {
  const out: KnownLoyalty[] = [];
  const defector = Boolean(view.variants.modules?.defector);
  const blame = blameSwaps(view.record);
  for (const look of view.looks) {
    const swapped = defector && swapsThrough(view.record, look.round) % 2 === 1;
    const blamed = blame !== null && look.round >= blame.round && blame.seats.includes(look.target);
    if (swapped || blamed) continue;
    if (look.seen === "resistance" || look.seen === "spy") {
      out.push({ seat: look.target, role: look.seen });
    } else if (look.seen === "spy-chief") {
      out.push({ seat: look.target, role: "spy" });
    } else if (look.seen === "resistance-chief") {
      out.push({ seat: look.target, role: "resistance" });
    }
  }
  return out;
}

/**
 * The Solver's perspective for a seat's view: its loyalty, the spies its
 * reveal proved, and everything its looks and the table's reveals proved.
 * A seat whose own loyalty switched reasons as the side it STARTED on.
 */
export function perspectiveOf(view: ResistancePlayerView): Perspective {
  const known = dedupe([...publicLoyalties(view.record), ...lookedLoyalties(view)]);
  if (view.role === null || view.seat < 0) return { kind: "public", known };
  const started = view.character ? startingRole(view) : view.role;
  return {
    kind: "seat",
    seat: view.seat,
    role: started,
    knownSpies: view.knownSpies.filter((s) => s !== view.seat || started === "spy"),
    known: known.filter((k) => k.seat !== view.seat),
  };
}

function startingRole(view: ResistancePlayerView): Role {
  const c = view.character;
  if (c === "defector-resistance") return "resistance";
  if (c === "defector-spy") return "spy";
  // Blame swapped characters: the seat started as the other card's side.
  const blame = blameSwaps(view.record);
  if (blame?.seats.includes(view.seat) && view.role) {
    return view.role === "spy" ? "resistance" : "spy";
  }
  return view.role ?? "resistance";
}
