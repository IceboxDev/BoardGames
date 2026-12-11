import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "../ui/Button";
import { optionChoice, packSpans } from "./option-logic";
import { SetupOptionRows, SetupOptions } from "./SetupOptions";

describe("packSpans", () => {
  it("fills every 12-column row: the last option of a row takes what is left", () => {
    // A third + three quarters = 13 → the fourth option starts a new row.
    expect(packSpans(["m", "s", "s", "s"])).toEqual([4, 3, 5, 12]);
    // Chess: play as (s) + time (l) + takebacks (s) = exactly one row.
    expect(packSpans(["s", "l", "s"])).toEqual([3, 6, 3]);
    // One lonely option spans the row.
    expect(packSpans(["s"])).toEqual([12]);
    // A full-width option after a short row closes that row first.
    expect(packSpans(["s", "s", "full"])).toEqual([3, 9, 12]);
    expect(packSpans([])).toEqual([]);
  });

  it("never leaves a row short of 12", () => {
    const rows = (spans: number[]) => {
      const out: number[] = [];
      let sum = 0;
      for (const s of spans) {
        sum += s;
        if (sum === 12) {
          out.push(sum);
          sum = 0;
        }
      }
      return { out, left: sum };
    };
    for (const input of [
      ["s", "m", "l", "s", "full", "m"],
      ["l", "l", "l"],
      ["m", "m", "m", "m", "s"],
    ] as const) {
      expect(rows(packSpans(input)).left).toBe(0);
    }
  });
});

describe("SetupOptions", () => {
  const options = [
    { id: "mode", label: "Mode", summary: "Elder", control: <Button>Elder</Button> },
    {
      id: "safe",
      label: "Beginners",
      summary: "Always safe",
      disabled: true,
      note: "Rookie's Mountains are always safe.",
      control: <Button disabled>Safe</Button>,
    },
  ];

  it("renders each option's label, control and note in the panel, and dims a disabled one", () => {
    render(<SetupOptions options={options} />);
    // The panel (sm and up) holds the real controls; the phone rows only summaries.
    expect(screen.getByRole("button", { name: "Elder" })).toBeTruthy();
    expect(screen.getByText("Rookie's Mountains are always safe.")).toBeTruthy();
    const labels = screen.getAllByText("Beginners");
    expect(labels.some((l) => l.parentElement?.className.includes("opacity-60"))).toBe(true);
  });

  it("lists each option as a phone row with its value, opening its control in a sheet", () => {
    render(<SetupOptionRows options={options} />);
    expect(screen.getByText("Always safe")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Elder" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Mode/ }));
    expect(screen.getByRole("button", { name: "Elder" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Beginners/ }).hasAttribute("disabled")).toBe(true);
  });

  describe("a choice", () => {
    const pick = vi.fn();
    const words = {
      id: "words",
      label: "Words",
      summary: "English",
      choice: optionChoice(
        "en",
        [
          { value: "en", label: "English" },
          { value: "de", label: "Deutsch" },
        ],
        pick,
      ),
    };
    const timer = {
      id: "timer",
      label: "Clue timer",
      summary: "No limit",
      about: "How long a spymaster has.",
      choice: optionChoice(
        0,
        [
          { value: 0, label: "No limit", hint: "Take your time." },
          { value: 60, label: "1 min", hint: "Brisk." },
        ],
        pick,
      ),
    };

    it("sits in its phone row when short, and picks there", () => {
      pick.mockClear();
      render(<SetupOptionRows options={[words]} />);
      fireEvent.click(screen.getByRole("button", { name: "Deutsch" }));
      expect(pick).toHaveBeenCalledWith("de");
    });

    it("opens a sheet of values with hints when long; a tap picks and closes it", () => {
      pick.mockClear();
      render(<SetupOptionRows options={[timer]} />);
      fireEvent.click(screen.getByRole("button", { name: /Clue timer/ }));
      expect(screen.getByText("How long a spymaster has.")).toBeTruthy();
      expect(screen.getByText("Brisk.")).toBeTruthy();
      fireEvent.click(screen.getByRole("radio", { name: /1 min/ }));
      expect(pick).toHaveBeenCalledWith(60);
      expect(screen.queryByText("Brisk.")).toBeNull();
    });

    it("draws a segmented control in the panel", () => {
      render(<SetupOptions options={[words]} />);
      expect(screen.getAllByRole("button", { name: "English" }).length).toBeGreaterThan(0);
    });
  });

  it("renders nothing without options", () => {
    const { container } = render(<SetupOptions options={[]} />);
    expect(container.firstChild).toBeNull();
  });

  describe("fitted to the phone screen", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    const many = ["A", "B", "C", "D", "E", "F"].map((name) => ({
      id: name,
      label: `Option ${name}`,
      summary: `Value ${name}`,
      control: <Button>Pick {name}</Button>,
    }));

    function renderInBox(heightPx: number) {
      vi.stubGlobal(
        "ResizeObserver",
        class {
          observe() {}
          disconnect() {}
        },
      );
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(heightPx);
      render(<SetupOptionRows options={many} fit />);
    }

    it("shows the rows that fit and gathers the rest behind More options", () => {
      renderInBox(4 * 45); // room for four rows
      expect(screen.getByText("Value C")).toBeTruthy();
      expect(screen.queryByText("Value D")).toBeNull();
      expect(screen.getByText("3 more")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /More options/ }));
      for (const name of ["D", "E", "F"])
        expect(screen.getByRole("button", { name: `Pick ${name}` })).toBeTruthy();
    });

    it("shows every row when they all fit", () => {
      renderInBox(6 * 45);
      expect(screen.getByText("Value F")).toBeTruthy();
      expect(screen.queryByText(/more$/)).toBeNull();
    });
  });
});
