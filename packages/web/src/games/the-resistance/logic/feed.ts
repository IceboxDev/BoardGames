import { eventLine } from "@boardgames/core/games/the-resistance/ai/brief";
import type {
  MissionResult,
  ProposalRecord,
  ResistanceRecord,
  RoundEvent,
} from "@boardgames/core/games/the-resistance/record";
import { finalSuccess, passed } from "@boardgames/core/games/the-resistance/rules";
import type { ResistancePlayerView } from "@boardgames/core/games/the-resistance/types";

// The table's one feed: what was said and what happened, in the order it
// happened. Every record entry notes how many lines had been said when it
// was made (`talk`), so talk and moves interleave exactly; an older record
// without those marks lists its moves first, round by round.

export type FeedItem =
  | { kind: "round"; key: string; round: number }
  | { kind: "talk"; key: string; seat: number; text: string }
  | { kind: "proposal"; key: string; proposal: ProposalRecord }
  | { kind: "votes"; key: string; proposal: ProposalRecord; approved: boolean }
  | { kind: "result"; key: string; result: MissionResult; success: boolean }
  | { kind: "event"; key: string; event: RoundEvent; text: string };

type Timed = { item: FeedItem; t: number };

export function buildFeed(view: Pick<ResistancePlayerView, "record" | "seat">): FeedItem[] {
  const record: ResistanceRecord = view.record;
  const timed: Timed[] = [];
  let t = 0;
  const push = (item: FeedItem, at: number | undefined) => {
    t = Math.max(t, at ?? t);
    timed.push({ item, t });
  };
  record.rounds.forEach((round, r) => {
    push(
      { kind: "round", key: `r${r}`, round: r },
      round.proposals[0]?.talk ?? round.events?.[0]?.talk,
    );
    const events = round.events ?? [];
    const eventsAt = (at: number) => events.filter((e) => e.at === at);
    round.proposals.forEach((p, i) => {
      for (const [j, e] of eventsAt(i).entries()) {
        const text = eventLine(e, view);
        if (text) push({ kind: "event", key: `r${r}e${i}.${j}`, event: e, text }, e.talk);
      }
      push({ kind: "proposal", key: `r${r}p${i}`, proposal: p }, p.talk);
      if (p.votes) {
        push(
          {
            kind: "votes",
            key: `r${r}v${i}`,
            proposal: p,
            approved: passed(p, record.playerCount),
          },
          p.votedTalk,
        );
      }
    });
    const after = eventsAt(round.proposals.length);
    const resultAt = round.result?.talk;
    // Events after the vote: those before the reveal, the result, then the rest.
    const before = after.filter((e) => resultAt === undefined || (e.talk ?? 0) <= resultAt);
    const later = after.filter((e) => !before.includes(e));
    const pushEvents = (list: RoundEvent[], tag: string) => {
      for (const [j, e] of list.entries()) {
        const text = eventLine(e, view);
        if (text) push({ kind: "event", key: `r${r}${tag}${j}`, event: e, text }, e.talk);
      }
    };
    pushEvents(before, "a");
    if (round.result) {
      push(
        {
          kind: "result",
          key: `r${r}res`,
          result: round.result,
          success: finalSuccess(round.result),
        },
        round.result.talk,
      );
    }
    pushEvents(later, "z");
  });

  const talk = record.talk ?? [];
  const out: FeedItem[] = [];
  let k = 0;
  for (const [i, line] of talk.entries()) {
    while (k < timed.length && (timed[k]?.t ?? 0) <= i) out.push((timed[k++] as Timed).item);
    out.push({ kind: "talk", key: `t${i}`, seat: line.seat, text: line.text });
  }
  while (k < timed.length) out.push((timed[k++] as Timed).item);
  return out;
}
