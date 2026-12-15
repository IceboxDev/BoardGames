import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findRepoSw7 } from "./seven-wonders-agent";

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
