// A bot's brief: everything it knows, in words, built from ITS OWN player
// view only (never the game state) plus what is proven from its seat.

import { CHARACTERS } from "../characters";
import { PLOT_CARDS } from "../plot-cards";
import type { ChiefCard, MissionCard, ResistanceRecord, RoundEvent } from "../record";
import type { SightingKind } from "../reveal";
import { failsNeeded, finalSuccess, passed, tablePosition, teamSizeFor } from "../rules";
import { defaultAssumptions } from "../solver/assumptions";
import { deductions } from "../solver/deductions";
import { perspectiveOf } from "../solver/evidence";
import type { ModelEnv } from "../solver/model";
import { analyze } from "../solver/posterior";
import { rankSpyTeams, rankTeams } from "../solver/recommend";
import type { ResistancePlayerView } from "../types";
import { nameOf } from "./asks";
import { type Temperament, temperamentLines } from "./temperament";
import type { PlayerBrief, ResistanceTuning, SeatBrief } from "./types";
import { DEFAULT_TUNING } from "./types";

/** Talk lines the brief carries (the newest). */
export const TALK_IN_BRIEF = 40;

const SIGHTING: Record<SightingKind, string> = {
  spy: "a spy (you saw them in the reveal)",
  "spy-chief": "the Spy Chief (a spy; you saw them in the reveal)",
  commander: "the Commander (you saw them in the reveal)",
  "commander-or-false": "the Commander or the False Commander (one of these two)",
  "resistance-chief": "a Resistance Chief (you saw them in the reveal)",
  coordinator: "the Coordinator (Resistance; you saw them in the reveal)",
  "deep-agent": "the Deep Agent (a spy who doesn't know the others)",
  "deep-agent-or-pretender": "the Deep Agent — or the Pretender posing as one",
  "spy-defector": "the spy Defector (may switch sides from round 3)",
  defector: "the other Defector",
};

const CARD: Record<MissionCard, string> = {
  success: "Success",
  fail: "Fail",
  "rogue-success": "Rogue Success",
  reverse: "Reverse",
  "chief-fail": "Chief Fail",
};

const CHIEF: Record<ChiefCard, string> = {
  chief: "a Chief",
  "resistance-chief": "the Resistance Chief",
  "spy-chief": "the Spy Chief",
  "not-a-chief": "not a Chief",
};

function seen(v: string): string {
  if (v === "resistance" || v === "spy") return v === "spy" ? "a SPY" : "Resistance";
  if (v in CARD) return `played ${CARD[v as MissionCard]}`;
  if (v in CHIEF) return CHIEF[v as ChiefCard];
  return v;
}

/** The rules in play, one line each. */
export function rulesOf(view: ResistancePlayerView): string[] {
  const v = view.variants;
  const m = v.modules;
  const out = [
    `Base game at ${view.playerCount}: the Resistance wins with 3 successful missions, the spies with 3 failures or 5 rejected teams in one round.` +
      (view.playerCount >= 7 ? " Mission 4 needs two Fails to fail." : ""),
  ];
  if (v.targeting)
    out.push(
      "Targeting: the leader picks which mission to attempt; mission 5 opens after two successes.",
    );
  if (v.blindSpies) out.push("Blind Spies: spies don't know each other.");
  if (v.plotCards)
    out.push("The Plot Thickens: each round's first leader deals plot cards to others.");
  if (m.assassin)
    out.push(
      "Assassin: if the Resistance wins three missions, the Assassin may name the Commander to steal the game.",
    );
  if (m.trapper)
    out.push("Trapper: teams are one bigger; the leader looks at one card and sets it aside.");
  if (m.defector)
    out.push("Defector: from round 3 a Loyalty card may swap the two Defectors' sides.");
  if (m.rogue)
    out.push(
      "Rogue Agent: a Rogue wins alone with a Rogue Success at the right moment; a watched Rogue can't play it.",
    );
  if (m.sergeant) out.push("Sergeant: a team member may turn another member's card over.");
  if (m.inquisitor)
    out.push(
      "Inquisitor: after missions 2–4 the token holder looks at a loyalty and passes the token.",
    );
  if (m.reverser) out.push("Reverser: exactly one Reverse card flips a mission's result.");
  if (m.hunter)
    out.push(
      "Hunter: on the third success/failure a Hunter must name the other side's Chief; investigations reveal Chiefs.",
    );
  return out;
}

