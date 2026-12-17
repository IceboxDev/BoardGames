/**
 * Bridge between the TS engine and the standalone C++ search agent
 * (`cpp/seven-wonders`, `sw7 move`). Because the two engines are parity-identical,
 * the wire format is pure integers: cards become CardType ids (index into
 * [...CARDS, ...GUILDS]), and the C++ returns a canonical move tuple that maps
 * back to a `SevenWondersAction`. These functions are pure; the subprocess call
 * lives server-side (see runCppAgent in the server / scripts/test-cpp-bridge.ts).
 */
import { CARDS, GUILDS } from "../cards";
import { EDIFICES } from "../edifice";
import { ARMADA_CARDS, ISLANDS } from "../expansions/armada";
import { CITIES_CARDS } from "../expansions/cities";
import { LEADERS } from "../expansions/leaders";
import { EXPANSION_WONDERS } from "../expansions/wonders";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../game-engine";
import { getLegalActions } from "../rules";
import type {
  AnyWonderId,
  CardId,
  GameState,
  PendingKind,
  RevealedPlay,
  SevenWondersAction,
  WonderId,
} from "../types";
import {
  cardIdName,
  FLEETS,
  isLeaderCardId,
  leaderNameOf,
  RESOURCE_TYPES,
  WONDER_IDS,
} from "../types";
import type { SeatStrategies } from "./agent";

// Base ids first (unchanged), then the Cities and Armada Age cards (C++ CARD_TYPES order).
const ALL: readonly { name: string; age: number }[] = [
  ...CARDS,
  ...GUILDS,
  ...CITIES_CARDS,
  ...ARMADA_CARDS,
];
function cardTypeId(id: CardId): number {
  const name = cardIdName(id);
  const age = Number.parseInt(id.slice(id.lastIndexOf("@") + 1), 10);
  const idx = ALL.findIndex((c) => c.name === name && c.age === age);
  if (idx < 0) throw new Error(`no CardType for ${id}`);
  return idx;
}
const resMask = (rs: readonly string[]) =>
  rs.reduce((m, r) => m | (1 << RESOURCE_TYPES.indexOf(r as (typeof RESOURCE_TYPES)[number])), 0);
const EDSTATUS: Record<string, number> = { project: 0, built: 1, failed: 2 };
/** C++ wonder id: the seven, then the expansion boards (7..11). */
function wonderIdx(id: AnyWonderId): number {
  const base = WONDER_IDS.indexOf(id as WonderId);
  return base >= 0 ? base : WONDER_IDS.length + EXPANSION_WONDERS.findIndex((w) => w.id === id);
}
const leaderIdx = (name: string) => LEADERS.findIndex((l) => l.name === name);
const islandIdx = (name: string) => ISLANDS.findIndex((i) => i.name === name);
const STEP_CODE: Record<string, number> = { draft: 1, recruit: 2, "coin-loss": 3 };
const PHASE_CODE: Record<string, number> = {
  selecting: 0,
  pending: 1,
  revealing: 2,
  "game-over": 3,
};
const PENDING_CODE: Record<PendingKind, number> = {
  "babylon-seventh": 0,
  halikarnassos: 1,
  "discard-build": 2,
  "advance-fleet": 3,
  "advance-fleets": 4,
  island: 5,
  telesilla: 6,
  entomb: 7,
  "recruit-extra": 8,
};

/**
 * Serialize the position for `seat` into the integer stream `sw7 move` reads on
 * stdin, followed by the game so far (`serializeHistory`), which seats play as
 * Architect, and the table at the start of every turn so far (`ageSnapshots`).
 * The whole truth goes over — hidden hands, decks, face-down cards — and the C++
 * redeals everything `seat` hasn't seen before it searches
 * (cpp/seven-wonders/src/infoset.cpp). An Architect's past picks are evidence
 * about the hands it held there, because Architect is deterministic.
 */
export function serializePosition(
  gs: GameState,
  seat: number,
  strategies?: SeatStrategies,
): string {
  const architect = gs.players.map((_, i) => (strategies?.[i] === "heuristic" ? 1 : 0));
  // (Leaders / Cities / Armada: no snapshots — the search's expansion knowledge
  // doesn't read them, and the draft's picks aren't in the log to replay.)
  const snaps = strategies && !gs.expansions ? (ageSnapshots(gs) ?? []) : [];
  const parts = [
    positionInts(gs, seat).join(" "),
    serializeHistory(gs),
    architect.join(" "),
    snaps.length,
    ...snaps.map((snap) => positionInts(snap, seat).join(" ")),
  ];
  if (gs.expansions) {
    // The Leaders draft's deal (wire.cpp readModels): the C++ works out from it
    // only the hands this seat was passed.
    const deal = initialLeaderDeal(gs);
    parts.push(deal ? ["1", ...deal.flat()].join(" ") : "0");
  }
  return parts.join(" ");
}

