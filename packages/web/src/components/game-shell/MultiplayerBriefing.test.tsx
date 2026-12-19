import { BGA_GAMES, bgaListing } from "@boardgames/core/bga/games";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { games } from "../../games/registry";
import { isPlayable, type PlayableGame } from "../../games/types";

// Every screen between a game's main menu and its board is the Briefing the
// main menu and the solo setup are (`SetupBriefing`: the game's art as the
// hero, its title over it, then sections) — the multiplayer steps included.
// The create/join step used to be a bare centred title and a button stack, the
// only screen off the menu that dropped the hero (2026-12-16); this pins every
// game's multiplayer screens to the briefing.

const useGameShellMock = vi.fn();
vi.mock("../../hooks/useGameShell", () => ({
  useGameShell: () => useGameShellMock(),
  useOptionalGameShell: () => useGameShellMock(),
}));
vi.mock("../../hooks/useCurrentUser.ts", () => ({
  useCurrentUser: () => ({ user: { name: "Test User" }, isLoading: false, isAdmin: false }),
}));

import { BgaRoute, LegacyBgaRedirect } from "./GameRoute";
import JoinRoomRoute from "./JoinRoomRoute";
import LobbyRoute from "./LobbyRoute";

const withRooms = games.filter(isPlayable).filter((def) => !def.multiplayerComingSoon);

function mp(over: Record<string, unknown> = {}) {
  return {
    isConnected: true,
    roomCode: null,
    roomState: null,
    mySlot: null,
    isHost: false,
    phase: "idle",
    error: null,
    joinRoom: vi.fn(),
    createRoom: vi.fn(),
    leaveRoom: vi.fn(),
    ...over,
  };
}

function renderAt(def: PlayableGame, path: string, shell: Record<string, unknown>) {
  useGameShellMock.mockReturnValue({
    def,
    session: { clearError: () => {} },
    game: { view: null, result: null, reset: () => {} },
    mp: mp(),
    ...shell,
  });
  const router = createMemoryRouter(
    [
      { path: "/play/:slug/mp/join", element: <JoinRoomRoute /> },
      { path: "/play/:slug/mp/lobby/:roomCode", element: <LobbyRoute /> },
      { path: "/play/:slug/mp/bga/:entry", element: <BgaRoute /> },
      { path: "/play/:slug/bga", element: <LegacyBgaRedirect /> },
    ],
    { initialEntries: [path] },
  );
  return render(<RouterProvider router={router} />);
}

/** The briefing's hero with the game's own title in it. */
function expectBriefing(container: HTMLElement, def: PlayableGame) {
  const briefing = container.querySelector("[data-briefing]");
  expect(briefing, "drawn as a SetupBriefing").not.toBeNull();
  expect(
    within(briefing as HTMLElement).getByRole("heading", { level: 1, name: def.title }),
  ).toBeInTheDocument();
}

/**
 * Board Game Arena is playing people, so it sits beside "Create a room": for a
 * game BGA hosts (core's `bgaListing`), each built entry as a working card,
 * or one "Coming soon" card while none is; nothing BGA for any other game.
 */
function expectBgaCards(def: PlayableGame) {
  // The mode cards ("Mode 01 …"), not the hero's How to Play.
  const cards = screen.getAllByRole("button").filter((b) => /Mode 0\d/.test(b.textContent ?? ""));
  expect(cards[0]?.textContent, "Create a room leads").toMatch(/Create a room/);
  const listed = bgaListing(def.slug) !== null;
  const play = screen.queryByRole("button", { name: /Play on BGA/ });
  const mirror = screen.queryByRole("button", { name: /Mirror a BGA table/ });
  const soon = screen.queryByRole("button", { name: /Play on Board Game Arena/ });
  expect(play !== null, "Play on BGA").toBe(listed && def.bgaConnect?.play !== undefined);
  expect(mirror !== null, "Mirror").toBe(listed && def.bgaConnect?.mirror !== undefined);
  expect(soon !== null, "BGA coming soon").toBe(listed && def.bgaConnect === undefined);
  if (play) expect(play).toBeEnabled();
  if (mirror) expect(mirror).toBeEnabled();
  if (soon) {
    expect(soon).toBeDisabled();
    expect(within(soon).getByText("Coming soon")).toBeInTheDocument();
  }
  if (!listed) expect(screen.queryByText(/BGA|Board Game Arena/)).toBeNull();
}

