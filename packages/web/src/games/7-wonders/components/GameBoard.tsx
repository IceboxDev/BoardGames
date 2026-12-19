import type { SevenWondersPlayerView } from "@boardgames/core/games/7-wonders/machine";
import type {
  AnyWonderId,
  CardId,
  SevenWondersAction,
} from "@boardgames/core/games/7-wonders/types";
import { leftOf, rightOf } from "@boardgames/core/games/7-wonders/types";
import { useCallback, useEffect, useMemo, useState } from "react";
import ActionLog from "../../../components/action-log/ActionLog";
import { CardFan } from "../../../components/card-fan";
import GameScreen from "../../../components/game-layout/GameScreen";
import { useMediaQuery, WIDE_BOARD_QUERY } from "../../../hooks/useMediaQuery";
import { useTurnAlert } from "../../../hooks/useTurnAlert";
import { defOf } from "../card-utils";
import { mapSevenWondersLog } from "../log-mapper";
import { SHEET_URL } from "../logic/card-art";
import { standInNotice, turnAlertLabel } from "../logic/presence";
import { paymentPurchases } from "../logic/purchases";
import { attentionFor, navKeys, seatLabels, seatsFrom, type ViewId } from "../logic/table";
import { useDraftInteraction } from "../logic/useDraftInteraction";
import CardArt from "./CardArt";
import CardSheet from "./CardSheet";
import CityNavigator from "./CityNavigator";
import DiscardPickerOverlay from "./DiscardPickerOverlay";
import ExpansionChoices from "./expansions/ExpansionChoices";
import FinalStandings from "./FinalStandings";
import HandActions, { HandCard } from "./HandActions";
import PaymentModal from "./PaymentModal";
import { HandOverButtons } from "./Presence";
import ChainsView from "./views/ChainsView";
import CityView from "./views/CityView";
import EdificeView from "./views/EdificeView";
import OverviewView from "./views/OverviewView";
import TableView from "./views/TableView";
import WarReveal from "./WarReveal";

interface GameBoardProps {
  view: SevenWondersPlayerView;
  myIndex: number;
  legalActions: SevenWondersAction[];
  onAction: (action: SevenWondersAction) => void;
  /** Take back an unrevealed pick (rooms: while another person is still choosing). */
  onTakeBack?: () => void;
  /** Rooms: hand a dropped person's seat to the AI. */
  onHandOver?: (seat: number) => void;
  /** Seat names in seat order (rooms: people's names; solo: You / AI names). */
  seatNames?: readonly string[];
  isGameOver?: boolean;
  onShowResults?: () => void;
  /** Game over: open the results on their own once the last war has been shown. */
  autoShowResults?: boolean;
  /** Tests / the dev lab: open on a given view. */
  initialView?: ViewId;
  /** Dev lab: replay the latest war on mount. */
  replayWar?: boolean;
  /** The player is looking back at an earlier position: nothing to pick or answer. */
  lookingBack?: boolean;
}

const VIEW_KEY = "7-wonders:view";
const FIT = { width: 1900, height: 1000 } as const;
const VIEWS: readonly ViewId[] = ["city", "table", "overview", "edifice", "chains"];
/**
 * The table under the board: quiet and dark like every other game's, a
 * faint warm lamp-glow from above the only flourish — the cards and boards
 * carry the painting, the background never competes with them.
 */
const TABLE_BACKDROP =
  "radial-gradient(ellipse 70% 55% at 50% 0%, rgb(217 165 32 / 0.07), transparent 70%)";

function rememberedView(): ViewId {
  try {
    const v = sessionStorage.getItem(VIEW_KEY);
    return VIEWS.includes(v as ViewId) ? (v as ViewId) : "city";
  } catch {
    return "city";
  }
}

/**
 * The game as views — your city, any other city, the table, the overview,
 * the Edifice projects — chosen from the navigator in the left panel, above
 * the hand that every card game shares. The hand and its buttons stay put on
 * every view; the views are for looking.
 *
 * A phone keeps the fan, its cards shrunk to the screen's width and the slot
 * shrunk to them (`fanFitsPhone`); a tap opens the card sheet (`CardSheet`)
 * with the buttons the desktop keeps in its action row — so the row is
 * dropped there and its height goes to the board. The phone bar opens the full Cities
 * rail and History in sheets.
 */