/**
 * The Leaders draft's deal (each seat's 4 Leaders before the first pick, LEADERS
 * indices), rebuilt from the seed — the draft's picks aren't logged. The side mode
 * changes the deal's draws (dealt sides use the RNG), so both kinds are dealt and
 * the one the game agrees with is kept: the same boards, the same later decks,
 * Shipyards and Edifice projects where the game still shows them, and every seat
 * holding (or having played) a Leader of its own deal. Null when that can't be told.
 */
export function initialLeaderDeal(gs: GameState): number[][] | null {
  const x = gs.expansions;
  if (!x?.leaders) return null;
  const owned = gs.players.map(
    (p) => new Set([...(p.leaderHand ?? []), ...(p.leaders ?? []), ...(p.entombed ?? [])]),
  );
  for (const e of gs.actionLog) {
    const plays = e.type === "reveal" ? e.plays : e.type === "pending" && e.play ? [e.play] : [];
    for (const p of plays)
      if (isLeaderCardId(p.cardId)) owned[p.playerIndex].add(leaderNameOf(p.cardId));
  }
  const fits: { score: number; deal: string[][] }[] = [];
  for (const sideMode of ["random", "A"] as const) {
    let st: GameState;
    try {
      st = createInitialState({
        playerCount: gs.playerCount,
        seed: gs.seed,
        sideMode,
        edifice: gs.edifices !== undefined,
        leaders: x.leaders,
        cities: x.cities,
        armada: x.armada,
      });
    } catch {
      continue;
    }
    const deal = st.leaderDraft;
    if (!deal || st.players.some((p, i) => p.wonderId !== gs.players[i].wonderId)) continue;
    const same = (a: readonly unknown[], b: readonly unknown[]) =>
      JSON.stringify(a) === JSON.stringify(b);
    if (gs.age < 2 && !same(st.ageDecks[2], gs.ageDecks[2])) continue;
    if (gs.age < 3 && !same(st.ageDecks[3], gs.ageDecks[3])) continue;
    if (x.armada && st.players.some((p, i) => p.shipyard !== gs.players[i].shipyard)) continue;
    if (
      gs.edifices &&
      !same(
        (st.edifices ?? []).map((e) => e.card),
        gs.edifices.map((e) => e.card),
      )
    )
      continue;
    fits.push({ score: deal.filter((hand, i) => hand.some((l) => owned[i].has(l))).length, deal });
  }
  // One deal fits the table: it. Two (nothing left to tell them apart): the one
  // whose seats hold Leaders of their own hands, if only one does for nearly all.
  if (fits.length === 0) return null;
  let best = fits[0];
  if (fits.length > 1) {
    if (fits[0].score === fits[1].score) return null;
    best = fits[0].score > fits[1].score ? fits[0] : fits[1];
    if (best.score < gs.playerCount - 1) return null;
  }
  return best.deal.map((hand) => hand.map(leaderIdx));
}

/**
 * The public setup `sw7 side` reads on stdin while sides are chosen: player
 * count, Edifice, the seat, every wonder (C++ ids), every dealt side and the
 * Edifice projects. No cards: a side is picked before any is seen.
 */
export function serializeSideSetup(gs: GameState, seat: number): string {
  const eds = gs.edifices ?? [];
  return [
    gs.playerCount,
    eds.length > 0 ? 1 : 0,
    seat,
    ...gs.players.map((p) => WONDER_IDS.indexOf(p.wonderId as WonderId)),
    ...gs.players.map((p) => (p.side === "A" ? 0 : 1)),
    ...eds.map((e) => EDIFICES.findIndex((x) => x.name === e.card)),
  ].join(" ");
}

/** `sw7 side`'s answer ("A" or "B" on the first line), or null. */
export function parseSideAnswer(out: string): "A" | "B" | null {
  const first = out.trim().split(/\s+/)[0];
  return first === "A" || first === "B" ? first : null;
}

/**
 * The position as integers (`readPosition` in cpp/seven-wonders/src/wire.cpp). A
 * Leaders / Cities / Armada game sets bits 1-3 of the sixth int and appends its own
 * block after the decks; a base game's stream is unchanged.
 */
