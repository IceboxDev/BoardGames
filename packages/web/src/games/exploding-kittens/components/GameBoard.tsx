import { sortHand } from "@boardgames/core/games/exploding-kittens/deck";
import {
  getActiveDecider,
  getLegalActions,
  getValidCombos,
} from "@boardgames/core/games/exploding-kittens/rules";
import type {
  Action,
  Card as CardData,
  GameState,
} from "@boardgames/core/games/exploding-kittens/types";
import {
  CARD_COLORS,
  CARD_EMOJI,
  CARD_LABELS,
} from "@boardgames/core/games/exploding-kittens/types";
import { type ReactNode, useMemo, useState } from "react";
import { ActionLog } from "../../../components/action-log";
import { CardDeck } from "../../../components/CardDeck";
import { type GameMenuItem, GameScreen, type MoveNav } from "../../../components/game-layout";
import { PromptRow } from "../../../components/game-layout/PromptRow";
import { type PlayerEntry, PlayerListPanel } from "../../../components/SidePanel";
import { AiThinkingIndicator } from "../../../components/ui";
import { Button } from "../../../components/ui/Button";
import { DEBUG_LAYOUT } from "../../../lib/debug";
import { getCardImageUrl, getCardSkin } from "../assets/card-art";
import cardBackUrl from "../assets/card-back.webp";
import { mapEKLog, type SeatNaming } from "../log-mapper";
import Card from "./Card";
import DefuseDialog, { ReinsertDialog } from "./DefuseDialog";
import DiscardPile from "./DiscardPile";
import FavorDialog from "./FavorDialog";
import NopeWindow from "./NopeWindow";
import PeekOverlay from "./PeekOverlay";
import PlayerHand from "./PlayerHand";
import StealDialog from "./StealDialog";

interface GameBoardProps {
  state: GameState;
  /** This player's seat. A replay views from seat 0. */
  myIndex?: number;
  /** Who sits at each seat ("You", room names, AI labels). */
  seatNames?: readonly string[];
  onAction?: (action: Action) => void;
  replayMode?: boolean;
  stepDescription?: string;
  /** Live: the player is looking back at an earlier position — nothing to answer. */
  lookingBack?: boolean;
  /** A match-history replay: the phone bar's review set, stepping through the replay. */
  review?: { nav: MoveNav; menu: readonly GameMenuItem[]; notice?: ReactNode };
}

