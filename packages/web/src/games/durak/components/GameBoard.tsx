import type { Action, Card, DurakPlayerView } from "@boardgames/core/games/durak/types";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { ActionLog } from "../../../components/action-log";
import { type GameMenuItem, GameScreen, type MoveNav } from "../../../components/game-layout";
import { Button } from "../../../components/ui/Button";
import { mapDurakLog } from "../log-mapper";
import { cardsShort } from "../logic/cards";
import { inSentence, seatLabels } from "../logic/names";
import {
  attackFromSelection,
  defendTargets,
  handMode,
  playableIds,
  toggleCard,
  transferFromSelection,
  transferIds,
} from "../logic/selection";
import CardTracker from "./CardTracker";
import PlayerHand from "./PlayerHand";
import DurakTable from "./table/DurakTable";

interface GameBoardProps {
  view: DurakPlayerView;
  legalActions: Action[];
  /** Who sits where (a room's names, the AIs' labels). */
  names: readonly (string | null)[];
  images: readonly (string | null)[];
  onAction: (action: Action) => void;
  /** The player is looking back at an earlier position: no flights, no sweeps. */
  lookingBack?: boolean;
  /** A match-history replay: the phone bar's review set, stepping through the replay. */
  review?: { nav: MoveNav; menu: readonly GameMenuItem[]; notice?: ReactNode };
}

/** The seat a transfer would pass the attack to. */
function nextDefender(view: DurakPlayerView): number {
  const n = view.players.length;
  for (let k = 1; k < n; k++) {
    const seat = (view.defenderIndex + k) % n;
    if (!view.players[seat].isOut) return seat;
  }
  return view.defenderIndex;
}

export default function GameBoard({
  view,
  legalActions,
  names,
  images,
  onAction,
  lookingBack = false,
  review,
}: GameBoardProps) {
  const [picked, setSelected] = useState<number[]>([]);
  const labels = useMemo(() => seatLabels(view, names), [view, names]);
  const mode = handMode(view, legalActions);
  const playable = useMemo(() => playableIds(legalActions), [legalActions]);
  // Someone else's card in a race keeps what you picked, minus what no longer fits.
  const selected = useMemo(() => picked.filter((id) => playable.has(id)), [picked, playable]);

  // A new role (or a new bout) starts the selection over.
  const decisionKey = `${mode}:${view.defenderIndex}:${view.turnCount}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on every new decision
  useEffect(() => setSelected([]), [decisionKey]);

  const send = useCallback(
    (action: Action | null) => {
      if (!action) return;
      onAction(action);
      setSelected([]);
    },
    [onAction],
  );

  const attack = attackFromSelection(view, legalActions, selected);
  const transfer = transferFromSelection(view, legalActions, selected);
  const targets = mode === "defend" ? defendTargets(legalActions, selected) : [];
  const canTransfer = mode === "defend" && transferIds(legalActions).size > 0;
  const transferOne = (): Action | null => {
    if (transfer) return transfer;
    const only = [...transferIds(legalActions)];
    return only.length === 1 ? { type: "transfer", cardIds: only } : null;
  };

  const clickCard = (card: Card) => {
    const next = toggleCard(view, legalActions, selected, card);
    // Defending: a card that beats exactly one open card, and can't transfer, plays at once.
    if (mode === "defend" && next.length === 1 && next[0] === card.id) {
      const beats = defendTargets(legalActions, next);
      const open = view.table.filter((p) => p.defense === null).length;
      if (beats.length === 1 && open === 1 && !transferIds(legalActions).has(card.id)) {
        send({ type: "defend", attackIndex: beats[0], cardId: card.id });
        return;
      }
    }
    setSelected(next);
  };

  const dropCard = (card: Card, point: { x: number; y: number }) => {
    const el = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-drop]");
    const drop = el?.dataset.drop;
    if (!drop) return;
    if (drop.startsWith("beat-")) {
      const attackIndex = Number(drop.slice(5));
      const ok = legalActions.some(
        (a) => a.type === "defend" && a.cardId === card.id && a.attackIndex === attackIndex,
      );
      if (ok) send({ type: "defend", attackIndex, cardId: card.id });
      return;
    }
    if (drop === "transfer") {
      const ids = selected.includes(card.id) ? selected : [card.id];
      send(transferFromSelection(view, legalActions, ids));
      return;
    }
    if (mode === "lead" || mode === "throw" || mode === "pile-on") {
      const withCard = selected.includes(card.id) ? selected : [...selected, card.id];
      send(
        attackFromSelection(view, legalActions, withCard) ??
          attackFromSelection(view, legalActions, [card.id]),
      );
    }
  };

  const throwing = mode === "throw" || mode === "pile-on";
  const passLabel =
    mode === "pile-on" ? `Let ${inSentence(labels[view.defenderIndex])} take` : "Done";
  const chosen = view.hand.filter((c) => selected.includes(c.id));
  const takeCount = view.table.reduce((n, p) => n + (p.defense ? 2 : 1), 0);

  const buttons = (
    <div className="flex items-center justify-center gap-2">
      {attack && (
        <Button variant="success" size="xs" onClick={() => send(attack)}>
          {mode === "lead" ? "Attack" : "Throw in"} {cardsShort(chosen)}
        </Button>
      )}
      {mode === "defend" && transfer && (
        <Button variant="primary" size="xs" onClick={() => send(transfer)}>
          Pass on {cardsShort(chosen)} to {labels[nextDefender(view)]}
        </Button>
      )}
      {throwing && (
        <Button variant="secondary" size="xs" onClick={() => send({ type: "pass" })}>
          {passLabel}
        </Button>
      )}
      {mode === "defend" && (
        <Button variant="danger" size="xs" onClick={() => send({ type: "take" })}>
          Take {takeCount} card{takeCount === 1 ? "" : "s"}
        </Button>
      )}
      {selected.length > 0 && (
        <Button variant="ghost" size="xs" onClick={() => setSelected([])}>
          Clear
        </Button>
      )}
    </div>
  );

  return (
    <GameScreen
      background="bg-surface-950"
      mode={review ? "review" : "live"}
      nav={review?.nav}
      menu={review?.menu}
      notice={review?.notice}
      leftSidebarTitle="Card count"
      leftSidebarLabel="Cards"
      leftSidebar={<CardTracker view={view} labels={labels} />}
      sidebar={<ActionLog blocks={mapDurakLog(view.actionLog, labels)} />}
      fan={
        <PlayerHand
          hand={view.hand}
          trumpSuit={view.trumpSuit}
          playable={playable}
          selected={selected}
          onClick={clickCard}
          onDrop={dropCard}
          disabled={mode === "wait"}
        />
      }
      fanActions={mode === "wait" ? null : buttons}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <DurakTable
          view={view}
          labels={labels}
          images={images}
          still={lookingBack}
          targets={targets}
          onTarget={(attackIndex) => {
            if (selected.length === 1) {
              send({ type: "defend", attackIndex, cardId: selected[0] });
            }
          }}
          transferTo={canTransfer ? labels[nextDefender(view)] : null}
          onTransfer={() => send(transferOne())}
        />
      </div>
    </GameScreen>
  );
}
