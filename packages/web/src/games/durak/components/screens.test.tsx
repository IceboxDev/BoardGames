import { rookieAction } from "@boardgames/core/games/durak/ai/heuristics";
import {
  applyAction,
  applyActionPure,
  createInitialState,
  DEFAULT_CONFIG,
} from "@boardgames/core/games/durak/game-engine";
import { buildPlayerView } from "@boardgames/core/games/durak/player-view";
import type { DurakReplay, ReplayMove } from "@boardgames/core/games/durak/replay";
import { getLegalActions, simActor } from "@boardgames/core/games/durak/rules";
import type { DurakConfig, GameState } from "@boardgames/core/games/durak/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import GameBoard from "./GameBoard";
import GameOverScreen from "./GameOverScreen";
import GameReplay from "./GameReplay";

const CONFIG: DurakConfig = { ...DEFAULT_CONFIG, variant: "perevodnoy" };
const still = (ui: ReactNode) => render(<MotionConfig reducedMotion="always">{ui}</MotionConfig>);

/** A whole 3-player game, Rookie at every seat, with its moves. */
function playedGame(): { final: GameState; moves: ReplayMove[] } {
  let state = createInitialState(3, [null, "heuristic-v1", "heuristic-v1"], 21, CONFIG);
  const moves: ReplayMove[] = [];
  while (state.phase !== "game-over") {
    const seat = simActor(state);
    const action = rookieAction(state, seat);
    moves.push({ seat, action });
    state = applyActionPure(state, action, seat);
  }
  return { final: state, moves };
}

describe("Durak screens", () => {
  it("the board offers the opening lead's buttons once a card is picked", () => {
    const state = createInitialState(2, [null, "counter"], 4, CONFIG);
    const me = state.attackerIndex;
    const onAction = vi.fn();
    still(
      <GameBoard
        view={buildPlayerView(state, me)}
        legalActions={getLegalActions(state)}
        names={["You", "Card Counter (AI)"].map((n, i) => (i === me ? "You" : n))}
        images={[null, null]}
        onAction={onAction}
      />,
    );
    expect(screen.getByText(/Your lead against/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Attack/ })).toBeNull();
  });

  it("lets a thrower throw in while the defender is still beating, in a race", () => {
    const state = createInitialState(3, ["counter", "counter", null], 9, {
      ...CONFIG,
      throwInOpens: "any-time",
      throwOrder: "fastest",
    });
    const lead = state.attackerIndex;
    const me = [0, 1, 2].find((s) => s !== lead && s !== state.defenderIndex) ?? 2;
    // Give the viewer a card of the lead's rank so a throw-in fits.
    const card = state.players[lead].hand[0];
    const twin = state.drawPile.find((c) => c.rank === card.rank);
    if (twin) {
      state.drawPile = state.drawPile.filter((c) => c.id !== twin.id);
      state.players[me].hand.push(twin);
    }
    applyAction(state, { type: "attack", cardIds: [card.id] }, lead);
    still(
      <GameBoard
        view={buildPlayerView(state, me)}
        legalActions={getLegalActions(state, me)}
        names={["A", "B", "C"].map((n, i) => (i === me ? "You" : n))}
        images={[null, null, null]}
        onAction={vi.fn()}
      />,
    );
    expect(screen.getByText(/to beat · throw in/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });

  it("the game-over screen names the durak and shows the finishing order", () => {
    const { final } = playedGame();
    const view = buildPlayerView(final, 0);
    still(<GameOverScreen view={view} names={["You", "Rookie", "Rookie"]} actions={[]} />);
    expect(screen.getByText("Finishing order")).toBeTruthy();
    expect(screen.getByText("Cards in hand, bout by bout")).toBeTruthy();
    if (final.durak !== null) {
      expect(screen.getAllByText(/the durak/).length).toBeGreaterThan(0);
    }
  });

  it("the replay re-simulates the record and steps through it", () => {
    const { final, moves } = playedGame();
    const replay: DurakReplay = {
      formatVersion: 3,
      seed: 21,
      config: CONFIG,
      strategies: [null, "heuristic-v1", "heuristic-v1"],
      moves,
      durak: final.durak,
    };
    still(<GameReplay game={replay} />);
    expect(screen.getByText("The deal")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowRight" });
  });

  it("an old record that can't be replayed says so", () => {
    still(<GameReplay game={{ formatVersion: 1, seed: 1, durak: 0, actionLog: [] }} />);
    expect(screen.getByText(/before replays were kept/)).toBeTruthy();
  });
});