export default function GameBoard({
  state,
  myIndex = 0,
  seatNames,
  onAction,
  replayMode = false,
  stepDescription,
  lookingBack = false,
  review,
}: GameBoardProps) {
  const viewerIndex = replayMode ? 0 : myIndex;
  const naming: SeatNaming = {
    isMe: (seat) => !replayMode && seat === viewerIndex,
    nameOf: (seat) =>
      !replayMode && seat === viewerIndex
        ? "You"
        : (seatNames?.[seat] ??
          (state.players[seat]?.type === "human" ? `Player ${seat + 1}` : `AI ${seat}`)),
  };
  const activeDecider = getActiveDecider(state);
  // An earlier position (replay, or looking back live) is shown, never answered.
  const frozen = replayMode || lookingBack;
  const isHumanTurn = !frozen && activeDecider === viewerIndex && state.phase !== "game-over";

  const showNopeWindow = !frozen && state.phase === "nope-window" && activeDecider === viewerIndex;

  const showExploding = !frozen && state.phase === "exploding" && activeDecider === viewerIndex;

  const showReinserting = !frozen && state.phase === "reinserting" && activeDecider === viewerIndex;

  const showFavor = !frozen && state.phase === "resolving-favor" && activeDecider === viewerIndex;

  const showChoosingTarget =
    !frozen && state.phase === "choosing-target" && activeDecider === viewerIndex;

  const showChoosingCardName =
    !frozen && state.phase === "choosing-card-name" && activeDecider === viewerIndex;

  const showPeek = !frozen && state.phase === "peeking" && activeDecider === viewerIndex;

  const showDiscardPick =
    !frozen && state.phase === "choosing-discard" && activeDecider === viewerIndex;

  const isActionPhaseForHuman = !frozen && state.phase === "action-phase" && isHumanTurn;

  // Selection state (lifted from PlayerHand for action-bar buttons)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const player = state.players[viewerIndex >= 0 ? viewerIndex : state.currentPlayerIndex];
  const legalActions = useMemo(
    () => (isActionPhaseForHuman ? getLegalActions(state) : []),
    [state, isActionPhaseForHuman],
  );
  const playableCardIds = useMemo(
    () =>
      new Set(
        legalActions
          .filter((a): a is Action & { type: "play-card" } => a.type === "play-card")
          .map((a) => a.cardId),
      ),
    [legalActions],
  );
  const combos = useMemo(() => getValidCombos(sortHand(player.hand)), [player.hand]);
  const selectedCombo = useMemo(() => {
    if (selectedIds.size < 2) return null;
    return combos.find(
      (c) => c.cardIds.length === selectedIds.size && c.cardIds.every((id) => selectedIds.has(id)),
    );
  }, [selectedIds, combos]);
  const canDraw = legalActions.some((a) => a.type === "end-action-phase");
  const singleSelected = selectedIds.size === 1 && playableCardIds.has(Array.from(selectedIds)[0]);

  function toggleCard(card: CardData) {
    if (!isActionPhaseForHuman) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(card.id)) next.delete(card.id);
      else next.add(card.id);
      return next;
    });
  }

  function handlePlaySingle() {
    if (selectedIds.size !== 1 || !onAction) return;
    const cardId = Array.from(selectedIds)[0];
    if (playableCardIds.has(cardId)) {
      setSelectedIds(new Set());
      onAction({ type: "play-card", cardId });
    }
  }

  function handlePlayCombo() {
    if (!selectedCombo || !onAction) return;
    setSelectedIds(new Set());
    onAction({ type: "play-combo", cardIds: selectedCombo.cardIds });
  }

  function handleDraw() {
    if (!onAction) return;
    setSelectedIds(new Set());
    onAction({ type: "end-action-phase" });
  }

  const dispatch = onAction ?? (() => {});

  const replayFanActions = replayMode ? (
    <div className="flex items-center gap-2">
      <span className="text-xs text-fg-secondary">{stepDescription ?? ""}</span>
    </div>
  ) : undefined;

  return (
    <GameScreen
      mode={review ? "review" : "live"}
      nav={review?.nav}
      menu={review?.menu}
      notice={review?.notice}
      sidebar={<ActionLog blocks={mapEKLog(state.actionLog ?? [], naming)} />}
      leftSidebarLabel="Players"
      leftSidebar={
        <PlayerListPanel
          turnCount={state.turnCount}
          players={state.players.map(
            (p): PlayerEntry => ({
              index: p.index,
              label: naming.nameOf(p.index),
              handCount: p.hand.length,
              alive: p.alive,
              isActive: p.index === state.currentPlayerIndex && p.alive,
            }),
          )}
          extra={
            state.turnsRemaining > 1 ? (
              <span className="text-3xs text-amber-400">{state.turnsRemaining} turns left</span>
            ) : undefined
          }
        />
      }
      fan={
        viewerIndex >= 0 && !replayMode ? (
          <PlayerHand
            hand={player.hand}
            selectedIds={selectedIds}
            onToggleCard={toggleCard}
            disabled={!isActionPhaseForHuman}
          />
        ) : undefined
      }
      fanActions={
        replayMode ? (
          replayFanActions
        ) : isActionPhaseForHuman ? (
          <div className="flex items-center justify-center gap-2">
            {singleSelected && (
              <Button variant="success" size="xs" onClick={handlePlaySingle}>
                Play Card
              </Button>
            )}
            {selectedCombo && (
              <Button variant="tinted" tone="purple" size="xs" onClick={handlePlayCombo}>
                Play{" "}
                {selectedCombo.comboType === "pair"
                  ? "Pair"
                  : selectedCombo.comboType === "triple"
                    ? "Triple"
                    : "5-Different"}{" "}
                Combo
              </Button>
            )}
            {canDraw && (
              <Button variant="secondary" size="xs" onClick={handleDraw}>
                Draw Card
              </Button>
            )}
          </div>
        ) : (
          <PromptRow
            title={
              lookingBack
                ? "Looking back"
                : isHumanTurn
                  ? "Your turn"
                  : `AI ${activeDecider}'s turn`
            }
            tone={isHumanTurn ? "active" : "waiting"}
            pulse={!isHumanTurn && !lookingBack}
            message={
              lookingBack
                ? "An earlier position"
                : isHumanTurn
                  ? "Respond to the dialog above"
                  : "Waiting for AI..."
            }
          />
        )
      }
    >
      <div className="flex min-h-0 flex-1 gap-3">
        {/* Main content */}
        <div
          className={`min-h-0 flex-1 space-y-6 overflow-y-auto${DEBUG_LAYOUT ? " border-2 border-dashed border-orange-400/40" : ""}`}
        >
          {showDiscardPick && (
            <DiscardPile
              cards={state.discardPile}
              selectable
              onSelect={(cardId) => dispatch({ type: "select-discard-card", cardId })}
            />
          )}

          {replayMode && (
            <div className="space-y-3">
              {state.players.map((p) =>
                p.alive ? (
                  <div key={p.index}>
                    <p className="mb-1 text-xs text-fg-secondary">
                      {naming.nameOf(p.index)}
                      {p.index === state.currentPlayerIndex && (
                        <span className="ml-1 text-emerald-400">(active)</span>
                      )}
                      {" \u00b7 "}
                      {p.hand.length} cards
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {sortHand(p.hand).map((card) => (
                        <Card key={card.id} card={card} size="sm" disabled />
                      ))}
                    </div>
                  </div>
                ) : null,
              )}
            </div>
          )}

          {showNopeWindow && <NopeWindow state={state} naming={naming} onAction={dispatch} />}

          {showExploding && <DefuseDialog state={state} onAction={dispatch} />}

          {showReinserting && <ReinsertDialog state={state} onAction={dispatch} />}

          {showFavor && <FavorDialog state={state} naming={naming} onAction={dispatch} />}

          {(showChoosingTarget || showChoosingCardName) && (
            <StealDialog state={state} naming={naming} onAction={dispatch} />
          )}

          {showPeek && <PeekOverlay state={state} onAction={dispatch} />}

          {!frozen && !isHumanTurn && state.phase !== "game-over" && (
            <AiThinkingIndicator
              message={
                state.phase === "nope-window"
                  ? `AI ${activeDecider} is deciding about Nope...`
                  : `AI ${activeDecider}'s turn...`
              }
            />
          )}
        </div>

        {/* Deck column */}
        <div
          className={`flex w-36 shrink-0 flex-col items-center justify-center gap-6${DEBUG_LAYOUT ? " border-2 border-dashed border-purple-400/40" : ""}`}
        >
          <div className="flex flex-col items-center gap-1">
            <span className="text-3xs font-bold uppercase tracking-widest text-fg-muted">Draw</span>
            <CardDeck
              count={state.drawPile.length}
              size="lg"
              glowing={isActionPhaseForHuman && canDraw}
              onClick={isActionPhaseForHuman && canDraw ? handleDraw : undefined}
              renderBack={(cls) => (
                <div className={`${cls} overflow-hidden`}>
                  <img
                    src={cardBackUrl}
                    alt=""
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                </div>
              )}
            />
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="text-3xs font-bold uppercase tracking-widest text-fg-muted">
              Discard
            </span>
            <CardDeck
              count={state.discardPile.length}
              size="lg"
              renderBack={(cls) => (
                <div
                  className={`${cls} flex items-center justify-center bg-gradient-to-br from-gray-700 to-gray-800`}
                >
                  <span className="text-2xl">🐱</span>
                </div>
              )}
              renderTop={
                state.discardPile.length > 0
                  ? (cls) => {
                      const topCard = state.discardPile[0];
                      const skin = getCardSkin(topCard.type, topCard.id);
                      if (skin) {
                        return (
                          <div className={`${cls} overflow-hidden`}>
                            <img
                              src={getCardImageUrl(skin.file)}
                              alt={CARD_LABELS[topCard.type]}
                              className="h-full w-full object-cover"
                              draggable={false}
                            />
                          </div>
                        );
                      }
                      return (
                        <div
                          className={`${cls} flex flex-col items-center justify-center text-fg-strong`}
                          style={{ backgroundColor: CARD_COLORS[topCard.type] }}
                        >
                          <span className="text-lg leading-none">{CARD_EMOJI[topCard.type]}</span>
                          <span className="mt-0.5 text-5xs font-semibold leading-tight">
                            {CARD_LABELS[topCard.type]}
                          </span>
                        </div>
                      );
                    }
                  : undefined
              }
            />
          </div>
        </div>
      </div>
    </GameScreen>
  );
}
