import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "@boardgames/core/games/7-wonders/game-engine";
import { buildPlayerView } from "@boardgames/core/games/7-wonders/machine";
import { getLegalActions } from "@boardgames/core/games/7-wonders/rules";
import { scoreFinal } from "@boardgames/core/games/7-wonders/scoring";
import type { GameState, SevenWondersAction } from "@boardgames/core/games/7-wonders/types";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mapSevenWondersLog } from "../log-mapper";
import GameBoard from "./GameBoard";
import GameOverScreen from "./GameOverScreen";

// Every Leaders / Cities / Armada screen, rendered from real positions: a
// seeded game played to the end through the core engine with random legal
// moves, and the board drawn at the first position of each kind (a draft, a
// Recruitment turn, a Coin loss, every pending choice, an ordinary turn, the
// end) — wide and on a phone.

let wide = true;
let restore: (() => void) | null = null;

beforeEach(() => {
  sessionStorage.clear();
  const main = document.createElement("main");
  main.id = "app-main";
  document.body.appendChild(main);
  const original = window.matchMedia;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: wide,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
  restore = () =>
    Object.defineProperty(window, "matchMedia", { configurable: true, value: original });
});

afterEach(() => {
  cleanup();
  restore?.();
  document.getElementById("app-main")?.remove();
  vi.restoreAllMocks();
});

const ctx = (gameState: GameState) => ({
  gameState,
  strategies: [],
  humanPlayers: [0],
  pendingAiSelections: null,
  moves: [],
  sideMode: "A" as const,
});

/** A seeded stream of numbers in [0, 1). */
function rng(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

/** What kind of position seat 0 faces (the first of each kind is drawn). */
function situation(s: GameState): string {
  if (s.phase === "pending") {
    const p = s.pendingQueue[0];
    return p.playerIndex === 0 ? `pending:${p.kind}` : "pending:other";
  }
  return `${s.phase}:${s.step ?? "card"}`;
}

/** Plays a whole game, seat 0 first, collecting one position per situation. */
function playThrough(n: number, flags: { leaders: boolean; cities: boolean; armada: boolean }) {
  let s = createInitialState({ playerCount: n, seed: 21 + n, sideMode: "A", ...flags });
  const next = rng(5 + n);
  const pick = (seat: number): SevenWondersAction => {
    const legal = getLegalActions(s, seat);
    return legal[Math.floor(next() * legal.length)];
  };
  const seen = new Map<string, GameState>();
  for (let guard = 0; guard < 2000 && s.phase !== "game-over"; guard++) {
    const kind = situation(s);
    if (!seen.has(kind)) seen.set(kind, s);
    if (s.phase === "selecting") {
      for (let i = 0; i < n; i++) {
        if (s.selections[i] === null && s.phase === "selecting") s = applySelection(s, i, pick(i));
      }
    } else if (s.phase === "revealing") {
      s = applyReveal(s);
    } else if (s.phase === "pending") {
      s = applyPendingAction(s, s.pendingQueue[0].playerIndex, pick(s.pendingQueue[0].playerIndex));
    }
  }
  expect(s.phase).toBe("game-over");
  return { seen, end: s };
}

const ALL = { leaders: true, cities: true, armada: true };

describe("7 Wonders with Leaders, Cities and Armada", () => {
  for (const n of [3, 7]) {
    it(`draws every kind of position at ${n} players, wide and on a phone`, () => {
      const { seen, end } = playThrough(n, ALL);
      // The steps the three add all came up.
      expect([...seen.keys()]).toEqual(
        expect.arrayContaining(["selecting:draft", "selecting:recruit", "selecting:card"]),
      );
      for (const isWide of [true, false]) {
        wide = isWide;
        for (const [kind, state] of seen) {
          const view = buildPlayerView(ctx(state), 0);
          const legal = getLegalActions(state, 0);
          const { unmount } = render(
            <GameBoard view={view} myIndex={0} legalActions={legal} onAction={vi.fn()} />,
          );
          if (kind === "selecting:draft") {
            expect(screen.getAllByText(/Leaders draft/).length).toBeGreaterThan(0);
          }
          unmount();
        }
      }
      // The finished game: the board, the results with every expansion's row, the log.
      wide = true;
      const view = buildPlayerView(ctx(end), 0);
      const { unmount } = render(
        <GameBoard view={view} myIndex={0} legalActions={[]} onAction={vi.fn()} isGameOver />,
      );
      unmount();
      const breakdowns = scoreFinal(end);
      const totals = breakdowns.map((b) => b.total);
      render(
        <GameOverScreen
          result={{
            winner: totals.indexOf(Math.max(...totals)),
            winners: [totals.indexOf(Math.max(...totals))],
            totals,
            breakdowns,
          }}
          view={view}
          myIndex={0}
          seatNames={view.players.map((_, i) => `P${i}`)}
          actions={[]}
        />,
      );
      for (const label of ["Leaders", "Cities", "Naval", "Islands", "Debt", "Fleet"]) {
        expect(screen.getAllByText(label).length).toBeGreaterThan(0);
      }
      const log = mapSevenWondersLog(end.actionLog, 0);
      expect(log.some((b) => b.label.includes("Recruitment"))).toBe(true);
      expect(log.some((b) => b.label.includes("Naval Conflict"))).toBe(true);
    });
  }

  it("keeps a base game's board free of the expansions' parts", () => {
    wide = true;
    const state = createInitialState({ playerCount: 3, seed: 3, sideMode: "A" });
    const view = buildPlayerView(ctx(state), 0);
    render(
      <GameBoard
        view={view}
        myIndex={0}
        legalActions={getLegalActions(state, 0)}
        onAction={vi.fn()}
      />,
    );
    expect(screen.queryByText("Leaders")).toBeNull();
    expect(screen.queryByText("Islands")).toBeNull();
    expect(screen.queryByText(/Leaders draft/)).toBeNull();
  });
});
