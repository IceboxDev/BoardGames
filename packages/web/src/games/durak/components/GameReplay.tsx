import { durakManifest } from "@boardgames/core/games/durak/manifest";
import { buildPlayerView } from "@boardgames/core/games/durak/player-view";
import {
  type DurakReplay,
  parseDurakReplay,
  type ReplayStep,
  replaySteps,
} from "@boardgames/core/games/durak/replay";
import type { Action } from "@boardgames/core/games/durak/types";
import { strategyLabel } from "@boardgames/core/machines/manifest";
import type { MatchSummary } from "@boardgames/core/protocol";
import { useMemo } from "react";
import { playbackNav } from "../../../components/game-layout";
import { ReplayControls, replaySpeedItems, useReplayPlayback } from "../../../components/replay";
import useDocumentTitle from "../../../hooks/useDocumentTitle";
import { useMediaQuery, WIDE_BOARD_QUERY } from "../../../hooks/useMediaQuery";
import type { ReplayProps } from "../../types";
import { cardsShort } from "../logic/cards";
import GameBoard from "./GameBoard";

/** Each seat's name: the person's, or the AI's label. */
function namesOf(replay: DurakReplay, match: MatchSummary | undefined): string[] {
  return replay.strategies.map((strategy, seat) => {
    const s = match?.seats.find((x) => x.seat === seat);
    if (s?.kind === "human" && s.name) return s.name;
    if (strategy) return strategyLabel(durakManifest, strategy) ?? strategy;
    return `Player ${seat + 1}`;
  });
}

function describe(step: ReplayStep, prev: ReplayStep | undefined, names: readonly string[]) {
  if (!step.move || !prev) return "The deal";
  const action: Action = step.move.action;
  const actor = step.move.seat;
  const s = prev.state;
  const name = (seat: number | null) => (seat === null ? "" : (names[seat] ?? `Seat ${seat + 1}`));
  const cards = (ids: readonly number[]) =>
    cardsShort(
      ids
        .map((id) => s.players[actor].hand.find((c) => c.id === id))
        .filter((c) => c !== undefined),
    );
  const bout = `Bout ${s.turnCount + 1}`;
  switch (action.type) {
    case "attack":
      return `${bout} · ${name(actor)} ${s.phase === "attack" ? "leads" : "throws in"} ${cards(action.cardIds)}`;
    case "defend": {
      const attack = s.table[action.attackIndex]?.attack;
      return `${bout} · ${name(actor)} beats ${attack ? cardsShort([attack]) : ""} with ${cards([action.cardId])}`;
    }
    case "transfer":
      return `${bout} · ${name(actor)} passes it on with ${cards(action.cardIds)}`;
    case "take":
      return `${bout} · ${name(actor)} takes`;
    case "pass":
      return `${bout} · ${name(actor)} is done`;
  }
}

/** Re-simulate the record; a game played under an earlier ruleset no longer replays. */
function stepsOf(replay: DurakReplay | null): { steps: ReplayStep[]; stale: boolean } {
  if (!replay) return { steps: [], stale: false };
  try {
    return { steps: replaySteps(replay), stale: false };
  } catch {
    return { steps: [], stale: true };
  }
}

/** A finished game from Match History, move by move on the same table, from the viewer's seat. */
export default function GameReplay({ game, match, onBack }: ReplayProps) {
  const replay = useMemo(() => parseDurakReplay(game), [game]);
  const { steps, stale } = useMemo(() => stepsOf(replay), [replay]);
  const playback = useReplayPlayback(steps.length);
  // Phones: the scrubber sits above the phone bar (its buttons are the bar's).
  const wide = useMediaQuery(WIDE_BOARD_QUERY);
  const names = useMemo(() => (replay ? namesOf(replay, match) : []), [replay, match]);
  const seat = match?.viewerSeat ?? (replay ? Math.max(0, replay.strategies.indexOf(null)) : 0);
  useDocumentTitle(
    replay ? `Replay · ${replay.strategies.length} players · Durak` : "Replay · Durak",
  );

  if (stale || (!replay && game)) {
    return (
      <p className="p-4 text-sm text-fg-muted">
        This game was recorded before replays were kept and can't be shown move by move.
      </p>
    );
  }
  if (!replay || steps.length === 0) {
    return <p className="p-4 text-sm text-fg-muted">This replay cannot be shown.</p>;
  }
  const step = steps[playback.stepIndex];
  const view = buildPlayerView(step.state, seat);
  const controls = (
    <ReplayControls
      playback={playback}
      description={describe(step, steps[playback.stepIndex - 1], names)}
      className="border-t border-line px-3 py-2"
    />
  );
  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <GameBoard
          view={view}
          legalActions={[]}
          names={names.map((n, i) => (i === seat ? "You" : n))}
          images={names.map(() => null)}
          onAction={() => {}}
          review={{
            nav: playbackNav(playback),
            menu: [
              ...(onBack
                ? [
                    {
                      id: "back-to-history",
                      label: "Back to history",
                      group: "end" as const,
                      onSelect: onBack,
                    },
                  ]
                : []),
              ...replaySpeedItems(playback),
            ],
            notice: wide ? undefined : controls,
          }}
        />
      </div>
      {wide && controls}
    </div>
  );
}
