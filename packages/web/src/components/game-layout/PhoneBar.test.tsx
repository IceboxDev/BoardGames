import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { indexNav } from "./move-nav";
import { PhoneBar } from "./PhoneBar";
import { HOLD_JUMP_MS } from "./useHoldRepeat";

// A game of `count` steps whose ‹ › are the phone bar's, starting at `start`.
// biome-ignore lint/style/useComponentExportOnlyModules: test-local harness; never exported
function Harness({ start, count }: { start: number; count: number }) {
  const [index, setIndex] = useState(start);
  return (
    <>
      <output data-testid="index">{index}</output>
      <PhoneBar
        mode="live"
        nav={indexNav(index, count, setIndex)}
        onMenu={() => {}}
        left={null}
        panel={null}
      />
    </>
  );
}

const button = (name: "Back" | "Forward") => screen.getByRole("button", { name });
const shown = () => Number(screen.getByTestId("index").textContent);
// A finger: the press lands on the button, the lift is heard wherever it happens.
const press = (name: "Back" | "Forward") =>
  fireEvent(button(name), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
const lift = () => fireEvent(window, new MouseEvent("pointerup", { bubbles: true }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("PhoneBar step buttons", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("steps once per tap", () => {
    render(<Harness start={3} count={3} />);
    for (const expected of [2, 1, 0]) {
      press("Back");
      wait(80);
      lift();
      expect(shown()).toBe(expected);
    }
    wait(HOLD_JUMP_MS * 2);
    expect(shown()).toBe(0);
  });

  it("stops repeating when a step reaches the end, so the other button isn't fought", () => {
    render(<Harness start={2} count={3} />);
    // Forward to the live position: the button turns disabled under the finger,
    // and its own pointerup never comes.
    press("Forward");
    wait(80);
    expect(shown()).toBe(3);
    expect(button("Forward")).toBeDisabled();
    // Straight back, as on the phone: each tap must stay one step back.
    press("Back");
    wait(80);
    lift();
    expect(shown()).toBe(2);
    wait(HOLD_JUMP_MS * 2);
    expect(shown()).toBe(2);
  });

  it("repeats while held and stops when the finger lifts anywhere", () => {
    render(<Harness start={10} count={10} />);
    press("Back");
    wait(700);
    const held = shown();
    expect(held).toBeLessThan(9);
    lift();
    wait(HOLD_JUMP_MS * 2);
    expect(shown()).toBe(held);
  });
});

describe("PhoneBar review middle button", () => {
  const nav = { ...indexNav(0, 3, () => {}), togglePlay: () => {}, playing: false };
  const bar = (again?: { label: string; onSelect: () => void }) =>
    render(
      <PhoneBar mode="review" nav={nav} onMenu={() => {}} left={null} panel={null} again={again} />,
    );

  it("offers play again after a game", () => {
    const onSelect = vi.fn();
    bar({ label: "Play again", onSelect });
    fireEvent.click(screen.getByRole("button", { name: "Play again" }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Autoplay" })).toBeNull();
  });

  it("says Autoplay, not Play, when there is nothing to play again", () => {
    bar();
    expect(screen.getByRole("button", { name: "Autoplay" })).toBeTruthy();
  });
});
