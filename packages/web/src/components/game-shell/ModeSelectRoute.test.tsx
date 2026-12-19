import { bgaListing } from "@boardgames/core/bga/games";
import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { games } from "../../games/registry";
import { type ExtraMode, isPlayable, type PlayableGame, type SoloMode } from "../../games/types";
import ModeSelectRoute from "./ModeSelectRoute";

const useGameShellMock = vi.fn();
const NO_GAME = { view: null, result: null, reset: () => {} };
vi.mock("../../hooks/useGameShell", () => ({
  useGameShell: () => useGameShellMock(),
  useOptionalGameShell: () => useGameShellMock(),
}));

// Every playable game's mode picker is the same screen; only these differ:
// the extra mode (first card), the solo group (one of four, identical within
// the group), whether online rooms exist yet, the rulebook and the tournament. Anything else per game is
// drift — this pins the whole registry to that contract.

/** The four solo groups, pinned. A new game defaults to `singleplayer`. */
const NON_SINGLEPLAYER_GROUPS: Readonly<Record<string, SoloMode>> = {
  set: "trainer",
  quiztopia: "trainer",
  "dungeons-and-dragons": "companion",
  "blood-on-the-clocktower": "companion",
  "the-resistance": "solver",
};

const CARD: Record<ExtraMode, string> = {
  singleplayer: "Singleplayer",
  trainer: "Trainer",
  companion: "Companion",
  solver: "Solver",
  coach: "Coach",
  "score-sheet": "Score Sheet",
  campaign: "Campaign",
};

const playable = games.filter(isPlayable);

function renderMenu(def: PlayableGame) {
  useGameShellMock.mockReturnValue({ def, game: NO_GAME });
  const router = createMemoryRouter([{ path: "/play/:slug", element: <ModeSelectRoute /> }], {
    initialEntries: [`/play/${def.slug}`],
  });
  return render(<RouterProvider router={router} />);
}

afterEach(() => useGameShellMock.mockReset());

describe("mode picker — one contract for every game", () => {
  it("covers every playable game", () => {
    expect(playable.length).toBeGreaterThanOrEqual(22);
  });

  it.each(playable.map((def) => [def.slug, def] as const))("%s", (slug, def) => {
    renderMenu(def);
    const mode = def.soloMode ?? "singleplayer";
    expect(mode).toBe(NON_SINGLEPLAYER_GROUPS[slug] ?? "singleplayer");

    // Three main cards, always: the other mode, Singleplayer, Multiplayer.
    expect(def.extraMode).not.toBe(mode);
    // Every game has a Singleplayer card: a game whose solo group is something
    // else shows Singleplayer as its extra mode.
    if (mode !== "singleplayer") expect(def.extraMode).toBe("singleplayer");
    // Wired = the extra card leads somewhere. Unwired in the first slot (a
    // Singleplayer game's) it is a nameless "Coming soon"; in the middle it is
    // its own Singleplayer card, stamped.
    const wired = def.extraModePath !== undefined && def.extraMode !== undefined;
    const extraName =
      wired || mode !== "singleplayer" ? CARD[def.extraMode ?? "singleplayer"] : "Coming soon";
    const [first, middle] =
      mode === "singleplayer" ? [extraName, CARD[mode]] : [CARD[mode], extraName];
    const main = screen
      .getAllByRole("button")
      .filter((b) =>
        [...Object.values(CARD), "Coming soon", "Multiplayer"].some((label) =>
          b.textContent?.startsWith(label),
        ),
      );
    expect(main.map((b) => b.textContent)).toEqual([
      expect.stringMatching(new RegExp(`^${first}`)),
      expect.stringMatching(new RegExp(`^${middle}`)),
      expect.stringMatching(/^Multiplayer/),
    ]);

    // The extra mode opens where the game wired it, else it's disabled.
    const [a, b, mp] = main as HTMLButtonElement[];
    const [extra, solo] = mode === "singleplayer" ? [a, b] : [b, a];
    expect(extra.disabled).toBe(!wired);
    if (!wired && mode === "singleplayer") {
      // The placeholder promises nothing: no mode's name on it.
      for (const label of Object.values(CARD)) expect(extra.textContent).not.toContain(label);
    }
    expect(within(extra).queryByText("Coming soon") !== null).toBe(!wired);
    expect(solo.disabled).toBe(false);

    // The one Multiplayer card — same copy everywhere, disabled + badged when
    // the game has no rooms yet.
    expect(within(mp).getByText("Create a room and play online with friends")).toBeTruthy();
    expect(mp.disabled).toBe(def.multiplayerComingSoon === true);
    // A game whose online play is not a room has a path of its own, and so is never "coming soon".
    if (def.multiplayerPath) expect(def.multiplayerComingSoon).not.toBe(true);
    expect(screen.queryAllByText("Coming soon")).toHaveLength(
      (def.multiplayerComingSoon ? 1 : 0) + (wired ? 0 : 1),
    );

    expect(screen.getByRole("button", { name: /^Match History/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^AI Tournament/ }) !== null).toBe(
      def.tournamentResults !== undefined,
    );
    expect(screen.queryByRole("button", { name: /How to Play/ }) !== null).toBe(
      def.rulesUrl !== undefined,
    );
  });

  // Board Game Arena is playing people: it lives on the Multiplayer screen
  // (MultiplayerBriefing.test.tsx), never in the first card.
  it("no first card leads to Board Game Arena", () => {
    for (const def of playable) expect(def.extraModePath ?? "", def.slug).not.toMatch(/bga/);
    const bridged = playable.filter((def) => def.bgaConnect).map((def) => def.slug);
    for (const slug of bridged) expect(bgaListing(slug), slug).not.toBeNull();
  });

  it("every game has a rulebook", () => {
    expect(playable.filter((def) => !def.rulesUrl).map((def) => def.slug)).toEqual([]);
  });

  // Simulators exist for these, but no results file yet: the LLM games bill
  // for every clue (run with TOURNAMENT_LLM=1 and a key). Clocktower's LLM bots
  // play whole social games and are measured by the server's botc-bench
  // instead. Wire each one as its file lands — then this list shrinks.
  const TOURNAMENT_PENDING = ["blood-on-the-clocktower", "codenames", "codenames-duet", "decrypto"];

  it("every game with AI strategies has a tournament", () => {
    const missing = playable
      .filter((def) => (def.manifest?.strategies.length ?? 0) > 0 && !def.tournamentResults)
      .map((def) => def.slug);
    expect(missing).toEqual(TOURNAMENT_PENDING);
  });
});
