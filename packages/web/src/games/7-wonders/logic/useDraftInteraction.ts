import { getShipyardDef } from "@boardgames/core/games/7-wonders/expansions/defs";
import type { SevenWondersPlayerView } from "@boardgames/core/games/7-wonders/machine";
import type {
  CardId,
  Fleet,
  Payment,
  SevenWondersAction,
} from "@boardgames/core/games/7-wonders/types";
import { leaderCardId } from "@boardgames/core/games/7-wonders/types";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type CardOptions,
  cardOptions,
  type InnerAction,
  paymentTotal,
  resolveBuild,
  wonderPayments,
} from "./affordability";

export interface PaymentPick {
  cardId: CardId;
  intent: "play" | "wonder";
  options: Payment[];
  participate: boolean;
  /** Armada: the build also advances this Fleet. */
  fleet?: Fleet;
  /** Siracusa: the stage chosen. */
  stage?: number;
}

/** Siracusa: a card picked to go under a stage, waiting for which one. */
export interface StagePick {
  cardId: CardId;
  stages: number[];
}

/**
 * One turn of the draft, shared by the fan, its buttons and every view:
 * which card is picked up, what it can do, how it is paid for, and what was
 * sent. Babylon's 7th card arrives wrapped in `play-seventh`; it is unwrapped
 * here so the same buttons work, and wrapped again on send.
 */