export function positionInts(gs: GameState, seat: number): number[] {
  const x = gs.expansions;
  const xbits = x ? (x.leaders ? 1 : 0) | (x.cities ? 2 : 0) | (x.armada ? 4 : 0) : 0;
  const out: number[] = [];
  out.push(
    seat,
    gs.playerCount,
    gs.age,
    gs.turn,
    x ? (PHASE_CODE[gs.phase] ?? 0) : gs.phase === "pending" ? 1 : 0,
    (gs.edifices ? 1 : 0) | (xbits << 1),
  );
  for (let p = 0; p < gs.playerCount; p++) {
    const pl = gs.players[p];
    out.push(wonderIdx(pl.wonderId), pl.side === "A" ? 0 : 1, pl.stagesBuilt, pl.coins);
    out.push(pl.tableau.length, ...pl.tableau.map(cardTypeId));
    out.push(pl.militaryTokens.length, ...pl.militaryTokens);
    out.push(pl.bonusShields);
    out.push(pl.victoryTokens.length, ...pl.victoryTokens);
    out.push(pl.debtTokens.length, ...pl.debtTokens);
    out.push(pl.bonusProduction.length, ...pl.bonusProduction.map(resMask));
    out.push(gs.hands[p].length, ...gs.hands[p].map(cardTypeId));
  }
  out.push(gs.discard.length, ...gs.discard.map(cardTypeId));
  const eds = gs.edifices ?? [];
  out.push(eds.length);
  for (const e of eds) {
    const idx = EDIFICES.findIndex((x) => x.name === e.card);
    out.push(
      e.age,
      idx,
      e.pawnsTotal,
      e.pawnsLeft,
      EDSTATUS[e.status],
      e.participants.length,
      ...e.participants,
    );
  }
  out.push(gs.pendingQueue.length);
  for (const q of gs.pendingQueue) out.push(q.kind === "halikarnassos" ? 1 : 0, q.playerIndex);
  // Decks the searcher hasn't reached yet (future ages only).
  const d2 = gs.age < 2 ? gs.ageDecks[2] : [];
  const d3 = gs.age < 3 ? gs.ageDecks[3] : [];
  out.push(d2.length, ...d2.map(cardTypeId));
  out.push(d3.length, ...d3.map(cardTypeId));
  if (x) out.push(...expansionInts(gs));
  return out;
}

/** The Leaders / Cities / Armada block (wire.cpp readExpansion). */
function expansionInts(gs: GameState): number[] {
  const out: number[] = [];
  const list = (xs: readonly number[]) => out.push(xs.length, ...xs);
  out.push(gs.step ? STEP_CODE[gs.step] : 0, gs.rngState ?? 0);
  for (const pl of gs.players) {
    list((pl.leaders ?? []).map(leaderIdx));
    list((pl.leaderHand ?? []).map(leaderIdx));
    list((pl.entombed ?? []).map(leaderIdx));
    out.push(pl.diplomacy ?? 0, pl.debt ?? 0);
    list(pl.stageOrder ?? []);
    out.push(pl.shipyard ?? 0, ...FLEETS.map((f) => pl.fleets?.[f] ?? 0));
    list((pl.islands ?? []).map(islandIdx));
    list(pl.navalTokens ?? []);
    out.push(pl.freeBlackAge ?? 0);
  }
  out.push(gs.leaderDraft ? 1 : 0);
  for (const hand of gs.leaderDraft ?? []) list(hand.map(leaderIdx));
  list((gs.leaderBox ?? []).map(leaderIdx));
  for (const level of [1, 2, 3] as const) list((gs.islandDecks?.[level] ?? []).map(islandIdx));
  for (let p = 0; p < gs.playerCount; p++) {
    const offer = gs.islandOffers?.[p];
    if (offer) list(offer.map(islandIdx));
    else out.push(-1);
  }
  const boardings = gs.boardings ?? [];
  out.push(boardings.length, ...boardings.flatMap((b) => [b.from, b.to]));
  const te = gs.turnEffects;
  out.push(te ? 1 : 0);
  if (te) {
    out.push(...te.owed, ...te.taxes, te.explorations.length);
    for (const e of te.explorations) out.push(e.playerIndex, e.level);
    out.push(...te.gained.map((g) => (g ? 1 : 0)));
  }
  out.push(gs.coinLoss ? 1 : 0, ...(gs.coinLoss ?? []));
  out.push(gs.pendingQueue.length);
  for (const q of gs.pendingQueue) {
    out.push(PENDING_CODE[q.kind], q.playerIndex, q.count ?? 0, q.level ?? 0);
  }
  return out;
}

