import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonOfAction, canonXOfAction } from "@boardgames/core/games/7-wonders/ai/cpp-bridge";
import { createInitialState } from "@boardgames/core/games/7-wonders/game-engine";
import { getLegalActions } from "@boardgames/core/games/7-wonders/rules";
import { afterEach, describe, expect, it } from "vitest";
import { findRepoSw7, parseMoveAnswer } from "./seven-wonders-agent";

describe("findRepoSw7", () => {
  let root = "";
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  function repo(): string {
    root = mkdtempSync(join(tmpdir(), "sw7-"));
    mkdirSync(join(root, "cpp/seven-wonders/build"), { recursive: true });
    writeFileSync(join(root, "cpp/seven-wonders/build/sw7"), "");
    return root;
  }

  it("finds the binary from the source folder and from the bundle", () => {
    const r = repo();
    const bin = join(r, "cpp/seven-wonders/build/sw7");
    for (const from of ["packages/server/src/games", "packages/server/dist"]) {
      mkdirSync(join(r, from), { recursive: true });
      expect(findRepoSw7(join(r, from))).toBe(bin);
    }
  });

  it("answers null when no folder above has it", () => {
    root = mkdtempSync(join(tmpdir(), "sw7-none-"));
    expect(findRepoSw7(root)).toBeNull();
  });
});

describe("parseMoveAnswer", () => {
  const base = createInitialState({ playerCount: 4, seed: 11, sideMode: "random" });
  const x = createInitialState({
    playerCount: 5,
    seed: 12,
    sideMode: "random",
    leaders: true,
    cities: true,
    armada: true,
  });

  it("maps a base game's 5-number answer to its legal action", () => {
    const legal = getLegalActions(base, 1);
    const pick = legal[legal.length - 1];
    expect(parseMoveAnswer(base, 1, `${canonOfAction(pick).join(" ")}\n`)).toEqual(pick);
  });

  it("maps an expansion game's 10-number answer (the Leaders draft here)", () => {
    expect(x.step).toBe("draft");
    const legal = getLegalActions(x, 2);
    expect(legal.length).toBeGreaterThan(1);
    for (const action of legal) {
      expect(parseMoveAnswer(x, 2, canonXOfAction(action).join(" "))).toEqual(action);
    }
  });

  it("declines the no-move sentinel, a base tuple in an expansion game and garbage", () => {
    expect(parseMoveAnswer(x, 0, "6 0 0 0 0")).toBeNull();
    expect(parseMoveAnswer(base, 0, "6 0 0 0 0")).toBeNull(); // no pending choice to skip
    expect(parseMoveAnswer(base, 0, "")).toBeNull();
    expect(parseMoveAnswer(x, 0, "20 9999 0 0 0 0 0 0 0 0")).toBeNull();
    expect(parseMoveAnswer(x, 0, "a b c")).toBeNull();
  });
});
