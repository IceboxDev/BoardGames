import { describe, expect, it } from "vitest";
import { leaveKind, leavesToSetup } from "./leave-guard";

const at = (pathname: string, inGame = false) => ({
  pathname,
  state: inGame ? { soloGame: true } : null,
});
const facts = (over: Partial<Parameters<typeof leaveKind>[0]> = {}) => ({
  slug: "codenames",
  soloLive: false,
  roomHeld: false,
  roomFinished: false,
  ...over,
});

describe("leaveKind", () => {
  it("asks before Back takes a live solo game to its setup screen", () => {
    const game = at("/play/codenames/solo", true);
    const setup = at("/play/codenames/solo");
    expect(leaveKind(facts({ soloLive: true }), game, setup)).toBe("solo");
    expect(leavesToSetup(game, setup)).toBe(true);
  });

  it("asks before a live solo game is left for the menu or another page", () => {
    const game = at("/play/codenames/solo");
    expect(leaveKind(facts({ soloLive: true }), game, at("/play/codenames"))).toBe("solo");
    expect(leaveKind(facts({ soloLive: true }), game, at("/games"))).toBe("solo");
    expect(leavesToSetup(game, at("/play/codenames"))).toBe(false);
  });

  it("lets a finished or absent game go, and moves within the solo pages", () => {
    const game = at("/play/codenames/solo", true);
    expect(leaveKind(facts(), game, at("/play/codenames/solo"))).toBeNull();
    expect(leaveKind(facts(), game, at("/games"))).toBeNull();
    expect(
      leaveKind(
        facts({ soloLive: true }),
        at("/play/codenames/solo"),
        at("/play/codenames/solo/x"),
      ),
    ).toBeNull();
  });

  it("asks before a room seat is given up off the game's pages, not within them", () => {
    const lobby = at("/play/codenames/mp/lobby/ABCD");
    expect(leaveKind(facts({ roomHeld: true }), lobby, at("/games"))).toBe("room");
    expect(leaveKind(facts({ roomHeld: true }), lobby, at("/play/codenames"))).toBeNull();
    expect(
      leaveKind(facts({ roomHeld: true, roomFinished: true }), lobby, at("/games")),
    ).toBeNull();
  });
});