/**
 * The table at the start of every turn so far, rebuilt by replaying
 * the game from its seed through the action log (the deal is a pure function of
 * the seed and setup). Null unless the replay lands exactly on `gs`.
 */
export function ageSnapshots(gs: GameState): GameState[] | null {
  for (const sideMode of ["random", "A", "B"] as const) {
    try {
      let st = createInitialState({
        playerCount: gs.playerCount,
        seed: gs.seed,
        sideMode,
        edifice: gs.edifices !== undefined,
      });
      st = { ...st, players: st.players.map((p, i) => ({ ...p, side: gs.players[i].side })) };
      const snaps: GameState[] = [];
      for (const e of gs.actionLog) {
        if (e.type === "reveal") {
          if (st.phase !== "selecting" || st.age !== e.age || st.turn !== e.turn) throw new Error();
          snaps.push(st);
          for (const p of [...e.plays].sort((a, b) => a.playerIndex - b.playerIndex)) {
            st = applySelection(st, p.playerIndex, selectionOf(p));
          }
          if (st.phase === "revealing") st = applyReveal(st);
        } else if (e.type === "pending") {
          const inner = e.play;
          const action: SevenWondersAction =
            inner === null
              ? { type: "skip-pending" }
              : e.kind === "halikarnassos"
                ? { type: "pick-discard", cardId: inner.cardId }
                : { type: "play-seventh", action: selectionOf(inner) };
          st = applyPendingAction(st, e.playerIndex, action);
        }
      }
      const same =
        JSON.stringify([st.players, st.hands, st.discard, st.age, st.turn]) ===
        JSON.stringify([gs.players, gs.hands, gs.discard, gs.age, gs.turn]);
      if (same) return snaps;
    } catch {
      // not this setup; try the next
    }
  }
  return null;
}

type CardPlay = Extract<SevenWondersAction, { type: "play-seventh" }>["action"];

function selectionOf(p: RevealedPlay): CardPlay {
  if (p.action === "discard") return { type: "discard", cardId: p.cardId };
  const payment = p.payment ?? { kind: "resources" as const, left: 0, right: 0 };
  if (p.action === "play-card") return { type: "play-card", cardId: p.cardId, payment };
  if (payment.kind !== "resources") throw new Error("wonder stages pay with resources");
  return {
    type: "build-wonder",
    cardId: p.cardId,
    payment,
    ...(p.participate && { participate: true }),
  };
}

const PLAY_KIND: Record<RevealedPlay["action"], number> = {
  "play-card": 0,
  "build-wonder": 1,
  discard: 2,
  // Leaders: a recruit is face up, like a played card.
  recruit: 0,
};

/** A played card's history id: its CardType id, or 200 + LEADERS index for a Leader. */
function historyCardId(id: CardId): number {
  return isLeaderCardId(id) ? 200 + leaderIdx(leaderNameOf(id)) : cardTypeId(id);
}

/**
 * Every reveal (each seat's play: 0 face up, 1 buried, 2 sold, with its card)
 * and every pending play (Babylon's seventh card, a Halikarnassos pick; 3 = none),
 * from the action log.
 */
export function serializeHistory(gs: GameState): string {
  const turns: number[] = [];
  const pendings: number[] = [];
  let nTurns = 0;
  let nPend = 0;
  for (const e of gs.actionLog) {
    if (e.type === "reveal") {
      const bySeat = new Map(e.plays.map((p) => [p.playerIndex, p]));
      turns.push(e.age, e.turn);
      for (let i = 0; i < gs.playerCount; i++) {
        const p = bySeat.get(i);
        turns.push(p ? PLAY_KIND[p.action] : 3, p ? historyCardId(p.cardId) : 0);
      }
      nTurns++;
    } else if (e.type === "pending") {
      pendings.push(
        e.age,
        e.playerIndex,
        e.kind === "halikarnassos" ? 1 : 0,
        e.play ? PLAY_KIND[e.play.action] : 3,
        e.play ? historyCardId(e.play.cardId) : 0,
      );
      nPend++;
    }
  }
  return [nTurns, ...turns, nPend, ...pendings].join(" ");
}

type Canon = [number, number, number, number, number];

