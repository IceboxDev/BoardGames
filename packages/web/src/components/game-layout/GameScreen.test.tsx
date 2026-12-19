import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { WIDE_BOARD_QUERY } from "../../hooks/useMediaQuery";
import GameScreen from "./GameScreen";

// The phone-safety contract. Rails are mounted in exactly one place: in the
// board row when the viewport is wide, in a bottom sheet behind the rail bar
// when it is not. The old default rendered both rails at every width, which
// on a 360px phone spent 544px on chrome before the board got a pixel.

function setViewport(wide: boolean) {
  const original = window.matchMedia;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query === WIDE_BOARD_QUERY ? wide : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
  return () => Object.defineProperty(window, "matchMedia", { configurable: true, value: original });
}

// biome-ignore lint/style/useComponentExportOnlyModules: test fixture
function Board(props: Partial<Parameters<typeof GameScreen>[0]>) {
  return (
    <GameScreen
      leftSidebar={<div>score-rail</div>}
      sidebar={<div>history-rail</div>}
      fan={<div>fan</div>}
      {...props}
    >
      <div>board</div>
    </GameScreen>
  );
}

describe("GameScreen — rails", () => {
  let restore: () => void = () => {};
  afterEach(() => restore());

  it("wide: mounts both rails in the row at the layout rail widths, no rail bar", () => {
    restore = setViewport(true);
    render(<Board leftSidebarTitle="Score" />);
    const asides = screen.getAllByRole("complementary");
    expect(asides).toHaveLength(2);
    expect(asides[0]?.className).toContain("w-board-rail");
    expect(asides[1]?.className).toContain("w-history-rail");
    expect(screen.getByText("score-rail")).toBeInTheDocument();
    expect(screen.getByText("history-rail")).toBeInTheDocument();
    expect(screen.queryByTestId("rail-bar")).toBeNull();
  });

  it("narrow: no rails in the row; the rail bar opens each rail in a bottom sheet", async () => {
    restore = setViewport(false);
    render(<Board leftSidebarTitle="Score" />);
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByText("score-rail")).toBeNull();
    expect(screen.queryByText("history-rail")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Score" }));
    const sheet = screen.getByRole("dialog", { name: "Score" });
    expect(sheet.dataset.side).toBe("bottom");
    expect(screen.getByText("score-rail")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByRole("dialog", { name: "History" })).toBeInTheDocument();
    expect(screen.getByText("history-rail")).toBeInTheDocument();
  });

  it("narrow: the left rail's sheet takes `leftSidebarLabel`, then the title, then 'Score'", () => {
    restore = setViewport(false);
    const { rerender } = render(<Board leftSidebarTitle="Approach" leftSidebarLabel="Players" />);
    expect(screen.getByRole("button", { name: "Players" })).toBeInTheDocument();
    rerender(<Board leftSidebarTitle="Approach" />);
    expect(screen.getByRole("button", { name: "Approach" })).toBeInTheDocument();
    rerender(<Board />);
    expect(screen.getByRole("button", { name: "Score" })).toBeInTheDocument();
  });

  it("narrow: only renders a button for rails the game actually passes", () => {
    restore = setViewport(false);
    render(
      <GameScreen sidebar={<div>history-rail</div>}>
        <div>board</div>
      </GameScreen>,
    );
    expect(screen.getByRole("button", { name: "History" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Score" })).toBeNull();
  });

  it("narrow + mobileRails='none': the game owns its phone panels — no rail bar", () => {
    restore = setViewport(false);
    render(<Board mobileRails="none" />);
    expect(screen.queryByTestId("rail-bar")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("narrow + pinSidebars: legacy always-visible rails", () => {
    restore = setViewport(false);
    render(<Board pinSidebars />);
    expect(screen.getAllByRole("complementary")).toHaveLength(2);
    expect(screen.queryByTestId("rail-bar")).toBeNull();
  });

  it("no rails at all: nothing extra is rendered at any width", () => {
    restore = setViewport(false);
    render(
      <GameScreen>
        <div>board</div>
      </GameScreen>,
    );
    expect(screen.queryByTestId("rail-bar")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

describe("GameScreen — fan tray", () => {
  let restore: () => void = () => {};
  afterEach(() => restore());

  it("reserves the same fixed rows for actions and fan whatever they contain", () => {
    restore = setViewport(true);
    const { rerender } = render(<Board fanActions={<span>Pass</span>} />);
    const actions = screen.getByTestId("fan-actions");
    const slot = screen.getByTestId("fan-slot");
    expect(actions.className).toContain("h-actions");
    expect(actions.className).not.toMatch(/min-h-/);
    expect(slot.className).toContain("h-fan");
    expect(slot.className).not.toMatch(/min-h-/);

    // A different control and an empty action row leave the rows' classes
    // alone — the heights are tokens, not functions of the content.
    rerender(<Board fanActions={<span>Play card</span>} fan={<div>tray</div>} />);
    expect(screen.getByTestId("fan-actions").className).toContain("h-actions");
    rerender(<Board fanActions={undefined} />);
    expect(screen.getByTestId("fan-actions").className).toContain("h-actions");
    expect(screen.getByTestId("fan-slot").className).toContain("h-fan");
  });

  it("pins the action bar below the tray, left of History", () => {
    restore = setViewport(true);
    render(
      <GameScreen sidebar={<div>log</div>} fan={<div>hand</div>} actionBar={<div>controls</div>}>
        <div>board</div>
      </GameScreen>,
    );
    const bar = screen.getByTestId("action-bar");
    // Last in the board column, which the History rail sits beside.
    expect(bar.parentElement?.lastElementChild).toBe(bar);
    expect(bar.parentElement?.contains(screen.getByTestId("fan-tray"))).toBe(true);
    expect(bar.parentElement?.contains(screen.getByRole("complementary"))).toBe(false);
  });

  it("renders no tray at all when the game has no fan", () => {
    restore = setViewport(true);
    render(<Board fan={undefined} fanActions={<div>ignored</div>} />);
    expect(screen.queryByTestId("fan-tray")).toBeNull();
  });
});

describe("GameScreen — fitTo", () => {
  let restore: (() => void) | null = null;
  afterEach(() => restore?.());

  /** A parent of the given size, and a ResizeObserver that reports it once. */
  function withParent(width: number, height: number) {
    const RO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(private cb: ResizeObserverCallback) {}
      observe() {
        this.cb([], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    const rect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      return this.dataset.parent ? ({ width, height } as DOMRect) : rect.call(this);
    };
    return () => {
      globalThis.ResizeObserver = RO;
      HTMLElement.prototype.getBoundingClientRect = rect;
    };
  }

  function fitted(width: number, height: number) {
    const undo = withParent(width, height);
    const view = setViewport(true);
    restore = () => {
      undo();
      view();
    };
    const { container } = render(
      <div data-parent="1">
        <Board fitTo={{ width: 1900, height: 1000 }} />
      </div>,
    );
    return container.querySelector<HTMLElement>("[data-parent] > div");
  }

  it("scales the whole layout down to fit a small screen, keeping its proportions", () => {
    const el = fitted(1520, 800);
    expect(el?.style.zoom).toBe("0.8");
  });

  it("scales up on a large screen, within the maximum", () => {
    expect(fitted(2660, 1400)?.style.zoom).toBe("1.4");
  });

  it("never goes below the readable minimum", () => {
    expect(fitted(900, 600)?.style.zoom).toBe("0.8");
  });

  it("does nothing at the design size", () => {
    expect(fitted(1900, 1000)?.style.zoom).toBe("");
  });
});

describe("GameScreen — phone bar", () => {
  let restore: () => void = () => {};
  afterEach(() => restore());

  const slots = () =>
    Array.from(screen.getByTestId("phone-bar").querySelectorAll("[data-slot]")).map(
      (el) => (el as HTMLElement).dataset.slot,
    );

  it("live: the same five slots in the same order, in place of the action bar", () => {
    restore = setViewport(false);
    render(<Board actionBar={<div>old-bar</div>} />);
    expect(slots()).toEqual(["menu", "left", "history", "back", "forward"]);
    expect(screen.queryByText("old-bar")).toBeNull();
    expect(screen.queryByTestId("rail-bar")).toBeNull();
  });

  it("review: menu, analysis, play, back, forward", () => {
    restore = setViewport(false);
    render(<Board mode="review" />);
    expect(slots()).toEqual(["menu", "analysis", "play", "back", "forward"]);
  });

  it("a missing rail keeps its slot, disabled", () => {
    restore = setViewport(false);
    render(
      <GameScreen>
        <div>board</div>
      </GameScreen>,
    );
    expect(slots()).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Players" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "History" })).toBeDisabled();
  });

  it("wide: no phone bar, the action bar stays", () => {
    restore = setViewport(true);
    render(<Board actionBar={<div>old-bar</div>} />);
    expect(screen.queryByTestId("phone-bar")).toBeNull();
    expect(screen.getByText("old-bar")).toBeInTheDocument();
  });

  it("‹ › step the nav; the ends disable", async () => {
    restore = setViewport(false);
    const calls: number[] = [];
    const nav = { index: 0, count: 3, step: (by: 1 | -1) => calls.push(by), go: () => {} };
    const { rerender } = render(<Board nav={nav} />);
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Forward" }));
    expect(calls).toEqual([1]);
    rerender(<Board nav={{ ...nav, index: 3 }} />);
    expect(screen.getByRole("button", { name: "Forward" })).toBeDisabled();
  });

  it("looking back in a live game: › reads Live", () => {
    restore = setViewport(false);
    render(<Board nav={{ index: 1, count: 3, step: () => {}, go: () => {}, live: false }} />);
    expect(screen.getByRole("button", { name: "Live" })).toBeEnabled();
  });

  it("looking back: the notice gives way to Back to live", async () => {
    restore = setViewport(false);
    const went: number[] = [];
    render(
      <Board
        // biome-ignore lint/correctness/noRestrictedElements: a bare stand-in control for the layout test
        notice={<button type="button">Vote</button>}
        nav={{ index: 1, count: 3, step: () => {}, go: (i) => went.push(i), live: false }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Vote" })).toBeNull();
    expect(screen.getByText("You're looking back.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back to live" }));
    expect(went).toEqual([3]);
  });

  it("☰ opens the menu sheet with the game's items in group order", async () => {
    restore = setViewport(false);
    const picked: string[] = [];
    render(
      <Board
        menu={[
          { id: "flip", label: "Flip board", group: "view", onSelect: () => picked.push("flip") },
          { id: "resign", label: "Resign", group: "game", tone: "danger", onSelect: () => {} },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    const rows = Array.from(
      screen.getByTestId("game-menu").querySelectorAll("[data-menu-item]"),
    ).map((el) => (el as HTMLElement).dataset.menuItem);
    expect(rows).toEqual(["resign", "flip"]);
    await userEvent.click(screen.getByRole("button", { name: /Flip board/ }));
    expect(picked).toEqual(["flip"]);
    expect(screen.queryByTestId("game-menu")).toBeNull();
  });

  it("noPhoneBar (table companions): the old rail bar and action bar", () => {
    restore = setViewport(false);
    render(<Board noPhoneBar actionBar={<div>old-bar</div>} />);
    expect(screen.queryByTestId("phone-bar")).toBeNull();
    expect(screen.getByTestId("rail-bar")).toBeInTheDocument();
    expect(screen.getByText("old-bar")).toBeInTheDocument();
  });
});
