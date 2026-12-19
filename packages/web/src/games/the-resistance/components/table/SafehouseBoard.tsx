import { teamSizeFor } from "@boardgames/core/games/the-resistance/rules";
import type {
  ResistanceAction,
  ResistanceClientAction,
  ResistancePlayerView,
} from "@boardgames/core/games/the-resistance/types";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { GameActionBar, type GameMenuItem, GameScreen } from "../../../../components/game-layout";
import { Button, ErrorAlert } from "../../../../components/ui";
import { cn } from "../../../../lib/cn";
import { artUrl, boardBackdrop } from "../../art";
import { overlayFor, phaseOf, statusOf } from "../../logic/board";
import { useMoments } from "../../logic/useMoments";
import { Announcement } from "./Announcement";
import { DecisionOverlay } from "./DecisionOverlay";
import { Feed, FloorButton } from "./Feed";
import { MissionBoard } from "./MissionBoard";
import { RoleRail } from "./RoleRail";
import { SafehouseTable } from "./SafehouseTable";

// The live table. Votes, team picks and discussions are answered from the
// action bar (one line of buttons, the same height in every step); every
// other choice opens over the board. The table, the status line and the
// rails never move: only what's on them changes.

const PHASE_LABEL: Record<ReturnType<typeof phaseOf>, string> = {
  reveal: "Reveal",
  plot: "Plot",
  propose: "Team",
  discuss: "Talk",
  vote: "Vote",
  mission: "Mission",
  result: "Result",
  accuse: "Accuse",
};

function samePick(a: readonly number[], b: readonly number[]): boolean {
  return (
    a.length === b.length &&
    [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i])
  );
}