export function eventLine(
  e: RoundEvent,
  view: Pick<ResistancePlayerView, "record" | "seat">,
): string | null {
  const n = (s: number) => nameOf(view, s);
  switch (e.type) {
    case "loyalty-flip":
      return e.change
        ? "A Change Allegiance card was drawn: the Defectors swapped sides."
        : "The Loyalty card: no change.";
    case "plot-draw":
      return `${n(e.leader)} drew plot cards: ${e.cards.map((c) => PLOT_CARDS[c].label).join(", ")}.`;
    case "plot-give":
      return `${n(e.from)} gave ${PLOT_CARDS[e.card].label} to ${n(e.to)}.`;
    case "plot-play": {
      const what = PLOT_CARDS[e.card].label;
      const on = e.target !== undefined ? ` on ${n(e.target)}` : "";
      const took = e.took ? ` (took ${PLOT_CARDS[e.took].label})` : "";
      const saw =
        e.seen !== undefined && e.viewer === view.seat ? ` — you saw ${seen(e.seen)}` : "";
      return `${n(e.seat)} used ${what}${on}${took}.${saw}`;
    }
    case "plot-pass":
      return null;
    case "sergeant":
      return e.target === null
        ? `${n(e.sergeant)} (Sergeant) switched nobody's card.`
        : `${n(e.sergeant)} (Sergeant) switched ${n(e.target)}'s card.${e.seen && e.sergeant === view.seat ? ` You saw it had chosen ${CARD[e.seen]}.` : ""}`;
    case "trapper":
      return `${n(e.leader)} set aside ${n(e.target)}'s card.${e.seen && e.leader === view.seat ? ` You saw ${CARD[e.seen]}.` : ""}`;
    case "inquisitor":
      return `${n(e.holder)} used the Inquisitor on ${n(e.target)}.${e.seen && e.holder === view.seat ? ` You saw ${seen(e.seen)}.` : ""}`;
    case "investigation":
      return `${n(e.investigator)} investigated ${n(e.target)}.${e.shown && e.investigator === view.seat ? ` You were shown: ${CHIEF[e.shown]}.` : ""}`;
    case "accusation":
      return `${n(e.hunter)} revealed as the ${e.side === "resistance" ? "Resistance" : "Spy"} Hunter and accused ${n(e.target)}: ${e.correct ? "RIGHT" : "wrong"}.`;
    case "blame":
      return `${n(e.seat)} revealed as the Deep Agent and blamed ${n(e.target)}: ${e.correct ? "the Pretender — they swapped" : "not the Pretender"}.`;
    case "assassination":
      return `${n(e.assassin)} assassinated ${n(e.target)}: ${e.correct ? "the Commander" : "not the Commander"}.`;
  }
}

