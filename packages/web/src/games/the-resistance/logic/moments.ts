import { eventLine } from "@boardgames/core/games/the-resistance/ai/brief";
import type {
  MissionCard,
  MissionResult,
  RoundEvent,
} from "@boardgames/core/games/the-resistance/record";
import { finalSuccess, passed } from "@boardgames/core/games/the-resistance/rules";
import type {
  PrivateLook,
  ResistancePlayerView,
} from "@boardgames/core/games/the-resistance/types";
import type { ArtName } from "../art";

// The table's announcements: what changed between two views that deserves a
// card over the table (a vote counted, a mission's cards turned over, the last
// team before the spies win, a Defector switch, an accusation, something only
// you saw). Pure, so a look-back or a reconnect never invents one.

export interface Moment {
  readonly key: string;
  readonly scene: ArtName;
  readonly medallion: ArtName;
  readonly title: string;
  readonly text: string;
  readonly tone: "neutral" | "good" | "bad";
  /** A mission's cards, in the order they are turned over. */
  readonly cards?: readonly MissionCard[];
  /** One picture beside the words (a Loyalty card, what you saw). */
  readonly card?: ArtName;
  readonly ms: number;
}

type View = Pick<ResistancePlayerView, "record" | "seat" | "looks" | "rejections" | "phase">;

/**
 * The revealed cards as the table sees them: counts only, so the order says
 * nothing about who played what. Successes first, the sabotage last.
 */
export function revealedCards(r: MissionResult): MissionCard[] {
  const chief = r.chiefFails ?? 0;
  const reverses = r.reverses ?? 0;
  const rogue = r.rogueSuccesses ?? 0;
  const plain = Math.max(0, r.team.length - r.fails - reverses - rogue);
  const of = (card: MissionCard, n: number) => Array.from({ length: n }, () => card);
  return [
    ...of("success", plain),
    ...of("rogue-success", rogue),
    ...of("reverse", reverses),
    ...of("fail", Math.max(0, r.fails - chief)),
    ...of("chief-fail", chief),
  ];
}

export const CARD_ART: Record<MissionCard, ArtName> = {
  success: "card-success",
  fail: "card-fail",
  "rogue-success": "card-rogue-success",
  reverse: "card-reverse",
  "chief-fail": "card-chief-fail",
};

const SEEN: Record<PrivateLook["seen"], { label: string; art: ArtName }> = {
  resistance: { label: "Resistance", art: "role-resistance" },
  spy: { label: "a Spy", art: "role-spy" },
  success: { label: "a Success card", art: "card-success" },
  fail: { label: "a Fail card", art: "card-fail" },
  "rogue-success": { label: "a Rogue Success card", art: "card-rogue-success" },
  reverse: { label: "a Reverse card", art: "card-reverse" },
  "chief-fail": { label: "a Chief Fail card", art: "card-chief-fail" },
  chief: { label: "“Chief”", art: "loyalty-chief" },
  "resistance-chief": { label: "“Resistance Chief”", art: "loyalty-chief" },
  "spy-chief": { label: "“Spy Chief”", art: "loyalty-chief" },
  "not-a-chief": { label: "“Not a Chief”", art: "loyalty-not-chief" },
};

function eventMoment(e: RoundEvent, view: View, key: string): Moment | null {
  const text = eventLine(e, view);
  if (!text) return null;
  switch (e.type) {
    case "loyalty-flip":
      return {
        key,
        scene: "scene-briefing",
        medallion: "phase-reveal",
        title: e.change ? "Change Allegiance" : "No Change",
        text,
        tone: "neutral",
        card: e.change ? "switch-change" : "switch-no-change",
        ms: 4000,
      };
    case "accusation":
    case "blame":
    case "assassination":
      return {
        key,
        scene: "scene-briefing",
        medallion: "phase-accuse",
        title:
          e.type === "assassination"
            ? "The Assassin names one"
            : e.type === "blame"
              ? "Blame"
              : "An accusation",
        text,
        tone: "neutral",
        ms: 4500,
      };
    default:
      return null;
  }
}

/** Opening card: shown once, when a game's first view arrives before any proposal. */
export function briefing(view: View, you: string): Moment | null {
  if (view.record.rounds.some((r) => r.proposals.length > 0) || view.phase === "game-over")
    return null;
  return {
    key: "briefing",
    scene: "scene-briefing",
    medallion: "phase-reveal",
    title: "The briefing",
    text: `You are: ${you}. Keep it to yourself.`,
    tone: "neutral",
    ms: 4000,
  };
}

/** What happened from `prev` to `next`, in order. */
export function momentsBetween(prev: View, next: View, names: readonly string[]): Moment[] {
  const n = (s: number) => names[s] ?? `Player ${s + 1}`;
  const out: Moment[] = [];
  next.record.rounds.forEach((round, r) => {
    const before = prev.record.rounds[r];
    round.proposals.forEach((p, i) => {
      if (!p.votes || before?.proposals[i]?.votes) return;
      const yes = p.votes.filter(Boolean).length;
      const approved = passed(p, next.record.playerCount);
      out.push({
        key: `vote:${r}:${i}`,
        scene: approved ? "scene-mission" : "scene-vote",
        medallion: approved ? "phase-mission" : "phase-vote",
        title: `${approved ? "Approved" : "Rejected"} ${yes} to ${p.votes.length - yes}`,
        text: approved
          ? `${p.team.map(n).join(", ")} leave for mission ${p.mission + 1}.`
          : `${n(p.leader)}'s team stays home. The lead passes on.`,
        tone: approved ? "good" : "bad",
        ms: 3000,
      });
    });
    const shown = before?.events?.length ?? 0;
    const events = (round.events ?? [])
      .slice(shown)
      .flatMap((e, j) => eventMoment(e, next, `event:${r}:${shown + j}`) ?? []);
    const opening = events.filter(
      (m) => m.title === "Change Allegiance" || m.title === "No Change",
    );
    out.push(...opening);
    if (round.result && !before?.result) {
      const res = round.result;
      // An accusation's flip comes after the reveal: show the cards' own verdict here.
      const success = (res.flips ?? 0) > 0 ? res.success : finalSuccess(res);
      const cards = revealedCards(res);
      out.push({
        key: `result:${r}`,
        scene: success ? "scene-success" : "scene-sabotage",
        medallion: "phase-result",
        title: `Mission ${res.mission + 1} ${success ? "succeeds" : "is sabotaged"}`,
        text: res.fails === 0 ? "Not one Fail." : `${res.fails} Fail${res.fails === 1 ? "" : "s"}.`,
        tone: success ? "good" : "bad",
        cards,
        ms: 3200 + cards.length * 450,
      });
    }
    out.push(...events.filter((m) => !opening.includes(m)));
  });
  if (next.rejections === 4 && prev.rejections < 4 && next.phase !== "game-over") {
    out.push({
      key: `hammer:${next.record.rounds.length}`,
      scene: "scene-hammer",
      medallion: "phase-vote",
      title: "The last team",
      text: "Reject a fifth team and the spies win.",
      tone: "bad",
      ms: 3500,
    });
  }
  next.looks.slice(prev.looks.length).forEach((look, j) => {
    const seen = SEEN[look.seen];
    out.push({
      key: `look:${prev.looks.length + j}`,
      scene: "scene-briefing",
      medallion: "phase-reveal",
      title: "For your eyes only",
      text: `${n(look.target)}: you saw ${seen.label}.`,
      tone: "neutral",
      card: seen.art,
      ms: 4500,
    });
  });
  return out;
}