afterEach(() => useGameShellMock.mockReset());

describe("multiplayer screens are briefings, in every game", () => {
  it("covers every game with online rooms", () => {
    expect(withRooms.length).toBeGreaterThanOrEqual(21);
  });

  describe("create / join", () => {
    it.each(withRooms.map((def) => [def.slug, def] as const))("%s", (_slug, def) => {
      const { container } = renderAt(def, `/play/${def.slug}/mp/join`, {});
      expectBriefing(container, def);
      expect(screen.getByRole("button", { name: /Create a room/ })).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Room code" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Join" })).toBeDisabled();
      expectBgaCards(def);
      // No in-page Back: the top bar's arrow leaves, as on every briefing.
      expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    });
  });

  describe("a solo game in progress first", () => {
    it.each(withRooms.map((def) => [def.slug, def] as const))("%s", (_slug, def) => {
      const { container } = renderAt(def, `/play/${def.slug}/mp/join`, {
        game: { view: {}, result: null, reset: () => {} },
      });
      expectBriefing(container, def);
      expect(screen.getByRole("button", { name: /Back to your solo game/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Abandon and play online/ })).toBeInTheDocument();
    });
  });

  describe("the lobby while the room is joined", () => {
    it.each(
      withRooms.filter((def) => def.manifest).map((def) => [def.slug, def] as const),
    )("%s", (_slug, def) => {
      const { container } = renderAt(def, `/play/${def.slug}/mp/lobby/ABCDEF`, {
        mp: mp({ isConnected: false }),
      });
      expectBriefing(container, def);
      // The lobby's own frame: the code from the link, and its footer.
      expect(screen.getByText("ABCDEF")).toBeInTheDocument();
      expect(screen.getByText("Joining room ABCDEF…")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Leave" })).toBeInTheDocument();
    });
  });
});

describe("Board Game Arena", () => {
  it("has a checked listing for every playable game", () => {
    for (const def of games.filter(isPlayable))
      expect(BGA_GAMES, def.slug).toHaveProperty([def.slug]);
  });

  it("is built only for games BGA hosts", () => {
    for (const def of games.filter(isPlayable)) {
      if (def.bgaConnect) expect(bgaListing(def.slug), def.slug).not.toBeNull();
    }
  });

  const bySlug = (slug: string) => withRooms.find((d) => d.slug === slug) as PlayableGame;

  it("sends an entry a game hasn't built back to the Multiplayer screen", async () => {
    renderAt(bySlug("7-wonders"), "/play/7-wonders/mp/bga/play", {});
    expect(await screen.findByRole("button", { name: /Create a room/ })).toBeInTheDocument();
  });

  it("sends a game with nothing built back too", async () => {
    renderAt(bySlug("durak"), "/play/durak/mp/bga/mirror", {});
    expect(await screen.findByRole("button", { name: /Create a room/ })).toBeInTheDocument();
  });

  it("forwards BGA's old address to the Multiplayer screen", async () => {
    renderAt(bySlug("connect-4"), "/play/connect-4/bga", {});
    expect(await screen.findByRole("button", { name: /Play on BGA/ })).toBeInTheDocument();
  });
});

describe("join form", () => {
  const def = withRooms[0] as PlayableGame;

  it("joins with a full code, upper-cased, on submit", () => {
    const joinRoom = vi.fn();
    renderAt(def, `/play/${def.slug}/mp/join`, { mp: mp({ joinRoom }) });
    const field = screen.getByRole("textbox", { name: "Room code" });
    fireEvent.change(field, { target: { value: "abcdefgh" } });
    expect(field).toHaveValue("ABCDEF");
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    expect(joinRoom).toHaveBeenCalledWith("ABCDEF", "Test User");
  });

  it("creates a room from its card", () => {
    const createRoom = vi.fn();
    renderAt(def, `/play/${def.slug}/mp/join`, { mp: mp({ createRoom }) });
    fireEvent.click(screen.getByRole("button", { name: /Create a room/ }));
    expect(createRoom).toHaveBeenCalledWith("Test User");
  });
});
