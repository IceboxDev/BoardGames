import { TRAINER_FOLDERS } from "@boardgames/core/games/chess/trainer/folders";
import { describe, expect, it } from "vitest";
import { flatten } from "./folder-tree";
import { displayName } from "./home-plan";

const white = flatten(TRAINER_FOLDERS.w, []);
const at = (moves: string) => {
  const p = white.find((x) => x.folder.moves.join(" ") === moves);
  if (!p) throw new Error(`no folder at ${moves}`);
  return p;
};
const RUY = "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1";

describe("displayName", () => {
  it("leads a coined name with the nearest official one, opponent moves in brackets", () => {
    expect(displayName(at(`${RUY} d7d6 c2c3 e8g8`), "w")).toBe("Averbakh (Castles)");
  });

  it("is just the name when the folder's own name is official", () => {
    expect(displayName(at(`${RUY} d7d6`), "w")).toBe("Averbakh");
  });

  it("leaves your own moves and filler names out of the brackets", () => {
    expect(displayName(at(`${RUY} d7d6 c2c3`), "w")).toBe("Averbakh");
  });
});