/** Engine-neutral canonical tuple of a TS action (matches C++ canonOf). */
export function canonOfAction(action: SevenWondersAction): Canon {
  const base = (a: SevenWondersAction, seventh: boolean): Canon => {
    const off = seventh ? 10 : 0;
    if (a.type === "discard") return [0 + off, cardTypeId(a.cardId), 0, 0, 0];
    if (a.type === "build-wonder")
      return [
        4 + off,
        cardTypeId(a.cardId),
        a.payment.left,
        a.payment.right,
        a.participate ? 1 : 0,
      ];
    if (a.type === "play-card") {
      if (a.payment.kind === "resources")
        return [1 + off, cardTypeId(a.cardId), a.payment.left, a.payment.right, 0];
      if (a.payment.kind === "chain") return [2 + off, cardTypeId(a.cardId), 0, 0, 0];
      return [3 + off, cardTypeId(a.cardId), 0, 0, 0];
    }
    throw new Error(`uncanonicalizable inner action ${a.type}`);
  };
  if (action.type === "pick-discard") return [5, cardTypeId(action.cardId), 0, 0, 0];
  if (action.type === "skip-pending") return [6, 0, 0, 0, 0];
  if (action.type === "play-seventh") return base(action.action, true);
  return base(action, false);
}

/** Map a canonical tuple (from `sw7 move`) back to the matching legal action. */
export function matchCanon(gs: GameState, seat: number, canon: Canon): SevenWondersAction | null {
  const key = canon.join(",");
  for (const a of getLegalActions(gs, seat)) if (canonOfAction(a).join(",") === key) return a;
  return null;
}

const fleetIdx = (f: string | undefined) => (f ? FLEETS.indexOf(f as (typeof FLEETS)[number]) : -1);

/**
 * The expansion tuple of a TS action (C++ canonX, the `sw7 move` answer in a
 * Leaders / Cities / Armada game): [code, card, left, right, farLeft, farRight,
 * bank, x1, x2, x3]; a Leader card is 200 + its LEADERS index, an Island its
 * ISLANDS index.
 */
export function canonXOfAction(action: SevenWondersAction): number[] {
  type Build = Extract<SevenWondersAction, { type: "play-card" | "build-wonder" | "discard" }>;
  const inner = (a: Build, off: number): number[] => {
    const card = historyCardId(a.cardId);
    if (a.type === "discard")
      return [off, card, 0, 0, 0, 0, 0, a.sellFor === "yellow" ? 1 : 0, 0, 0];
    const p = a.payment;
    const pay =
      p.kind === "resources"
        ? [p.left, p.right, p.farLeft ?? 0, p.farRight ?? 0, p.bank ?? 0]
        : [0, 0, 0, 0, 0];
    if (a.type === "play-card") {
      const code = p.kind === "resources" ? 1 : p.kind === "chain" ? 2 : 3;
      const via = a.via === "chain" ? 1 : a.via === "free" ? 2 : 0;
      return [code + off, card, ...pay, fleetIdx(a.fleet), via, 0];
    }
    return [4 + off, card, ...pay, fleetIdx(a.fleet), a.participate ? 1 : 0, a.stage ?? -1];
  };
  const z = (code: number, card = 0, x1 = 0) => [code, card, 0, 0, 0, 0, 0, x1, 0, 0];
  switch (action.type) {
    case "play-seventh":
      return inner(action.action, 10);
    case "pick-discard":
      return z(5, cardTypeId(action.cardId));
    case "skip-pending":
      return z(6);
    case "draft-leader":
      return z(20, 200 + leaderIdx(action.leader));
    case "recruit":
      return z(21, 200 + leaderIdx(action.leader));
    case "pay-loss":
      return z(22, 0, action.coins);
    case "choose-fleet":
      return z(23, 0, fleetIdx(action.fleet));
    case "choose-fleets":
      return z(
        24,
        0,
        action.fleets.reduce((m, f) => m | (1 << fleetIdx(f)), 0),
      );
    case "pick-island":
      return z(25, islandIdx(action.island));
    case "give-victory":
      return z(26, 0, action.value);
    case "entomb":
      return z(27, 200 + leaderIdx(action.leader));
    case "choose-side":
      throw new Error("a side choice has no move tuple");
    default:
      return inner(action, 0);
  }
}

/** Map an expansion tuple (from `sw7 move`) back to the matching legal action. */
export function matchCanonX(
  gs: GameState,
  seat: number,
  canon: readonly number[],
): SevenWondersAction | null {
  const key = canon.join(",");
  for (const a of getLegalActions(gs, seat)) if (canonXOfAction(a).join(",") === key) return a;
  return null;
}
