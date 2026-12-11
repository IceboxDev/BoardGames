import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Attendee } from "../../lib/calendar-games";

const balance = vi.hoisted(() => vi.fn());
vi.mock("../../lib/skills", () => ({ balanceTeams: balance }));
const players = vi.hoisted(() => vi.fn());
vi.mock("../../lib/profile", () => ({ fetchPlayers: players }));

const { testQueryClient } = await import("../../test/query-client");

const { TeamsPanel } = await import("./TeamsPanel");

const person = (name: string, over: Partial<Attendee> = {}): Attendee => ({
  userId: name.toLowerCase(),
  name,
  isHost: false,
  isAdmin: false,
  status: "definite",
  hasRsvped: true,
  isGuest: false,
  votes: { hype: 0, teach: 0, learn: 0 },
  bringing: [],
  seat: null,
  staleVotes: null,
  ...over,
});

const ROSTER = [
  person("Ana"),
  person("Ben"),
  person("Cid"),
  person("Dee"),
  person("Eve", { status: "tentative" }),
];

const chip = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const cards = () => screen.queryAllByTestId("team-card");
const random = () => fireEvent.click(screen.getByRole("button", { name: /^random/i }));

describe("TeamsPanel", () => {
  afterEach(() => {
    window.localStorage.clear();
    balance.mockReset();
  });

  it("starts with confirmed people in and maybes out", () => {
    render(<TeamsPanel date="2026-09-26" attendees={ROSTER} onBack={() => {}} />);
    expect(chip("Ana")).toHaveAttribute("aria-pressed", "true");
    expect(chip("Eve")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("teams · 2 + 2")).toBeInTheDocument();
  });

  it("deals every pooled player into the teams, including a tapped-in maybe", () => {
    render(<TeamsPanel date="2026-09-26" attendees={ROSTER} onBack={() => {}} />);
    random();
    fireEvent.click(chip("Eve"));
    fireEvent.click(screen.getByRole("button", { name: /shuffle teams/i }));
    expect(cards()).toHaveLength(2);
    const names = cards().flatMap((c) =>
      ["Ana", "Ben", "Cid", "Dee", "Eve"].filter((n) => within(c).queryAllByText(n).length > 0),
    );
    expect(names.sort()).toEqual(["Ana", "Ben", "Cid", "Dee", "Eve"]);
  });

  it("clamps the team count when the pool shrinks", () => {
    const eight = ["A1", "B2", "C3", "D4", "E5", "F6", "G7", "H8"].map((n) => person(n));
    render(<TeamsPanel date="2026-09-26" attendees={eight} onBack={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /increase teams/i }));
    fireEvent.click(screen.getByRole("button", { name: /increase teams/i }));
    expect(screen.getByText("teams · 2 + 2 + 2 + 2")).toBeInTheDocument();
    for (const n of ["A1", "B2", "C3"]) fireEvent.click(chip(n));
    expect(screen.getByText("teams · 3 + 2")).toBeInTheDocument();
  });

  it("restores the saved split on remount", () => {
    const { unmount } = render(
      <TeamsPanel date="2026-09-26" attendees={ROSTER} onBack={() => {}} />,
    );
    random();
    fireEvent.click(screen.getByRole("button", { name: /shuffle teams/i }));
    unmount();
    render(<TeamsPanel date="2026-09-26" attendees={ROSTER} onBack={() => {}} />);
    expect(cards()).toHaveLength(2);
    expect(screen.getByRole("button", { name: /reshuffle/i })).toBeInTheDocument();
  });

  it("balances for tonight's top pick and shows the odds", async () => {
    balance.mockResolvedValue({
      slug: "codenames",
      teams: [
        { userIds: ["ana", "dee"], chance: 0.51 },
        { userIds: ["ben", "cid"], chance: 0.49 },
      ],
      basis: { ana: "game", ben: "traits", cid: "unknown", dee: "game" },
    });
    render(
      <TeamsPanel date="2026-09-26" attendees={ROSTER} lineup={["codenames"]} onBack={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /balance teams/i }));
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(balance).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: "codenames",
        teamCount: 2,
        userIds: ["ana", "ben", "cid", "dee"],
      }),
    );
    expect(screen.getByText("Dead even")).toBeInTheDocument();
    expect(screen.getAllByText("51%").length).toBeGreaterThan(0);
    expect(screen.getByText(/Ben hasn't played Codenames yet/)).toBeInTheDocument();
    expect(screen.getByText(/Cid has no rated games yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /another fair split/i })).toBeInTheDocument();
  });

  it("deals at random, and says so, when the ratings can't be reached", async () => {
    balance.mockRejectedValue(new Error("offline"));
    render(
      <TeamsPanel date="2026-09-26" attendees={ROSTER} lineup={["codenames"]} onBack={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /balance teams/i }));
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(screen.getByText(/dealt at random instead/)).toBeInTheDocument();
    expect(screen.queryByText("Dead even")).toBeNull();
  });

  it("asks for a game before balancing when the night has no lineup", () => {
    render(<TeamsPanel date="2026-09-26" attendees={ROSTER} onBack={() => {}} />);
    expect(screen.getByText("Pick the game to balance for")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /balance teams/i })).toBeDisabled();
  });

  it("stacks the signed-in member into the underdog team", async () => {
    balance.mockResolvedValue({
      slug: "codenames",
      teams: [
        { userIds: ["ana", "cid"], chance: 0.2 },
        { userIds: ["ben", "dee"], chance: 0.8 },
      ],
      basis: { ana: "game", ben: "game", cid: "game", dee: "game" },
    });
    render(
      <TeamsPanel
        date="2026-09-26"
        attendees={ROSTER}
        lineup={["codenames"]}
        me="ana"
        onBack={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^unbalanced/i }));
    expect(screen.getByText("Stacked for")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /stack the odds/i }));
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(balance).toHaveBeenCalledWith(expect.objectContaining({ mode: "unbalanced" }));
    expect(within(cards()[0]).getByText("Underdog")).toBeInTheDocument();
    expect(screen.getByText("Lopsided")).toBeInTheDocument();
  });

  it("asks the member to join the pool before stacking against them", () => {
    render(
      <TeamsPanel
        date="2026-09-26"
        attendees={ROSTER}
        lineup={["codenames"]}
        me="eve"
        onBack={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^unbalanced/i }));
    expect(screen.getByText("Add yourself — you're the underdog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /stack the odds/i })).toBeDisabled();
  });

  describe("adding people who aren't on the night's list", () => {
    const withQuery = (ui: ReactNode) =>
      render(<QueryClientProvider client={testQueryClient()}>{ui}</QueryClientProvider>);
    const member = (id: string, name: string) => ({
      id,
      name,
      image: null,
      tagline: null,
      accentHex: null,
      gamesOwned: 0,
      nextNightDateKey: null,
    });
    const search = () => screen.getByRole("searchbox", { name: "Add a player" });

    it("adds a member who never answered and someone who isn't on the site", async () => {
      players.mockResolvedValue({
        players: [member("ana", "Ana"), member("zoe", "Zoe Quinn")],
      });
      withQuery(<TeamsPanel date="2026-09-26" attendees={ROSTER} onBack={() => {}} />);
      random();
      fireEvent.click(screen.getByRole("button", { name: /add player/i }));
      // Ana is already on the list: only Zoe is offered.
      fireEvent.click(await screen.findByRole("button", { name: /Zoe Quinn$/ }));
      expect(screen.getAllByRole("button", { name: /Ana$/ })).toHaveLength(1);
      fireEvent.change(search(), { target: { value: "  Uncle   Bob " } });
      fireEvent.keyDown(search(), { key: "Enter" });

      expect(chip("Zoe")).toHaveAttribute("aria-pressed", "true");
      expect(chip("Uncle")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText("teams · 3 + 3")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /shuffle teams/i }));
      const dealt = cards().flatMap((c) =>
        ["Zoe", "Uncle"].filter((n) => within(c).queryAllByText(n).length > 0),
      );
      expect(dealt.sort()).toEqual(["Uncle", "Zoe"]);
    });

    it("sends a guest to the balancer and keeps them after a reload", async () => {
      players.mockResolvedValue({ players: [] });
      balance.mockImplementation(async (body: { userIds: string[] }) => ({
        slug: "codenames",
        teams: [
          { userIds: body.userIds.slice(0, 3), chance: 0.5 },
          { userIds: body.userIds.slice(3), chance: 0.5 },
        ],
        basis: Object.fromEntries(body.userIds.map((id) => [id, "game"])),
      }));
      const { unmount } = withQuery(
        <TeamsPanel
          date="2026-09-26"
          attendees={ROSTER}
          lineup={["codenames"]}
          onBack={() => {}}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: /add player/i }));
      fireEvent.change(search(), { target: { value: "Bob" } });
      fireEvent.click(screen.getByRole("button", { name: /add “bob”/i }));
      fireEvent.click(screen.getByRole("button", { name: /balance teams/i }));
      await waitFor(() => expect(cards()).toHaveLength(2));
      const sent = balance.mock.calls[0][0].userIds as string[];
      expect(sent).toHaveLength(5);
      expect(sent.filter((id) => id.startsWith("guest:"))).toHaveLength(1);

      unmount();
      withQuery(
        <TeamsPanel
          date="2026-09-26"
          attendees={ROSTER}
          lineup={["codenames"]}
          onBack={() => {}}
        />,
      );
      expect(chip("Bob")).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "Remove Bob" }));
      expect(screen.queryByRole("button", { name: /^Bob/ })).toBeNull();
    });
  });
});