/** Each round in a few lines. */
export function historyOf(view: ResistancePlayerView): string[] {
  const rec: ResistanceRecord = view.record;
  const n = (s: number) => nameOf(view, s);
  const out: string[] = [];
  rec.rounds.forEach((round, r) => {
    out.push(`Round ${r + 1}:`);
    const events = round.events ?? [];
    const eventsAt = (at: number) =>
      events.filter((e) => e.at === at).flatMap((e) => eventLine(e, view) ?? []);
    round.proposals.forEach((p, i) => {
      for (const line of eventsAt(i)) out.push(`  ${line}`);
      const votes = p.votes
        ? ` Approve: ${p.votes.flatMap((v, s) => (v ? [n(s)] : [])).join(", ") || "nobody"}; reject: ${p.votes.flatMap((v, s) => (v ? [] : [n(s)])).join(", ") || "nobody"}.`
        : " (vote open)";
      const verdict = p.votes
        ? p.overturnedBy !== undefined
          ? ` Approved, then overturned by ${n(p.overturnedBy)}'s No Confidence.`
          : passed(p, rec.playerCount)
            ? " APPROVED."
            : " Rejected."
        : "";
      const tokens = [
        p.sergeant !== undefined ? `Sergeant ${n(p.sergeant)}` : null,
        p.investigator !== undefined ? `Investigator ${n(p.investigator)}` : null,
        p.watch !== undefined ? `Watch on ${n(p.watch)}` : null,
      ].filter(Boolean);
      out.push(
        `  ${n(p.leader)} proposed ${p.team.map(n).join(", ")} for mission ${p.mission + 1}.${tokens.length ? ` (${tokens.join(", ")})` : ""}${votes}${verdict}`,
      );
    });
    for (const line of eventsAt(round.proposals.length)) out.push(`  ${line}`);
    const res = round.result;
    if (res) {
      const extras = [
        res.reverses ? `${res.reverses} Reverse` : null,
        res.chiefFails ? `${res.chiefFails} of them Chief Fails` : null,
        res.rogueSuccesses ? `${res.rogueSuccesses} Rogue Success` : null,
        res.spotlight
          ? `${n(res.spotlight.seat)}'s card was in the spotlight: ${CARD[res.spotlight.card]}`
          : null,
        res.setAside !== undefined ? `${n(res.setAside)}'s card set aside` : null,
      ].filter(Boolean);
      out.push(
        `  Mission ${res.mission + 1} (${res.team.map(n).join(", ")}): ${res.fails} Fail${res.fails === 1 ? "" : "s"} → ${finalSuccess(res) ? "SUCCESS" : "FAILED"}${res.flips ? " (after an accusation flipped it)" : ""}.${extras.length ? ` ${extras.join("; ")}.` : ""}`,
      );
    }
  });
  return out;
}

/** What this seat knows about each other seat, in words. */
export function knownAbout(view: ResistancePlayerView, seat: number): string[] {
  const out: string[] = [];
  for (const s of view.sightings) if (s.seat === seat) out.push(SIGHTING[s.as]);
  if (
    view.knownSpies.includes(seat) &&
    seat !== view.seat &&
    !view.sightings.some((s) => s.seat === seat)
  ) {
    out.push("a spy");
  }
  for (const l of view.looks) {
    if (l.target !== seat) continue;
    out.push(`round ${l.round + 1} look (${l.source.replace(/-/g, " ")}): ${seen(String(l.seen))}`);
  }
  const revealed = view.seats[seat]?.revealedAs;
  if (revealed) out.push(`publicly revealed as ${CHARACTERS[revealed].label}`);
  return out;
}

function situationOf(view: ResistancePlayerView): string {
  const pos = tablePosition(view.record);
  const n = view.playerCount;
  const next = pos.openMissions[0] ?? 0;
  const needs = failsNeeded(n, next) === 2 ? " (two Fails needed)" : "";
  return `Mission ${pos.successes + pos.fails + 1} of 5. Successes ${pos.successes}, failures ${pos.fails}. Rejected teams this round: ${pos.rejections} of 5${pos.rejections === 4 ? " — THE HAMMER: rejecting this one hands the spies the game" : ""}. Leader: ${nameOf(view, view.leader)}. Next team size: ${teamSizeFor(n, next, view.variants)}${needs}.`;
}

/**
 * What is certain, and nothing more: no odds, no ranked teams. Everything else
 * is for the bot to judge from the votes and the talk. A spy who knows its
 * partners gets what the TABLE can prove — the facts its story has to fit.
 */
function provenFacts(view: ResistancePlayerView): PlayerBrief["proven"] {
  try {
    const informed = view.role === "spy" && view.knownSpies.length > 1;
    const analysis = analyze(
      view.record,
      defaultAssumptions(),
      informed ? undefined : perspectiveOf(view),
    );
    const facts = deductions(
      analysis,
      analysis.snapshots.length - 1,
      (s) => nameOf(view, s),
      informed ? undefined : view.seat,
    )
      .filter((d) => d.certainty === "proven" && d.kind !== "contradiction")
      .map((d) => d.text);
    return {
      by: informed ? "table" : "you",
      facts,
      ...(view.variants.modules?.defector ? { asDealt: true as const } : {}),
    };
  } catch {
    return undefined;
  }
}

