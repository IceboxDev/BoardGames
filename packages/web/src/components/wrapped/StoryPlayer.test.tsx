import type { WrappedStory } from "@boardgames/core/protocol";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoryPlayer } from "./StoryPlayer.tsx";

const story: WrappedStory = {
  year: 2026,
  userId: "ann",
  accentHex: null,
  players: { ann: { name: "Ann Example", image: null }, bob: { name: "Bob", image: null } },
  games: { azul: { title: "Azul" } },
  slides: [
    {
      kind: "stat",
      id: "nights-attended",
      chapter: "nights",
      eyebrow: "Game nights",
      headline: "You came to 12 of 20 nights.",
      value: 60,
      decimals: 0,
      unit: "%",
    },
    {
      kind: "person",
      id: "nights-twin",
      chapter: "nights",
      eyebrow: "Your table twin",
      headline: "You and Bob shared 9 nights.",
      userId: "bob",
      valueLabel: "9 nights",
    },
    {
      kind: "summary",
      id: "outro-summary",
      chapter: "outro",
      eyebrow: "Board Games Wrapped 2026",
      headline: "Ann Example",
      tiles: [{ label: "Nights", value: "12" }],
      topGames: ["azul"],
      archetypeName: "The Host",
    },
  ],
};

afterEach(() => {
  vi.useRealTimers();
});

describe("StoryPlayer", () => {
  it("steps with the keyboard, reports progress and ends on the summary", async () => {
    const onProgress = vi.fn();
    const onClose = vi.fn();
    render(<StoryPlayer story={story} onClose={onClose} onProgress={onProgress} />);
    expect(await screen.findByText("You came to 12 of 20 nights.")).toBeTruthy();
    expect(onProgress).toHaveBeenLastCalledWith(0, false);

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(await screen.findByText("You and Bob shared 9 nights.")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(await screen.findByText("You came to 12 of 20 nights.")).toBeTruthy();

    fireEvent.keyDown(window, { key: " " });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(await screen.findByRole("button", { name: "Save image" })).toBeTruthy();
    expect(onProgress).toHaveBeenLastCalledWith(2, true);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opens at the resume point", async () => {
    render(<StoryPlayer story={story} startAt={1} onClose={() => {}} />);
    expect(await screen.findByText("You and Bob shared 9 nights.")).toBeTruthy();
  });

  it("moves on by itself after a slide's time, and not while paused", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    render(<StoryPlayer story={story} onClose={() => {}} />);
    expect(screen.getByText("You came to 12 of 20 nights.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.queryByText("You and Bob shared 9 nights.")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await act(() => vi.advanceTimersByTimeAsync(7_000));
    vi.useRealTimers();
    expect(await screen.findByText("You and Bob shared 9 nights.")).toBeTruthy();
  });
});