export function SafehouseBoard({
  view,
  legal,
  names,
  pictures,
  isAiThinking,
  error,
  onAction,
  menu,
  lookingBack = false,
  onFinale,
}: {
  view: ResistancePlayerView;
  legal: readonly ResistanceAction[];
  names: readonly string[];
  pictures: readonly (string | undefined)[];
  isAiThinking: boolean;
  error: string | null;
  onAction: (a: ResistanceClientAction) => void;
  menu?: readonly GameMenuItem[];
  /** Showing a past position: nothing is announced. */
  lookingBack?: boolean;
  /** The game is over and its last announcement has been shown. */
  onFinale?: () => void;
}) {
  const { current: moment, dismiss } = useMoments(view, names, lookingBack);
  // The last mission's cards are turned over before the debrief opens. The
  // timer lets this view's own announcements queue first.
  const over = view.phase === "game-over" && !lookingBack;
  useEffect(() => {
    if (!over || moment || !onFinale) return;
    const t = setTimeout(onFinale, 50);
    return () => clearTimeout(t);
  }, [over, moment, onFinale]);
  const step = view.step;
  const proposals = legal.filter(
    (a): a is Extract<ResistanceAction, { type: "propose" }> => a.type === "propose",
  );
  const missions = useMemo(() => [...new Set(proposals.map((p) => p.mission))].sort(), [proposals]);
  const [mission, setMission] = useState<number | null>(null);
  const [pick, setPick] = useState<number[]>([]);
  const picking = proposals.length > 0;
  const chosenMission =
    mission !== null && missions.includes(mission) ? mission : (missions[0] ?? null);
  const size =
    chosenMission === null ? 0 : teamSizeFor(view.playerCount, chosenMission, view.variants);
  // A new proposal step starts with an empty pick.
  const stepId = `${view.record.rounds.length}:${view.record.rounds.at(-1)?.proposals.length ?? 0}:${step.kind}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: stepId is the trigger, not a value read
  useEffect(() => {
    setPick([]);
    setMission(null);
  }, [stepId]);

  const proposal = picking
    ? proposals.find((p) => p.mission === chosenMission && samePick(p.team, pick))
    : undefined;
  const last = view.record.rounds.at(-1)?.proposals.at(-1);
  const onTable = picking ? pick : step.kind === "propose" ? [] : (last?.team ?? []);
  const lastVotes =
    last?.votes &&
    (step.kind === "discuss" ||
      step.kind === "plot-window" ||
      step.kind === "play" ||
      step.kind === "propose")
      ? last.votes
      : null;
  const togglePick = (seat: number) =>
    setPick((p) =>
      p.includes(seat) ? p.filter((s) => s !== seat) : p.length < size ? [...p, seat] : p,
    );

  const has = (type: ResistanceAction["type"]) => legal.some((a) => a.type === type);
  const voted = step.kind === "vote" && view.myVote !== null;
  const ready = legal.find((a) => a.type === "ready");
  const blame = legal.filter((a) => a.type === "blame");
  const [blaming, setBlaming] = useState(false);
  useEffect(() => {
    if (blame.length === 0) setBlaming(false);
  }, [blame.length]);

  const current =
    step.kind === "propose"
      ? chosenMission
      : last && view.phase !== "game-over"
        ? last.mission
        : null;

  const buttons: ReactNode = (
    <>
      {picking && (
        <>
          {missions.length > 1 &&
            missions.map((m) => (
              <Button
                key={m}
                size="sm"
                variant={m === chosenMission ? "primary" : "secondary"}
                onClick={() => setMission(m)}
              >
                Mission {m + 1}
              </Button>
            ))}
          <Button size="sm" disabled={!proposal} onClick={() => proposal && onAction(proposal)}>
            Propose {pick.length}/{size}
          </Button>
        </>
      )}
      {has("vote") && (
        <>
          <Button
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-500"
            onClick={() => onAction({ type: "vote", approve: true })}
          >
            {artUrl("vote-approve") ? (
              <img src={artUrl("vote-approve")} alt="" className="size-5" />
            ) : (
              "✓"
            )}{" "}
            Approve
          </Button>
          <Button
            size="sm"
            className="bg-rose-700 hover:bg-rose-600"
            onClick={() => onAction({ type: "vote", approve: false })}
          >
            {artUrl("vote-reject") ? (
              <img src={artUrl("vote-reject")} alt="" className="size-5" />
            ) : (
              "✗"
            )}{" "}
            Reject
          </Button>
        </>
      )}
      {voted && !has("vote") && (
        <Button size="sm" variant="secondary" disabled>
          You voted {view.myVote ? "Approve" : "Reject"}
        </Button>
      )}
      {ready && (
        <Button size="sm" onClick={() => onAction(ready)}>
          {step.kind === "discuss" && step.topic === "team" ? "Call the vote" : "Ready"}
        </Button>
      )}
      {blame.length > 0 && (
        <Button size="sm" variant="secondary" onClick={() => setBlaming(true)}>
          Blame…
        </Button>
      )}
    </>
  );
  const overlayLegal = blaming ? blame : legal;
  // A choice waits for the announcement on the table (a tap sends it away).
  const showOverlay = !moment && (blaming || overlayFor(view, legal));
  const phase = phaseOf(step);

  return (
    <GameScreen
      backdrop={boardBackdrop()}
      leftSidebar={<RoleRail view={view} names={names} legal={legal} />}
      leftSidebarLabel="You"
      sidebar={<Feed view={view} names={names} pictures={pictures} onAction={onAction} />}
      sidebarTitle="Table"
      menu={menu}
      actionBar={<GameActionBar>{buttons}</GameActionBar>}
      // Always there on a phone, empty or not: the table above it never moves.
      notice={
        <div className="flex min-h-11 flex-wrap items-center justify-center gap-2 py-1">
          {buttons}
          {/* On a phone the feed is a sheet: "Hear X" sits with the answers. */}
          {step.kind === "discuss" && <FloorButton view={view} names={names} onAction={onAction} />}
        </div>
      }
    >
      <div className="flex h-8 shrink-0 items-center justify-center gap-2">
        {artUrl(`phase-${phase}` as "phase-vote") ? (
          <img src={artUrl(`phase-${phase}` as "phase-vote")} alt="" className="size-7" />
        ) : (
          <span className="rounded-full bg-surface-800 px-2 text-2xs font-semibold tracking-label text-fg-secondary uppercase">
            {PHASE_LABEL[phase]}
          </span>
        )}
        <p
          className={cn(
            "truncate text-sm",
            view.actors.includes(view.seat) ? "font-semibold text-amber-200" : "text-fg-secondary",
          )}
        >
          {statusOf(view, names)}
          {isAiThinking && !view.actors.includes(view.seat) && (
            <span className="ml-2 animate-pulse">…</span>
          )}
        </p>
      </div>
      {error && <ErrorAlert message={error} />}
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <SafehouseTable
          view={view}
          names={names}
          pictures={pictures}
          marks={{ team: new Set(onTable), pickable: picking, votes: lastVotes }}
          onPick={picking ? togglePick : undefined}
          center={<MissionBoard view={view} current={current} />}
          over={<Announcement moment={moment} onDismiss={dismiss} />}
        />
      </div>
      {showOverlay && (
        <DecisionOverlay
          view={view}
          legal={overlayLegal}
          onAction={(a) => {
            setBlaming(false);
            onAction(a);
          }}
        />
      )}
    </GameScreen>
  );
}