/** The `odds` arm: spy chances and the best teams from this seat. */
function solverRead(
  view: ResistancePlayerView,
): { pSpy: number[]; read: string; bestTeams: { names: string[]; pSuccess: number }[] } | null {
  try {
    const env: ModelEnv = {
      playerCount: view.playerCount,
      blindSpies: view.variants.blindSpies,
      assumptions: defaultAssumptions(),
    };
    const analysis = analyze(view.record, env.assumptions, perspectiveOf(view));
    const snap = analysis.snapshots.at(-1);
    if (!snap || snap.alive === 0) return null;
    const pos = tablePosition(view.record);
    const situation = { successes: pos.successes, fails: pos.fails, rejections: pos.rejections };
    const spySide = view.role === "spy" && view.knownSpies.length > 1;
    const ranked = spySide
      ? (() => {
          const pub = analyze(view.record, env.assumptions);
          const ps = pub.snapshots.at(-1);
          return ps ? rankSpyTeams(pub, ps, view.knownSpies, pos.openMissions, situation, env) : [];
        })()
      : rankTeams(analysis, snap, pos.openMissions, situation, env, view.seat);
    const bestTeams = ranked.slice(0, 3).map((t) => ({
      names: t.team.map((s) => nameOf(view, s)),
      pSuccess: Math.round((spySide ? 1 - t.pSuccess : t.pSuccess) * 100) / 100,
    }));
    const top = snap.pSpy
      .map((p, s) => ({ s, p }))
      .filter((x) => x.s !== view.seat)
      .sort((a, b) => b.p - a.p)
      .slice(0, 3)
      .map((x) => `${nameOf(view, x.s)} ${Math.round(x.p * 100)}%`);
    const read = `${snap.aliveCore} spy line-ups are still possible. Most suspicious from your seat: ${top.join(", ")}.${spySide ? " Best teams are ranked by how likely they FAIL (for your side), and still look clean to the Resistance." : " Best teams are ranked by their chance to succeed."}`;
    return { pSpy: [...snap.pSpy], read, bestTeams };
  } catch {
    return null;
  }
}

export function buildBrief(
  view: ResistancePlayerView,
  language: "en" | "de" = "en",
  tuning: ResistanceTuning = DEFAULT_TUNING,
  temperament?: Temperament,
): PlayerBrief {
  const character = view.character ?? (view.role === "spy" ? "spy" : "resistance");
  const info = CHARACTERS[character];
  const solver = tuning.solver === "odds" ? solverRead(view) : null;
  const proven = tuning.solver === "facts" ? provenFacts(view) : undefined;
  const table: SeatBrief[] = Array.from({ length: view.playerCount }, (_, seat) => ({
    seat,
    name: nameOf(view, seat),
    ...(seat === view.seat ? { you: true as const } : {}),
    known: seat === view.seat ? [] : knownAbout(view, seat),
    ...(solver && seat !== view.seat
      ? { pSpy: Math.round((solver.pSpy[seat] ?? 0) * 100) / 100 }
      : {}),
    plotCards: (view.seats[seat]?.plotCards ?? []).map((c) => PLOT_CARDS[c].label),
  }));
  const talk = (view.record.talk ?? [])
    .slice(-TALK_IN_BRIEF)
    .map((t) => `${nameOf(view, t.seat)}: ${t.text}`);
  return {
    language,
    playerCount: view.playerCount,
    you: {
      seat: view.seat,
      name: nameOf(view, view.seat),
      character: info.label,
      side: view.role ?? info.side,
      power: info.power,
    },
    rules: rulesOf(view),
    table,
    situation: situationOf(view),
    history: historyOf(view),
    talk,
    ...(temperament ? { temperament: temperamentLines(temperament) } : {}),
    ...(proven ? { proven } : {}),
    ...(solver ? { solver: { read: solver.read, bestTeams: solver.bestTeams } } : {}),
  };
}
