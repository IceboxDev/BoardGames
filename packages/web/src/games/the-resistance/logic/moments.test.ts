import type { ResistanceRecord } from "@boardgames/core/games/the-resistance/record";
import { VariantsSchema } from "@boardgames/core/games/the-resistance/record";
import { describe, expect, it } from "vitest";
import { briefing, momentsBetween, revealedCards } from "./moments";

const NAMES = ["Ann", "Vera", "Milo", "Juno", "Tomas"];
const team = [0, 1];

function viewOf(rounds: ResistanceRecord["rounds"], rejections = 0) {
  return {
    record: { playerCount: 5, variants: VariantsSchema.parse({}), firstLeader: 0, rounds },
    seat: 0,
    looks: [],
    rejections,
    phase: "voting" as const,
  };
}
const open = { leader: 0, mission: 0, team, votes: null };
const passed = { ...open, votes: [true, true, true, false, false] };
const failed = { ...open, votes: [true, false, false, false, false] };
const result = { mission: 0, team, fails: 1, success: false };

describe("table announcements", () => {
  it("says nothing when nothing public happened", () => {
    const v = viewOf([{ proposals: [open], result: null }]);
    expect(momentsBetween(v, v, NAMES)).toEqual([]);
  });

  it("announces a counted vote once, with who leaves", () => {
    const before = viewOf([{ proposals: [open], result: null }]);
    const after = viewOf([{ proposals: [passed], result: null }]);
    const [m, ...rest] = momentsBetween(before, after, NAMES);
    expect(rest).toEqual([]);
    expect(m).toMatchObject({ title: "Approved 3 to 2", scene: "scene-mission" });
    expect(m?.text).toContain("Ann, Vera");
    expect(momentsBetween(after, after, NAMES)).toEqual([]);
  });

  it("warns at the fourth rejection", () => {
    const four = Array.from({ length: 4 }, () => failed);
    const before = viewOf([{ proposals: four.slice(0, 3), result: null }], 3);
    const after = viewOf([{ proposals: four, result: null }], 4);
    expect(momentsBetween(before, after, NAMES).map((m) => m.scene)).toEqual([
      "scene-vote",
      "scene-hammer",
    ]);
  });

  it("turns over a mission's cards by count, the sabotage last", () => {
    const before = viewOf([{ proposals: [passed], result: null }]);
    const after = viewOf([{ proposals: [passed], result }]);
    const [m] = momentsBetween(before, after, NAMES);
    expect(m).toMatchObject({ scene: "scene-sabotage", cards: ["success", "fail"] });
  });

  it("counts module cards inside the team, Chief Fails inside the Fails", () => {
    expect(
      revealedCards({
        ...result,
        team: [0, 1, 2, 3],
        fails: 2,
        chiefFails: 1,
        rogueSuccesses: 1,
      }),
    ).toEqual(["success", "rogue-success", "fail", "chief-fail"]);
  });

  it("briefs only before the first proposal", () => {
    expect(briefing(viewOf([]), "Spy")?.text).toContain("Spy");
    expect(briefing(viewOf([{ proposals: [open], result: null }]), "Spy")).toBeNull();
  });
});
