import type { Learning } from "@boardgames/core/games/chess/trainer/drill";
import { TRAINER_FOLDERS } from "@boardgames/core/games/chess/trainer/folders";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { flatten } from "./folder-tree";
import { aboutTime, byFarmWait, farmWait, spanText, suggestions } from "./home-plan";
import { TrainerHome } from "./TrainerHome";

const placed = flatten(TRAINER_FOLDERS.w).filter((p) => p.parents.length > 0);
const [a, b, c, d] = placed;

const l = (over: Partial<Learning>): Learning => ({
  learnt: 0,
  learning: 0,
  fresh: 0,
  due: 0,
  practisedToday: 0,
  pending: 0,
  growing: 0,
  unasked: 0,
  unreached: 0,
  ...over,
});

describe("trainer home", () => {
  it("suggests due folders first, then finished folders before ones the farm may add to", () => {
    if (!a || !b || !c || !d) throw new Error("not enough folders");
    const due = { placed: a, l: l({ learnt: 5, due: 2 }), games: 10 };
    const growing = { placed: b, l: l({ fresh: 9, pending: 3 }), games: 9000 };
    const finished = { placed: c, l: l({ fresh: 4 }), games: 100 };
    const updated = { placed: d, l: l({ learnt: 6, fresh: 1 }), games: 50 };
    expect(suggestions([growing, finished, due, updated]).map((f) => f.placed)).toEqual([
      a,
      d,
      c,
      b,
    ]);
  });

  it("leads with the next folder, studies it whole and lets a thumbnail take its place", () => {
    if (!a || !b) throw new Error("not enough folders");
    const onDrill = vi.fn();
    render(
      <TrainerHome
        color="w"
        overview={null}
        onDrill={onDrill}
        onShowMap={() => {}}
        onShowBoard={() => {}}
        folders={[
          { placed: a, l: l({ fresh: 8 }), games: 5000 },
          { placed: b, l: l({ learnt: 3, due: 3 }), games: 10 },
        ]}
      />,
    );
    expect(screen.getByText("Due now")).toBeTruthy();
    // No move counts anywhere: a folder is studied whole.
    expect(screen.queryByText(/\d+ new/)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /Review the folder/ })[0] as HTMLElement);
    expect(onDrill).toHaveBeenCalledWith(b.folder.id);
    const card = screen
      .getAllByRole("button", { pressed: false })
      .find((el) => el.textContent?.includes("New")) as HTMLElement;
    fireEvent.click(card);
    expect(screen.getByText(/Selected · New/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /Learn the folder/ })[0] as HTMLElement);
    expect(onDrill).toHaveBeenLastCalledWith(a.folder.id);
  });
});

describe("back from the farm", () => {
  const eta = (seconds: number) => ({ kind: "eta" as const, seconds });

  it("waits for a folder's last position: running ends in what's left of a job, queued after its place", () => {
    const places = {
      a: { status: "running" as const, ahead: 0, runningSeconds: 200 },
      old: { status: "running" as const, ahead: 0 },
      b: { status: "queued" as const, ahead: 9 },
    };
    // 10 lanes, 600 s a job: a has 400 s left; b is in the first round.
    expect(farmWait([{ fen: "a" }], places, 10, 0, 600)).toEqual(eta(400));
    // A running search whose start is unknown (an older server): half a job.
    expect(farmWait([{ fen: "old" }], places, 10, 0, 600)).toEqual(eta(300));
    expect(farmWait([{ fen: "a" }, { fen: "b" }, { fen: "gone" }], places, 10, 0, 600)).toEqual(
      eta(900),
    );
    expect(farmWait([{ fen: "b" }], places, 0, 0, 600)).toBeNull();
    expect(farmWait([{ fen: "gone" }], places, 10, 0, 600)).toBeNull();
  });

  it("gives no estimate for a search already running past the average job", () => {
    const days = (n: number) => n * 86_400;
    const places = {
      bongcloud: { status: "running" as const, ahead: 0, runningSeconds: days(35) },
      kloosterboer: { status: "running" as const, ahead: 0, runningSeconds: days(36) },
      q: { status: "queued" as const, ahead: 0 },
    };
    // Bongcloud's search has run 35 days against an 8 h average: not "about 4 h".
    expect(farmWait([{ fen: "bongcloud" }, { fen: "q" }], places, 24, 2, 8 * 3600)).toEqual({
      kind: "long",
      searches: 1,
      runningSeconds: days(35),
    });
    expect(
      farmWait([{ fen: "bongcloud" }, { fen: "kloosterboer" }], places, 24, 2, 8 * 3600),
    ).toEqual({ kind: "long", searches: 2, runningSeconds: days(36) });
  });

  it("moves the queue on the lanes that aren't held by long searches", () => {
    const places = { q: { status: "queued" as const, ahead: 20 } };
    // 24 lanes, 20 held: the 4 others take it in the sixth round.
    expect(farmWait([{ fen: "q" }], places, 24, 20, 600)).toEqual(eta(300 + 6 * 600));
    // Every lane held: one is still counted, so the queue never stops.
    expect(farmWait([{ fen: "q" }], places, 4, 4, 600)).toEqual(eta(300 + 21 * 600));
  });

  it("names the timed folders first and the ones held by a long search after, with no estimate", () => {
    if (!a || !b) throw new Error("not enough folders");
    render(
      <TrainerHome
        color="w"
        overview={null}
        onDrill={() => {}}
        onShowMap={() => {}}
        onShowBoard={() => {}}
        folders={[
          { placed: a, l: l({ pending: 1 }), games: 50 },
          { placed: b, l: l({ pending: 1 }), games: 40 },
        ]}
        waitingIn={
          new Map([
            [a.folder.id, [{ fen: "held", kind: "user" as const }]],
            [b.folder.id, [{ fen: "soon", kind: "user" as const }]],
          ])
        }
        farmQueue={{
          places: {
            held: { status: "running", ahead: 0, runningSeconds: 35 * 86_400 },
            soon: { status: "running", ahead: 0, runningSeconds: 3600 },
          },
          lanes: 24,
          longLanes: 1,
          avgSeconds: 8 * 3600,
        }}
      />,
    );
    const line = screen.getByText(/Next back from the farm/).closest("p");
    expect(line?.textContent).toMatch(/in about 7 h\. At the earliest/);
    expect(line?.textContent).toMatch(
      /Held up by a long search, no estimate: .+ \(a search running for 35 days\)\./,
    );
    expect(line?.textContent).not.toMatch(/about 4 h/);
  });

  it("orders estimates soonest first, then long searches, the shortest-running first", () => {
    const waits = [
      { kind: "long" as const, searches: 1, runningSeconds: 900_000 },
      eta(7200),
      { kind: "long" as const, searches: 1, runningSeconds: 100_000 },
      eta(600),
    ];
    expect([...waits].sort(byFarmWait)).toEqual([waits[3], waits[1], waits[2], waits[0]]);
    expect(aboutTime(900)).toBe("about 15 min");
    expect(aboutTime(5 * 3600)).toBe("about 5 h");
    expect(aboutTime(4 * 86400)).toBe("about 4 days");
    expect(spanText(35 * 86400)).toBe("35 days");
  });
});

describe("loading", () => {
  it('shows the page\'s shape while loading, never "nothing to study"', () => {
    render(
      <TrainerHome
        color="w"
        overview={null}
        onDrill={() => {}}
        onShowMap={() => {}}
        onShowBoard={() => {}}
        folders={[]}
        loading
      />,
    );
    expect(screen.queryByText("Nothing to study yet")).toBeNull();
    expect(screen.getByText("Loading your folders…")).toBeTruthy();
  });
});
