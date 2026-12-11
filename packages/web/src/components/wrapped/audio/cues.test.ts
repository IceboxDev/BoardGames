import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CUES, TUNES } from "./engine.ts";

const DIR = join(__dirname, "../../../assets/wrapped/audio");
const files = readdirSync(DIR).filter((f) => f.endsWith(".mp3"));
const credits = readFileSync(join(DIR, "CREDITS.md"), "utf8");

describe("wrapped audio", () => {
  const wanted = [...Object.values(CUES).flat(), ...TUNES.map((t) => `tune-${t}`)];

  it("has a file for every cue variation and tune", () => {
    for (const name of wanted) expect(files, name).toContain(`${name}.mp3`);
  });

  it("ships no file that nothing plays", () => {
    for (const f of files) expect(wanted, f).toContain(f.replace(/\.mp3$/, ""));
  });

  it("credits every file's source", () => {
    for (const name of wanted) {
      const stem = name.replace(/-\d+$/, "");
      expect(credits, name).toContain(stem);
    }
  });
});
