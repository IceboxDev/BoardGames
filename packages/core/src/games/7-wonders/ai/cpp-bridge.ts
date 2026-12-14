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
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../game-engine";
import { getLegalActions } from "../rules";
import type { CardId, GameState, RevealedPlay, SevenWondersAction } from "../types";
import { cardIdName, RESOURCE_TYPES, WONDER_IDS } from "../types";
import type { SeatStrategies } from "./agent";

const ALL = [...CARDS, ...GUILDS];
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
  const snaps = strategies ? (ageSnapshots(gs) ?? []) : [];
  return [
    positionInts(gs, seat).join(" "),
    serializeHistory(gs),
    architect.join(" "),
    snaps.length,
    ...snaps.map((snap) => positionInts(snap, seat).join(" ")),
  ].join(" ");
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
    ...gs.players.map((p) => WONDER_IDS.indexOf(p.wonderId)),
    ...gs.players.map((p) => (p.side === "A" ? 0 : 1)),
    ...eds.map((e) => EDIFICES.findIndex((x) => x.name === e.card)),
  ].join(" ");
}

/** `sw7 side`'s answer ("A" or "B" on the first line), or null. */
export function parseSideAnswer(out: string): "A" | "B" | null {
  const first = out.trim().split(/\s+/)[0];
  return first === "A" || first === "B" ? first : null;
}

function positionInts(gs: GameState, seat: number): number[] {
  const out: number[] = [];
  out.push(
    seat,
    gs.playerCount,
    gs.age,
    gs.turn,
    gs.phase === "pending" ? 1 : 0,
    gs.edifices ? 1 : 0,
  );
  for (let p = 0; p < gs.playerCount; p++) {
    const pl = gs.players[p];
    out.push(WONDER_IDS.indexOf(pl.wonderId), pl.side === "A" ? 0 : 1, pl.stagesBuilt, pl.coins);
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
};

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
        turns.push(p ? PLAY_KIND[p.action] : 3, p ? cardTypeId(p.cardId) : 0);
      }
      nTurns++;
    } else if (e.type === "pending") {
      pendings.push(
        e.age,
        e.playerIndex,
        e.kind === "halikarnassos" ? 1 : 0,
        e.play ? PLAY_KIND[e.play.action] : 3,
        e.play ? cardTypeId(e.play.cardId) : 0,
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