export default function GameBoard({
  view,
  myIndex,
  legalActions,
  onAction,
  onTakeBack,
  onHandOver,
  seatNames,
  isGameOver = false,
  onShowResults,
  autoShowResults = false,
  initialView,
  replayWar = false,
  lookingBack = false,
}: GameBoardProps) {
  const wide = useMediaQuery(WIDE_BOARD_QUERY);
  const ix = useDraftInteraction({
    view,
    myIndex,
    legalActions,
    onAction,
    onTakeBack,
    isGameOver,
    frozen: lookingBack,
  });
  // Phone: a card opened to read while it isn't your pick (a live pick opens
  // the sheet through the selection itself).
  const [inspect, setInspect] = useState<CardId | null>(null);
  useEffect(() => {
    if (ix.selectable || !ix.hand.includes(inspect ?? "")) setInspect(null);
  }, [ix.selectable, ix.hand, inspect]);
  const n = view.playerCount;
  const me = Math.max(0, myIndex);

  // People by name; AI seats (whose names all read "… (AI)") by their wonder.
  const wonders = view.players.map((p) => p.wonderId).join("|");
  const names = useMemo(
    () => seatLabels(wonders.split("|") as AnyWonderId[], myIndex, seatNames),
    [wonders, myIndex, seatNames],
  );

  const [current, setCurrent] = useState<ViewId>(() => {
    const v = initialView ?? rememberedView();
    return v === "edifice" && !view.edifices ? "city" : v;
  });
  const [citySeat, setCitySeat] = useState(me);

  const select = useCallback(
    (next: ViewId, seat?: number) => {
      setCurrent(next);
      if (next === "city") setCitySeat(seat ?? me);
      try {
        sessionStorage.setItem(VIEW_KEY, next);
      } catch {
        // A private window may refuse storage; the view still switches.
      }
    },
    [me],
  );

  // Keys: the rail in order — 1 Table, 2 Overview, 3 Chains, 4 Edifice (when
  // in play), then the cities, yours first (`navKeys`);
  // B / W / D act on the picked-up card, Esc puts it back.
  const { build, wonder, discard, cancel, selected } = ix;
  const choosing = Boolean(ix.paymentPick || ix.halikarnassosMode || ix.stagePick);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
      if (document.querySelector("[role='dialog']")) return;
      const k = e.key.toLowerCase();
      // A choice is waiting (peeked away): Esc belongs to the peek, and the card is spoken for.
      if (choosing && ["escape", "b", "w", "d"].includes(k)) return;
      if (k === "escape" && selected) return cancel();
      if (selected && k === "b") return build();
      if (selected && k === "w") return wonder();
      if (selected && k === "d") return discard();
      const keys = navKeys(Boolean(view.edifices));
      for (const [v, key] of Object.entries(keys.views)) {
        if (k === key) return select(v as ViewId);
      }
      const seats = seatsFrom(myIndex, n);
      const i = seats.findIndex((_, j) => keys.city(j) === k);
      if (i >= 0) select("city", seats[i]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select, myIndex, n, view.edifices, selected, build, wonder, discard, cancel, choosing]);

  // The art sheet, fetched before the first hand needs it.
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "image";
    link.href = SHEET_URL;
    document.head.appendChild(link);
    return () => link.remove();
  }, []);

  // The final war plays out on the board; a beat after it closes, the count.
  const [warOpen, setWarOpen] = useState(false);
  useEffect(() => {
    if (!isGameOver || !autoShowResults || warOpen || !onShowResults) return;
    const t = setTimeout(onShowResults, 1600);
    return () => clearTimeout(t);
  }, [isGameOver, autoShowResults, warOpen, onShowResults]);

  const attention = attentionFor(view, myIndex, isGameOver);
  // A hidden tab blinks and badges while the table waits on you (never in a replay or look-back).
  useTurnAlert(
    lookingBack ? null : turnAlertLabel(view, myIndex, ix.canAct, legalActions.length > 0),
  );
  const sheetCard = wide ? null : ix.selectable ? ix.selected : inspect;
  const openCard = (id: CardId) => (ix.selectable ? ix.select(id) : setInspect(id));
  const closeCard = () => (ix.selectable ? ix.cancel() : setInspect(null));
  // The goods each way of paying buys: the base game's trade only (an expansion's far
  // trades, the reserve and Fleet steps aren't in that sum, so it isn't shown there).
  const bought = useMemo(
    () =>
      ix.paymentPick && !view.expansion ? paymentPurchases(view, me, ix.paymentPick) : undefined,
    [view, me, ix.paymentPick],
  );
  const log = useMemo(
    () => mapSevenWondersLog(view.actionLog, myIndex, names),
    [view.actionLog, myIndex, names],
  );

  const navigator = (compact: boolean) => (
    <CityNavigator
      view={view}
      myIndex={myIndex}
      names={names}
      current={current}
      citySeat={citySeat}
      attention={attention}
      onSelect={select}
      compact={compact}
    />
  );

  // Rooms: a dropped person's seat, once it may go to the AI (never in a replay or look-back).
  const handOver =
    onHandOver && !lookingBack && !isGameOver ? (
      <HandOverButtons view={view} myIndex={myIndex} names={names} onHandOver={onHandOver} />
    ) : null;
  const handOverShown =
    handOver !== null &&
    (view.presence?.away ?? []).some((a) => a.seat !== myIndex && a.handoverAt !== null) &&
    !(view.presence?.standIns ?? []).includes(myIndex);
  const standIn = standInNotice(view, myIndex);
  const standInLine = standIn ? (
    <p className="px-3 py-1 text-center text-xs text-sky-200">{standIn}</p>
  ) : null;

  return (
    <>
      <GameScreen
        background="bg-surface-950"
        backdrop={TABLE_BACKDROP}
        fitTo={FIT}
        // Phones: the full rail (names, points, coins, shields, who has
        // picked) opens from the phone bar's Cities button, History from
        // its History button; the board keeps the compact row of tabs.
        leftSidebar={navigator(false)}
        leftSidebarLabel="Cities"
        sidebar={<ActionLog blocks={log} />}
        fanActionsWideOnly
        fanFitsPhone
        fan={
          isGameOver ? (
            // The hand is gone for good: on a phone the slot grows to hold the order.
            <div className={wide ? "h-full w-full" : "h-fan w-full"}>
              <FinalStandings
                view={view}
                myIndex={myIndex}
                names={names}
                onShowResults={wide ? undefined : onShowResults}
              />
            </div>
          ) : (
            // An empty hand is an empty fan of the same height: the board never moves.
            <CardFan
              cards={ix.hand}
              getCardId={(id: CardId) => id}
              renderCard={(id) => <HandCard ix={ix} cardId={id} />}
              renderPreview={(id) => <CardArt cardId={id} variant="showcase" />}
              // A phone has no action row: a tap opens the card sheet.
              onCardClick={(id) => (wide ? ix.select(id) : openCard(id))}
              // Drag a card up onto the board to build it; one that can't be
              // built opens (sheet / selection) to show why and what it can do.
              onCardPlay={(id) => {
                if (!ix.buildCard(id) && ix.selected !== id) (wide ? ix.select : openCard)(id);
              }}
              disabled={wide && !ix.selectable}
            />
          )
        }
        fanActions={
          <div className="flex items-center justify-center gap-2">
            {handOverShown && handOver}
            <HandActions ix={ix} isGameOver={isGameOver} onShowResults={onShowResults} />
          </div>
        }
        // Phones have no action row: a dropped person's hand-over (or the AI holding your
        // seat) sits in the strip above the phone bar.
        notice={wide ? undefined : handOverShown ? handOver : (standInLine ?? undefined)}
      >
        {!wide && navigator(true)}
        {current === "city" && <CityView ix={ix} seat={citySeat} names={names} />}
        {current === "table" && (
          <TableView ix={ix} names={names} onOpen={(seat) => select("city", seat)} />
        )}
        {current === "overview" && (
          <OverviewView ix={ix} names={names} onOpen={(seat) => select("city", seat)} />
        )}
        {current === "edifice" && <EdificeView ix={ix} names={names} />}
        {current === "chains" && <ChainsView ix={ix} />}
      </GameScreen>

      {sheetCard && !ix.paymentPick && !ix.halikarnassosMode && !ix.stagePick && (
        <CardSheet ix={ix} cardId={sheetCard} onClose={closeCard} />
      )}

      {ix.paymentPick && (
        <PaymentModal
          cardId={ix.paymentPick.cardId}
          intent={ix.paymentPick.intent}
          options={ix.paymentPick.options}
          bought={bought}
          bankCoins={
            ix.paymentPick.intent === "play" && !ix.paymentPick.fleet
              ? (defOf(ix.paymentPick.cardId).cost.coins ?? 0)
              : 0
          }
          fleet={ix.paymentPick.fleet}
          leftName={names[leftOf(me, n)]}
          rightName={names[rightOf(me, n)]}
          onPick={ix.pay}
          onClose={ix.closePayment}
        />
      )}

      {ix.halikarnassosMode && (
        <DiscardPickerOverlay
          source={view.pending?.kind === "discard-build" ? "leader" : "mausoleum"}
          pickActions={ix.discardPicks}
          onPick={onAction}
          onSkip={() => onAction({ type: "skip-pending" })}
        />
      )}

      <ExpansionChoices
        ix={ix}
        legalActions={legalActions}
        onAction={onAction}
        still={isGameOver || lookingBack}
      />

      <WarReveal
        view={view}
        myIndex={myIndex}
        names={names}
        force={replayWar}
        onOpenChange={setWarOpen}
      />
    </>
  );
}
