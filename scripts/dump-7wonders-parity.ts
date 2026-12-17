/**
 * Dump seeded 7 Wonders games from the TS engine for C++ cross-validation.
 * Run: `pnpm tsx scripts/dump-7wonders-parity.ts`.
 *
 * Phase 1 (this file): deals only — a byte-for-byte check that the C++ setup
 * reproduces the TS shuffle/deal for a seed. Emitted as plain whitespace ints
 * (CardType ids in [...CARDS, ...GUILDS] order) to tests/fixtures/deals.txt.
 * Phase 8 extends this with full move-by-move game traces.
 *
 * `--expansions` writes only tests/fixtures/xtraces.txt: random-legal-move games of
 * Leaders / Cities / Armada (every combination, with and without Edifice, at 3, 5 and
 * 7 seats), per decision the legal set's hash, the pick and the position's hash
 * (tests/xparity_test.cpp). A plain run writes it too, after the base fixtures.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { CARDS, GUILDS } from "../packages/core/src/games/7-wonders/cards.ts";
import { EDIFICES } from "../packages/core/src/games/7-wonders/edifice.ts";
import {
  actionKey,
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../packages/core/src/games/7-wonders/game-engine.ts";
import { getActivePlayer, getLegalActions } from "../packages/core/src/games/7-wonders/rules.ts";
import { determineWinner, scoreFinal } from "../packages/core/src/games/7-wonders/scoring.ts";
import { cardIdName, WONDER_IDS } from "../packages/core/src/games/7-wonders/types.ts";
import type { CardId, GameState, SevenWondersAction } from "../packages/core/src/games/7-wonders/types.ts";
import { positionInts, serializePosition } from "../packages/core/src/games/7-wonders/ai/cpp-bridge.ts";
import { ARMADA_CARDS, ISLANDS } from "../packages/core/src/games/7-wonders/expansions/armada.ts";
import { CITIES_CARDS } from "../packages/core/src/games/7-wonders/expansions/cities.ts";
import { LEADERS } from "../packages/core/src/games/7-wonders/expansions/leaders.ts";
import { FLEETS, isLeaderCardId, leaderNameOf } from "../packages/core/src/games/7-wonders/types.ts";
import { heuristicAction } from "../packages/core/src/games/7-wonders/ai/heuristic/choose.ts";
import {
  type HeuristicWeights,
  tunedWeights,
  WEIGHTS,
} from "../packages/core/src/games/7-wonders/ai/heuristic/weights.ts";
import {
  EXPANSION_WEIGHTS,
  type ExpansionWeights,
} from "../packages/core/src/games/7-wonders/ai/heuristic/expansion-weights.ts";
import { learnedAction, loadLearnedNet } from "../packages/core/src/games/7-wonders/ai/learned/index.ts";
import { createRng } from "../packages/core/src/lib/rng.ts";

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../cpp/seven-wonders/tests/fixtures");
mkdirSync(OUT, { recursive: true });
if (process.argv.includes("--expansions")) {
  dumpExpansions();
  process.exit(0);
}
if (process.argv.includes("--xarchitect")) {
  dumpExpansionMason();
  process.exit(0);
}

// ── Mason (the tuned Architect) in Leaders / Cities / Armada games ───────────
// `--xarchitect` writes only tests/fixtures/xarchitect.txt: every seat plays Mason
// (tunedWeights, expansion block on) in every flag set (0–7, flags 0 = the base
// game), with and without Edifice, at 3, 5 and 7 seats. Per decision: the seat,
// the size of its legal list and the index Mason picked in it (the C++ legal list
// is the same list, tests/xparity_test.cpp); then the final totals. The C++ port
// (src/xarchitect.cpp) must pick the same index every time
// (tests/xarchitect_parity_test.cpp).
// A second file, xarchitect_var.txt, plays a perturbed expansion block (its numbers on the
// first line, in the C++ ExpansionWeights field order) at 4 and 6 seats, so every weight
// — not only the round defaults — is held to the last bit.
function dumpExpansionMason(): void {
  if (!process.argv.includes("--var-only"))
    dumpMasonGames("xarchitect.txt", [0, 1, 2, 3, 4, 5, 6, 7], [3, 5, 7], null);
  const XW_ORDER = [
    "buildShare", "navalTauNow", "navalTauPerPick", "navalTauPerAge", "discountVP", "freeCardVP",
    "growthShare", "chainRate", "gainRate", "buyRate", "advanceRate", "fleetStepVP", "commercialVP",
    "immunityVP", "owedVP", "harmShare", "holdShare", "discardBuildVP", "mostTauPerPick",
  ] as const;
  const x = { ...EXPANSION_WEIGHTS } as Record<string, unknown>;
  const values: number[] = [];
  XW_ORDER.forEach((k, i) => {
    x[k] = (EXPANSION_WEIGHTS[k] as number) * (1 + 0.37 * Math.sin(i + 1));
    values.push(x[k] as number);
  });
  const island = { 1: 2.5 * 1.21, 2: 3.5 * 0.83, 3: 5 * 1.07 };
  x.islandVP = island;
  x.islandReach = 0.5 * 1.29;
  values.push(island[1], island[2], island[3], x.islandReach as number);
  dumpMasonGames("xarchitect_var.txt", [1, 2, 3, 4, 5, 6, 7], [4, 6], x as unknown as ExpansionWeights, values);
}

function dumpMasonGames(
  name: string,
  flagSets: readonly number[],
  sizes: readonly number[],
  variant: ExpansionWeights | null,
  header: readonly number[] = [],
): void {
  const games: number[][] = [];
  let id = variant ? 1000 : 0;
  const t0 = Date.now();
  for (const flags of flagSets) {
    for (const edifice of [false, true]) {
      for (const n of sizes) {
        id++;
        const seed = (id * 2246822519 + 0x3a5 + flags) >>> 0;
        let st = createInitialState({
          playerCount: n,
          seed,
          sideMode: "random",
          edifice,
          leaders: (flags & 1) !== 0,
          cities: (flags & 2) !== 0,
          armada: (flags & 4) !== 0,
        });
        const w = variant ? { ...tunedWeights(n), expansion: variant } : tunedWeights(n);
        const decisions: number[] = [];
        let dcount = 0;
        const decide = (player: number): SevenWondersAction => {
          const legal = getLegalActions(st, player);
          const chosen = heuristicAction(st, player, w);
          if (!chosen) throw new Error("Mason chose nothing");
          const key = actionKey(chosen);
          const pick = legal.findIndex((a) => actionKey(a) === key);
          if (pick < 0) throw new Error("Mason's choice is not in the legal list");
          decisions.push(player, legal.length, pick);
          dcount++;
          return legal[pick];
        };
        while (st.phase !== "game-over") {
          if (st.phase === "selecting") {
            for (let i = 0; i < n; i++)
              if (st.selections[i] === null) st = applySelection(st, i, decide(i));
            if (st.phase === "revealing") st = applyReveal(st);
          } else if (st.phase === "revealing") {
            st = applyReveal(st);
          } else {
            const ap = getActivePlayer(st);
            st = applyPendingAction(st, ap, decide(ap));
          }
        }
        games.push([seed, flags, edifice ? 1 : 0, n, dcount, ...decisions, ...scoreFinal(st).map((b) => b.total)]);
        console.log(`game ${id}: flags ${flags} edifice ${edifice} n ${n}: ${dcount} decisions (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      }
    }
  }
  const file = resolve(OUT, name);
  const head = header.length ? [header.join(" ")] : [];
  writeFileSync(file, [...head, games.length, ...games.map((g) => g.join(" "))].join("\n") + "\n");
  console.log(`Wrote ${games.length} expansion Mason games -> ${file}`);
}

// ── Leaders / Cities / Armada traces ─────────────────────────────────────────
// Canonical tuple [code, card, left, right, farLeft, farRight, bank, x1, x2, x3]
// (C++ canonX in src/wire.cpp). Cards: CARD_TYPES ids ([...base, ...Cities, ...Armada]),
// a Leader 200 + its LEADERS index; Islands their ISLANDS index.
function dumpExpansions(): void {
  const XALL: readonly { name: string; age: number }[] = [
    ...CARDS,
    ...GUILDS,
    ...CITIES_CARDS,
    ...ARMADA_CARDS,
  ];
  const leaderIdx = (name: string) => LEADERS.findIndex((l) => l.name === name);
  const cardIdx = (id: CardId): number => {
    if (isLeaderCardId(id)) return 200 + leaderIdx(leaderNameOf(id));
    const name = cardIdName(id);
    const age = Number.parseInt(id.slice(id.lastIndexOf("@") + 1), 10);
    const idx = XALL.findIndex((c) => c.name === name && c.age === age);
    if (idx < 0) throw new Error(`no CardType for ${id}`);
    return idx;
  };
  const fleet = (f: string | undefined) => (f ? FLEETS.indexOf(f as (typeof FLEETS)[number]) : -1);
  const canonX = (a: SevenWondersAction): number[] => {
    const inner = (x: SevenWondersAction, off: number): number[] => {
      const pay = (p: { kind: string; left?: number; right?: number; farLeft?: number; farRight?: number; bank?: number }) =>
        p.kind === "resources"
          ? [p.left ?? 0, p.right ?? 0, p.farLeft ?? 0, p.farRight ?? 0, p.bank ?? 0]
          : [0, 0, 0, 0, 0];
      if (x.type === "discard") return [0 + off, cardIdx(x.cardId), 0, 0, 0, 0, 0, x.sellFor === "yellow" ? 1 : 0, 0, 0];
      if (x.type === "play-card") {
        const code = x.payment.kind === "resources" ? 1 : x.payment.kind === "chain" ? 2 : 3;
        const via = x.via === "chain" ? 1 : x.via === "free" ? 2 : 0;
        return [code + off, cardIdx(x.cardId), ...pay(x.payment), fleet(x.fleet), via, 0];
      }
      if (x.type === "build-wonder")
        return [4 + off, cardIdx(x.cardId), ...pay(x.payment), fleet(x.fleet), x.participate ? 1 : 0, x.stage ?? -1];
      throw new Error(`no canon for ${x.type}`);
    };
    const z = (code: number, card = 0, x1 = 0) => [code, card, 0, 0, 0, 0, 0, x1, 0, 0];
    switch (a.type) {
      case "play-seventh": return inner(a.action, 10);
      case "pick-discard": return z(5, cardIdx(a.cardId));
      case "skip-pending": return z(6);
      case "draft-leader": return z(20, 200 + leaderIdx(a.leader));
      case "recruit": return z(21, 200 + leaderIdx(a.leader));
      case "pay-loss": return z(22, 0, a.coins);
      case "choose-fleet": return z(23, 0, fleet(a.fleet));
      case "choose-fleets": return z(24, 0, a.fleets.reduce((m, f) => m | (1 << fleet(f)), 0));
      case "pick-island": return z(25, ISLANDS.findIndex((i) => i.name === a.island));
      case "give-victory": return z(26, 0, a.value);
      case "entomb": return z(27, 200 + leaderIdx(a.leader));
      default: return inner(a, 0);
    }
  };
  const fnv = (ints: readonly number[]) => {
    let h = 0x811c9dc5;
    for (const x of ints) h = Math.imul(h ^ x, 0x01000193);
    return h >>> 0;
  };

  const games: number[][] = [];
  let id = 0;
  for (let flags = 1; flags < 8; flags++) {
    for (const edifice of [false, true]) {
      for (const n of [3, 5, 7]) {
        id++;
        const seed = (id * 2654435761 + flags) >>> 0;
        const config = {
          playerCount: n,
          seed,
          sideMode: "random" as const,
          edifice,
          leaders: (flags & 1) !== 0,
          cities: (flags & 2) !== 0,
          armada: (flags & 4) !== 0,
        };
        let st = createInitialState(config);
        const policy = createRng((seed ^ 0x5bd1e995) >>> 0);
        const decisions: number[] = [];
        let dcount = 0;
        const decide = (player: number): SevenWondersAction => {
          const legal = getLegalActions(st, player);
          if (legal.length === 0) throw new Error("no legal action");
          const pick = Math.floor(policy() * legal.length);
          decisions.push(player, legal.length, fnv(legal.flatMap(canonX)), pick, fnv(positionInts(st, 0)));
          dcount++;
          return legal[pick];
        };
        while (st.phase !== "game-over") {
          if (st.phase === "selecting") {
            for (let i = 0; i < n; i++)
              if (st.selections[i] === null) st = applySelection(st, i, decide(i));
            if (st.phase === "revealing") st = applyReveal(st);
          } else if (st.phase === "revealing") {
            st = applyReveal(st);
          } else {
            const ap = getActivePlayer(st);
            st = applyPendingAction(st, ap, decide(ap));
          }
        }
        const breakdowns = scoreFinal(st);
        games.push([
          seed,
          flags,
          edifice ? 1 : 0,
          n,
          dcount,
          ...decisions,
          ...breakdowns.map((b) => b.total),
          determineWinner(st, breakdowns),
          fnv(positionInts(st, 0)),
        ]);
      }
    }
  }
  const file = resolve(OUT, "xtraces.txt");
  writeFileSync(file, [games.length, ...games.map((g) => g.join(" "))].join("\n") + "\n");
  console.log(`Wrote ${games.length} expansion game traces -> ${file}`);
}

const ALL = [...CARDS, ...GUILDS];
function cardTypeId(id: CardId): number {
  const name = cardIdName(id);
  const age = Number.parseInt(id.slice(id.lastIndexOf("@") + 1), 10);
  const idx = ALL.findIndex((c) => c.name === name && c.age === age);
  if (idx < 0) throw new Error(`no CardType for ${id}`);
  return idx;
}
const edificeId = (name: string) => {
  const i = EDIFICES.findIndex((e) => e.name === name);
  if (i < 0) throw new Error(`no edifice ${name}`);
  return i;
};

// Every table size 3..7 in turn, half of the games with Edifice.
const tableOf = (s: number) => 3 + (s % 5);
const seeds: Array<{ seed: number; sideMode: 0 | 1 | 2; edifice: boolean; n: number }> = [];
for (let s = 1; s <= 200; s++) {
  seeds.push({ seed: s * 2654435761, sideMode: 2, edifice: s % 2 === 0, n: tableOf(s) });
}

const out: number[] = [seeds.length];
for (const { seed, sideMode, edifice, n } of seeds) {
  const modeStr = sideMode === 0 ? "A" : sideMode === 1 ? "B" : "random";
  const st = createInitialState({ playerCount: n, seed, sideMode: modeStr, edifice });
  out.push(seed >>> 0, sideMode, edifice ? 1 : 0, n);
  for (const p of st.players) out.push(WONDER_IDS.indexOf(p.wonderId), p.side === "A" ? 0 : 1);
  for (const hand of st.hands) for (const id of hand) out.push(cardTypeId(id));
  for (const id of st.ageDecks[2]) out.push(cardTypeId(id));
  for (const id of st.ageDecks[3]) out.push(cardTypeId(id));
  if (edifice && st.edifices) out.push(...st.edifices.map((e) => edificeId(e.card)));
  else out.push(-1, -1, -1);
}

writeFileSync(resolve(OUT, "deals.txt"), out.join("\n") + "\n");
console.log(`Wrote ${seeds.length} deals -> ${resolve(OUT, "deals.txt")}`);

// ── Phase 2: full game traces (canonical legal set + chosen + final scores) ──
// Canonical action = [code, cardTypeId, left, right, participate], engine-neutral
// so C++ (hand-index moves) and TS (cardId actions) produce identical tuples.
function canon(a: SevenWondersAction): [number, number, number, number, number] {
  const base = (
    x:
      | { type: "play-card"; cardId: CardId; payment: { kind: string; left?: number; right?: number } }
      | { type: "build-wonder"; cardId: CardId; payment: { left: number; right: number }; participate?: boolean }
      | { type: "discard"; cardId: CardId },
    seventh: boolean,
  ): [number, number, number, number, number] => {
    const off = seventh ? 10 : 0;
    if (x.type === "discard") return [0 + off, cardTypeId(x.cardId), 0, 0, 0];
    if (x.type === "build-wonder")
      return [4 + off, cardTypeId(x.cardId), x.payment.left, x.payment.right, x.participate ? 1 : 0];
    // play-card
    if (x.payment.kind === "resources")
      return [1 + off, cardTypeId(x.cardId), x.payment.left ?? 0, x.payment.right ?? 0, 0];
    if (x.payment.kind === "chain") return [2 + off, cardTypeId(x.cardId), 0, 0, 0];
    return [3 + off, cardTypeId(x.cardId), 0, 0, 0]; // free-build
  };
  if (a.type === "pick-discard") return [5, cardTypeId(a.cardId), 0, 0, 0];
  if (a.type === "skip-pending") return [6, 0, 0, 0, 0];
  if (a.type === "play-seventh") return base(a.action, true);
  return base(a, false);
}

const traceSeeds: Array<{ seed: number; sideMode: 0 | 1 | 2; edifice: boolean; n: number }> = [];
const TRACE_GAMES = Number(process.env.PARITY_GAMES ?? 150);
for (let s = 1; s <= TRACE_GAMES; s++) {
  traceSeeds.push({
    seed: (s * 1013904223 + 12345) >>> 0,
    sideMode: 2,
    edifice: s % 2 === 0,
    n: tableOf(s),
  });
}

const tr: number[] = [traceSeeds.length];
for (const { seed, sideMode, edifice, n } of traceSeeds) {
  const modeStr = sideMode === 0 ? "A" : sideMode === 1 ? "B" : "random";
  let st = createInitialState({ playerCount: n, seed, sideMode: modeStr, edifice });
  const policy = createRng((seed ^ 0x5bd1e995) >>> 0);
  const decisions: number[] = [];
  let dcount = 0;

  const decide = (player: number) => {
    const legal = getLegalActions(st, player);
    const chosen = legal[Math.floor(policy() * legal.length)];
    decisions.push(player, legal.length);
    for (const a of legal) decisions.push(...canon(a));
    decisions.push(...canon(chosen));
    // Which hand slot the card came from (two copies of one card share a canon).
    const inner = chosen.type === "play-seventh" ? chosen.action : chosen;
    const slot = "cardId" in inner && chosen.type !== "pick-discard" ? st.hands[player].indexOf(inner.cardId) : -1;
    decisions.push(slot);
    dcount++;
    return chosen;
  };

  while (st.phase !== "game-over") {
    if (st.phase === "selecting") {
      for (let i = 0; i < n; i++)
        if (st.selections[i] === null) st = applySelection(st, i, decide(i));
      if (st.phase === "revealing") st = applyReveal(st);
    } else if (st.phase === "revealing") {
      st = applyReveal(st);
    } else {
      const ap = getActivePlayer(st);
      st = applyPendingAction(st, ap, decide(ap));
    }
  }

  const breakdowns = scoreFinal(st);
  const winner = determineWinner(st, breakdowns);
  tr.push(seed >>> 0, sideMode, edifice ? 1 : 0, n, dcount, ...decisions);
  for (const b of breakdowns) tr.push(b.total);
  tr.push(winner);
}

writeFileSync(resolve(OUT, "traces.txt"), tr.join("\n") + "\n");
console.log(`Wrote ${traceSeeds.length} game traces -> ${resolve(OUT, "traces.txt")}`);

// ── Phase 3: Architect (the heuristic AI) decision traces ──────────────────
// Every seat plays Architect; each decision records the seat, the chosen
// canonical move and its hand slot. The C++ port (src/architect.cpp) must make
// the same choice at every decision (tests/architect_parity_test.cpp).
const ARCH_GAMES = Number(process.env.ARCH_GAMES ?? 50);
// `weightsFor` = the weights every seat plays (default Architect, or the tuned
// Architect of tuned.gen.ts — tests/architect_parity_test.cpp replays both).
type Chooser = (st: GameState, seat: number) => SevenWondersAction | null;

function dumpArchitect(file: string, chooserFor: (n: number) => Chooser, salt: number, label = "Architect") {
  const ar: number[] = [ARCH_GAMES];
  for (let s = 1; s <= ARCH_GAMES; s++) {
    const seed = (s * 2246822519 + 7 + salt) >>> 0;
    const n = tableOf(s);
    const edifice = s % 2 === 1;
    const choose = chooserFor(n);
    let st = createInitialState({ playerCount: n, seed, sideMode: "random", edifice });
    const decisions: number[] = [];
    const wires: number[][] = [];
    let dcount = 0;
    const decide = (player: number) => {
      // What `sw7 move` would read here (seat 0, turn 4 of each Age, and pending plays).
      if (player === 0 && (st.phase === "pending" || st.turn === 4)) {
        const models = st.players.map((_, i) => (i === 0 ? "search" : "heuristic") as const);
        wires.push(serializePosition(st, 0, models).split(" ").map(Number));
      }
      const chosen = choose(st, player);
      if (!chosen) throw new Error(`${label} found no move`);
      const inner = chosen.type === "play-seventh" ? chosen.action : chosen;
      const slot =
        "cardId" in inner && chosen.type !== "pick-discard" ? st.hands[player].indexOf(inner.cardId) : -1;
      decisions.push(player, ...canon(chosen), slot);
      dcount++;
      return chosen;
    };
    while (st.phase !== "game-over") {
      if (st.phase === "selecting") {
        for (let i = 0; i < n; i++) if (st.selections[i] === null) st = applySelection(st, i, decide(i));
        if (st.phase === "revealing") st = applyReveal(st);
      } else if (st.phase === "revealing") {
        st = applyReveal(st);
      } else {
        const ap = getActivePlayer(st);
        st = applyPendingAction(st, ap, decide(ap));
      }
    }
    ar.push(seed, 2, edifice ? 1 : 0, n, dcount, ...decisions);
    for (const b of scoreFinal(st)) ar.push(b.total);
    ar.push(wires.length);
    for (const w of wires) ar.push(w.length, ...w);
  }
  writeFileSync(resolve(OUT, file), ar.join("\n") + "\n");
  console.log(`Wrote ${ARCH_GAMES} ${label} games -> ${resolve(OUT, file)}`);
}
const byWeights =
  (weightsFor: (n: number) => HeuristicWeights) =>
  (n: number): Chooser => {
    const w = weightsFor(n);
    return (st, seat) => heuristicAction(st, seat, w);
  };
dumpArchitect("architect.txt", byWeights(() => WEIGHTS), 0);
dumpArchitect("architect_tuned.txt", byWeights(tunedWeights), 0x7111ed);
dumpExpansions();
// The learned AI (Scholar) in every seat: the C++ rlPolicyMove (hidden hands) must agree.
void loadLearnedNet().then((net) =>
  dumpArchitect("scholar.txt", () => (st, seat) => learnedAction(st, seat, net), 0x5c401a, "Scholar"),
);