export function useDraftInteraction({
  view,
  myIndex,
  legalActions,
  onAction,
  onTakeBack,
  isGameOver = false,
  frozen = false,
}: {
  view: SevenWondersPlayerView;
  myIndex: number;
  legalActions: readonly SevenWondersAction[];
  onAction: (action: SevenWondersAction) => void;
  /** Take back this turn's unrevealed pick (sends `{ type: "unselect" }`). */
  onTakeBack?: () => void;
  isGameOver?: boolean;
  /** An earlier position is on screen (looking back): nothing to pick or answer. */
  frozen?: boolean;
}) {
  const me = view.me;
  // Leaders / Cities / Armada: a draft, Recruitment or Coin-loss step instead of an Age card.
  const step = view.phase === "selecting" ? view.expansion?.step : undefined;
  const recruiting = step === "recruit";
  const leaderHand = me?.expansion?.leaderHand;
  // A Recruitment turn's hand is the Leaders kept, as cards (`leader:<name>`).
  const hand = useMemo(
    () => (recruiting ? (leaderHand ?? []).map(leaderCardId) : (me?.hand ?? [])),
    [recruiting, leaderHand, me?.hand],
  );
  const pending = view.phase === "pending" ? view.pending : null;
  const pendingMine = pending?.playerIndex === myIndex;
  const still = isGameOver || frozen;
  const babylonMode = !still && pendingMine && pending?.kind === "babylon-seventh";
  // Halikarnassos, and the expansions' builds from the discard (Solomon, Forging Agency).
  const halikarnassosMode =
    !still &&
    pendingMine &&
    (pending?.kind === "halikarnassos" || pending?.kind === "discard-build");
  const canAct = !still && view.phase === "selecting" && me !== null && !me.hasSelected;
  // The draft and the Coin-loss choice are answered in their own panels, not from the hand.
  const selectable = (canAct && (step === undefined || recruiting)) || babylonMode;

  const actions = useMemo<InnerAction[]>(() => {
    if (babylonMode) {
      return legalActions.flatMap((a) => (a.type === "play-seventh" ? [a.action] : []));
    }
    return legalActions.flatMap((a): InnerAction[] => {
      if (a.type === "play-card" || a.type === "build-wonder" || a.type === "discard") return [a];
      if (a.type === "recruit" && recruiting) {
        return [{ type: "recruit", cardId: leaderCardId(a.leader), leader: a.leader }];
      }
      return [];
    });
  }, [legalActions, babylonMode, recruiting]);

  const myBoard = view.players[myIndex];
  const myTableau = myBoard?.tableau;
  const shipyard = myBoard?.expansion?.shipyard;
  const fleets = myBoard?.expansion?.fleets;
  const options = useMemo(() => {
    // Armada: a Fleet's next step may print coins too; the hand's price shows them.
    const stepCoins = (fleet: Fleet) => {
      if (shipyard === undefined || !fleets) return 0;
      return getShipyardDef(shipyard).tracks[fleet][fleets[fleet]]?.cost.coins ?? 0;
    };
    return cardOptions(hand, actions, myTableau ?? [], stepCoins, view.age);
  }, [hand, actions, myTableau, shipyard, fleets, view.age]);

  const [selected, setSelected] = useState<CardId | null>(null);
  const [participate, setParticipate] = useState(false);
  // Armada: build with the card's Fleet step too (on by default whenever it is offered).
  const [withFleet, setWithFleet] = useState(true);
  const [paymentPick, setPaymentPick] = useState<PaymentPick | null>(null);
  const [stagePick, setStagePick] = useState<StagePick | null>(null);
  // The card you sent this turn — the view only says *that* you picked.
  const [chosen, setChosen] = useState<CardId | null>(null);

  // A new hand (or a card gone from it) clears the pick and the stamp.
  useEffect(() => {
    setSelected((s) => (s && hand.includes(s) ? s : null));
    setChosen((c) => (c && hand.includes(c) ? c : null));
  }, [hand]);
  useEffect(() => {
    if (!selectable) setSelected(null);
  }, [selectable]);
  // Each card picked up starts with its Fleet step offered.
  useEffect(() => {
    if (selected) setWithFleet(true);
  }, [selected]);
  // Looking back closes a payment choice left open: it belongs to the live hand.
  useEffect(() => {
    if (frozen) {
      setPaymentPick(null);
      setStagePick(null);
    }
  }, [frozen]);
  // The stamp only lasts while you wait for the others.
  useEffect(() => {
    if (!me?.hasSelected && !babylonMode) setChosen(null);
  }, [me?.hasSelected, babylonMode]);

  const send = useCallback(
    (action: InnerAction) => {
      setSelected(null);
      setPaymentPick(null);
      setStagePick(null);
      setParticipate(false);
      setWithFleet(true);
      setChosen(action.cardId);
      if (action.type === "recruit") onAction({ type: "recruit", leader: action.leader });
      else onAction(babylonMode ? { type: "play-seventh", action } : action);
    },
    [onAction, babylonMode],
  );

  const current: CardOptions | null = selected ? (options.get(selected) ?? null) : null;

  const edifice = view.edifices?.[view.age - 1];
  const alreadyJoined =
    edifice !== undefined &&
    (view.playerEdifice?.[myIndex]?.participation ?? []).includes(edifice.age);
  const joinOffered = edifice?.status === "project" && !alreadyJoined;

  const commitCard = useCallback(
    (
      cardId: CardId,
      intent: "play" | "wonder",
      payments: Payment[],
      extras: { fleet?: Fleet; stage?: number } = {},
    ) => {
      const opts = options.get(cardId);
      if (payments.length === 0 || !opts) return;
      const join = intent === "wonder" && participate && opts.canParticipate;
      const resolve = (payment: Payment) =>
        resolveBuild(opts, intent, payment, {
          fleet: extras.fleet !== undefined,
          participate: join,
          stage: extras.stage,
        });
      // A way that costs nothing needs no question.
      const free = payments.find((p) => paymentTotal(p) === 0);
      if (payments.length === 1 || free) {
        const action = resolve(free ?? payments[0]);
        if (action) send(action);
        return;
      }
      setPaymentPick({ cardId, intent, options: payments, participate: join, ...extras });
    },
    [participate, options, send],
  );

  /** Armada: the Fleet a build of the selected card advances, when it is offered and on. */
  const playFleet =
    current?.fleet && withFleet && current.fleetPlay.length > 0 ? current.fleet : undefined;
  const stageFleet =
    current?.wonderFleet && withFleet && current.wonderFleetPay.length > 0
      ? current.wonderFleet
      : undefined;

  const build = useCallback(() => {
    if (!selected || !current) return;
    if (playFleet) commitCard(selected, "play", current.fleetPlay, { fleet: playFleet });
    else commitCard(selected, "play", current.play);
  }, [selected, current, playFleet, commitCard]);
  /** Drag-and-play: build this card now, if it can be built. False when it can't. */
  const buildCard = useCallback(
    (cardId: CardId) => {
      const opts = selectable ? options.get(cardId) : undefined;
      if (!opts) return false;
      if (opts.recruit) {
        setSelected(cardId);
        const action = opts.actions.find((a) => a.type === "recruit");
        if (action) send(action);
        return true;
      }
      // A drag builds the card alone; its Fleet step is the sheet's / the row's choice.
      if (opts.play.length === 0) return false;
      setSelected(cardId);
      commitCard(cardId, "play", opts.play);
      return true;
    },
    [selectable, options, commitCard, send],
  );
  /** Under a stage — on Siracusa, ask which one first when more than one can be built. */
  const wonderAt = useCallback(
    (cardId: CardId, stage?: number) => {
      const opts = options.get(cardId);
      if (!opts) return;
      if (stage === undefined && opts.stages.length > 1) {
        setStagePick({ cardId, stages: opts.stages });
        return;
      }
      const at = stage ?? (opts.stages.length === 1 ? opts.stages[0] : undefined);
      const fleet =
        opts.wonderFleet && withFleet && opts.wonderFleetPay.length > 0
          ? opts.wonderFleet
          : undefined;
      const payments = wonderPayments(opts, {
        fleet: fleet !== undefined,
        participate: participate && opts.canParticipate,
        stage: at,
      });
      setStagePick(null);
      commitCard(cardId, "wonder", payments, { fleet, stage: at });
    },
    [options, withFleet, participate, commitCard],
  );
  const wonder = useCallback(() => {
    if (selected) wonderAt(selected);
  }, [selected, wonderAt]);
  const discard = useCallback(() => {
    const action = current?.actions.find((a) => a.type === "discard" && !a.sellFor);
    if (selected && action) send(action);
  }, [selected, current, send]);
  /** Armada: sell for a Yellow Fleet step instead of the coins. */
  const sellYellow = useCallback(() => {
    const action = current?.actions.find((a) => a.type === "discard" && a.sellFor === "yellow");
    if (selected && action) send(action);
  }, [selected, current, send]);
  /** Leaders: recruit the selected Leader. */
  const recruit = useCallback(() => {
    const action = current?.actions.find((a) => a.type === "recruit");
    if (selected && action) send(action);
  }, [selected, current, send]);

  const pay = useCallback(
    (payment: Payment) => {
      if (!paymentPick) return;
      const opts = options.get(paymentPick.cardId);
      const action =
        opts &&
        resolveBuild(opts, paymentPick.intent, payment, {
          fleet: paymentPick.fleet !== undefined,
          participate: paymentPick.participate,
          stage: paymentPick.stage,
        });
      if (action) send(action);
    },
    [paymentPick, options, send],
  );

  const select = useCallback(
    (id: CardId | null) => {
      if (!selectable) return;
      setSelected((s) => (s === id ? null : id));
    },
    [selectable],
  );

  return {
    view,
    myIndex,
    hand,
    pending,
    babylonMode,
    halikarnassosMode,
    canAct,
    selectable,
    options,
    selected,
    select,
    current,
    // Stamped only once the server has the pick: a send that never lands
    // (a dropped socket, a game the server lost) leaves the hand live.
    chosen: me?.hasSelected ? chosen : null,
    /**
     * Take back the sent pick: only while another person is still choosing (the server
     * says so in `canTakeBack`); the stamp clears once the server has it back.
     */
    takeBack: me?.canTakeBack && onTakeBack && !frozen ? onTakeBack : null,
    participate,
    setParticipate,
    /** Armada: whether a build takes its Fleet step too, and the Fleets that would move. */
    withFleet,
    setWithFleet,
    playFleet,
    stageFleet,
    step,
    recruiting,
    joinOffered,
    edifice,
    build,
    buildCard,
    wonder,
    wonderAt,
    discard,
    sellYellow,
    recruit,
    stagePick,
    closeStagePick: () => setStagePick(null),
    cancel: () => setSelected(null),
    paymentPick,
    pay,
    closePayment: () => setPaymentPick(null),
    /** Halikarnassos (and Solomon / Forging Agency): the discard-pile picks. */
    discardPicks: legalActions.flatMap((a) => (a.type === "pick-discard" ? [a] : [])),
    sendRaw: onAction,
  };
}

export type DraftInteraction = ReturnType<typeof useDraftInteraction>;
