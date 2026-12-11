import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameOverLayout } from "./GameOverLayout";

const original = window.matchMedia;
function asPhone(phone: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: phone ? !/min-width:\s*64rem/.test(query) : true,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
afterEach(() => {
  Object.defineProperty(window, "matchMedia", { configurable: true, value: original });
});

describe("GameOverLayout", () => {
  it("puts the actions in a phone bar of icon cells on a phone", () => {
    asPhone(true);
    const again = vi.fn();
    render(
      <GameOverLayout
        headline="You win!"
        actions={[
          { kind: "play-again", label: "Play Again", variant: "primary", onClick: again },
          { kind: "change-setup", label: "Change Setup", variant: "secondary", onClick: vi.fn() },
          { label: "Final board", variant: "secondary", onClick: vi.fn() },
        ]}
      />,
    );
    const bar = screen.getByTestId("game-over-bar");
    expect(within(bar).getAllByRole("button")).toHaveLength(3);
    fireEvent.click(within(bar).getByRole("button", { name: "Play Again" }));
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("keeps the button footer on a wide screen", () => {
    asPhone(false);
    render(
      <GameOverLayout
        headline="You win!"
        actions={[{ label: "Play Again", variant: "primary", onClick: vi.fn() }]}
      />,
    );
    expect(screen.queryByTestId("game-over-bar")).toBeNull();
    expect(screen.getByRole("button", { name: "Play Again" })).toBeInTheDocument();
  });
});
