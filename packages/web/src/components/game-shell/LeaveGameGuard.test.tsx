import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createMemoryRouter,
  createRoutesFromElements,
  Link,
  Outlet,
  Route,
  RouterProvider,
} from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const leaveRoom = vi.fn();
const leaveSession = vi.fn();
const reset = vi.fn();
const useGameShellMock = vi.fn();

vi.mock("../../hooks/useGameShell", () => ({
  useGameShell: () => useGameShellMock(),
}));

import { LeaveGameGuard } from "./LeaveGameGuard";

function shell(opts: { soloLive?: boolean; roomCode?: string | null }) {
  useGameShellMock.mockReturnValue({
    def: { slug: "codenames" },
    session: { leaveRoom, leaveSession, result: null, outcome: null },
    game: { view: opts.soloLive ? {} : null, result: null, reset },
    mp: { roomCode: opts.roomCode ?? null },
  });
}

function routerAt(path: string, to: string) {
  return createMemoryRouter(
    createRoutesFromElements(
      <Route
        element={
          <>
            <LeaveGameGuard />
            <Link to={to}>go</Link>
            <Outlet />
          </>
        }
      >
        <Route path="/play/:slug/*" element={<div>here</div>} />
        <Route path="/games" element={<div>arrived</div>} />
      </Route>,
    ),
    { initialEntries: [path] },
  );
}

beforeEach(() => {
  leaveRoom.mockReset();
  leaveSession.mockReset();
  reset.mockReset();
});

describe("LeaveGameGuard", () => {
  it("asks before leaving a solo game; Keep playing stays", async () => {
    shell({ soloLive: true });
    render(<RouterProvider router={routerAt("/play/codenames/solo", "/games")} />);
    await userEvent.click(screen.getByText("go"));
    expect(screen.getByText("Leave this game?")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Keep playing" }));
    expect(screen.getByText("here")).toBeTruthy();
    expect(reset).not.toHaveBeenCalled();
  });

  it("Leave for now goes without ending the game", async () => {
    shell({ soloLive: true });
    render(<RouterProvider router={routerAt("/play/codenames/solo", "/games")} />);
    await userEvent.click(screen.getByText("go"));
    await userEvent.click(screen.getByRole("button", { name: "Leave for now" }));
    expect(await screen.findByText("arrived")).toBeTruthy();
    expect(reset).not.toHaveBeenCalled();
  });

  it("End game ends it and goes", async () => {
    shell({ soloLive: true });
    render(<RouterProvider router={routerAt("/play/codenames/solo", "/games")} />);
    await userEvent.click(screen.getByText("go"));
    await userEvent.click(screen.getByRole("button", { name: "End game" }));
    expect(await screen.findByText("arrived")).toBeTruthy();
    expect(reset).toHaveBeenCalledOnce();
  });

  it("asks before a room seat is given up, and gives it up on Leave room", async () => {
    shell({ roomCode: "ABCD" });
    render(<RouterProvider router={routerAt("/play/codenames/mp/lobby/ABCD", "/games")} />);
    await userEvent.click(screen.getByText("go"));
    await userEvent.click(screen.getByRole("button", { name: "Leave room" }));
    expect(await screen.findByText("arrived")).toBeTruthy();
    expect(leaveRoom).toHaveBeenCalledOnce();
  });

  it("lets a page with no game go without asking", async () => {
    shell({});
    render(<RouterProvider router={routerAt("/play/codenames", "/games")} />);
    await userEvent.click(screen.getByText("go"));
    expect(await screen.findByText("arrived")).toBeTruthy();
  });
});
