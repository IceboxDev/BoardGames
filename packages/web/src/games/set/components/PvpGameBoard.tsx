import type { SetPvpAction, SetPvpPlayerView } from "@boardgames/core/games/set/pvp-machine";
import type { PlayerId } from "@boardgames/core/games/set/pvp-types";
import { useEffect } from "react";
import { GameScreen } from "../../../components/game-layout";
import { Button } from "../../../components/ui/Button";
import CardGrid from "./CardGrid";
import SelectionTimer from "./SelectionTimer";
import type { SelectionColor } from "./SetCard";
import StatRow from "./StatRow";

interface PvpGameBoardProps {
  view: SetPvpPlayerView;
  playerIndex: number;
  opponentName: string;
  /** "+3" may be asked for (or withdrawn) now. */
  canPlusThree: boolean;
  send: (action: SetPvpAction) => void;
}

export default function PvpGameBoard({
  view,
  playerIndex,
  opponentName,
  canPlusThree,
  send,
}: PvpGameBoardProps) {
  const me = playerIndex as PlayerId;
  const opp = (1 - playerIndex) as PlayerId;
  const myState = view.players[me];
  const oppState = view.players[opp];

  const isSelecting = view.activePlayer !== null;
  const iAmSelecting = view.activePlayer === me;
  const oppIsSelecting = view.activePlayer === opp;
  const canCallSet = !isSelecting;

  // Keyboard: Space or S to call SET
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.key === " " || e.key === "s" || e.key === "S") && canCallSet) {
        e.preventDefault();
        send({ type: "CALL_SET" });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [canCallSet, send]);

  const selectionColor: SelectionColor = iAmSelecting ? "yellow" : "emerald";

  // "+3": both players must ask; no penalty. Older saved views have no votes.
  const votes = view.plusThreeVotes ?? [];
  const iAsked = votes.includes(me);
  const oppAsked = votes.includes(opp);
  const plusThreeLabel = iAsked ? "Withdraw +3" : oppAsked ? "+3 (they agree)" : "+3 cards";
  const plusThree = (
    <Button
      variant={oppAsked && !iAsked ? "solid" : "secondary"}
      tone={oppAsked && !iAsked ? "amber" : undefined}
      size="sm"
      disabled={!canPlusThree}
      aria-pressed={iAsked}
      title="No SET on the table? Both players ask, and three more cards are dealt"
      onClick={() => send({ type: "PLUS_THREE" })}
    >
      {plusThreeLabel} · {votes.length}/2
    </Button>
  );
  const callSet = (
    <Button
      variant="solid"
      tone="accent"
      size="sm"
      disabled={!canCallSet}
      onClick={() => send({ type: "CALL_SET" })}
      className="font-extrabold tracking-pill active:scale-95"
    >
      SET!
    </Button>
  );

  return (
    <GameScreen
      notice={
        <div className="flex items-center justify-center gap-2 py-1">
          {callSet}
          {plusThree}
        </div>
      }
      leftSidebarTitle="You"
      leftSidebar={
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <StatRow label="SETs" value={String(myState.score)} color="text-green-400" />
          <StatRow label="Penalties" value={String(myState.penalties)} color="text-red-400" />
          <StatRow label="Net" value={String(myState.score - myState.penalties)} />
          <StatRow label="Deck" value={String(view.deckRemaining)} color="text-fg-muted" />

          {iAmSelecting && (
            <div className="border-t border-line pt-3">
              <p className="text-xs font-semibold leading-snug text-yellow-300">Select 3 cards</p>
            </div>
          )}

          <div className="flex-1" />

          <Button
            variant="solid"
            tone="accent"
            size="lg"
            block
            disabled={!canCallSet}
            onClick={() => send({ type: "CALL_SET" })}
            className="text-lg font-extrabold tracking-wider active:scale-95"
          >
            SET!
          </Button>

          <div className="flex justify-center">{plusThree}</div>

          <p className="text-center text-3xs text-fg-disabled">
            or press{" "}
            <kbd className="rounded bg-surface-700 px-1.5 py-0.5 font-mono text-fg-secondary">
              Space
            </kbd>
          </p>
        </div>
      }
    >
      {/* Opponent bar */}
      <div
        className={`flex shrink-0 items-center justify-between rounded-lg px-4 py-2 ${
          oppIsSelecting ? "border border-emerald-500/40 bg-emerald-900/30" : "bg-surface-800/60"
        }`}
      >
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-fg-secondary">{opponentName}</span>
          {oppIsSelecting && (
            <span className="animate-pulse text-xs font-semibold text-emerald-400">
              Selecting...
            </span>
          )}
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="font-bold text-green-400">{oppState.score} SETs</span>
          <span className="font-bold text-red-400">{oppState.penalties} Pen</span>
          <span className="font-semibold text-fg-secondary">
            Net {oppState.score - oppState.penalties}
          </span>
        </div>
      </div>

      {/* Timer bar (shown when anyone is selecting) */}
      {isSelecting && view.selectionDeadline > 0 && (
        <div className="shrink-0">
          <SelectionTimer deadline={view.selectionDeadline} />
        </div>
      )}

      {/* Message */}
      {view.message && (
        <div className="shrink-0 text-center">
          <p
            className={`text-xs font-semibold ${
              view.message.includes("found") ? "text-green-400" : "text-red-400"
            }`}
          >
            {view.message}
          </p>
        </div>
      )}

      {/* Card grid */}
      <div className="min-h-0 flex-1">
        <CardGrid
          slots={view.slots}
          selected={new Set(view.selected)}
          onToggle={(id) => send({ type: "SELECT_CARD", cardId: id })}
          disabled={!iAmSelecting}
          hintedCardId={null}
          selectionColor={selectionColor}
        />
      </div>
    </GameScreen>
  );
}
