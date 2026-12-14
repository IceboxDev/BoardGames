import { describe, expect, it } from "vitest";
import { DRILLS } from "./drills.generated";
import {
  encryptDrills,
  encryptOrder,
  encryptVerdict,
  nextEncryptSession,
  recordEncrypt,
  scoreEncrypt,
  summarizeEncrypt,
} from "./encrypt-model";

const drill = encryptDrills(DRILLS)[0];
if (!drill) throw new Error("no encrypt drill in the bundle");
const code = drill.code as [1 | 2 | 3 | 4, 1 | 2 | 3 | 4, 1 | 2 | 3 | 4];
const wrong = code.map((d) => ((d % 4) + 1) as 1 | 2 | 3 | 4) as typeof code;
const read = (decode: typeof code, intercept: typeof code) => ({
  reader: "Analyst",
  decode: { code: decode, reasons: ["", "", ""] as [string, string, string] },
  intercept: { code: intercept, reasons: ["", "", ""] as [string, string, string] },
});

describe("encrypt drills", () => {
  it("uses only drills with all four keywords and a code", () => {
    expect(encryptDrills(DRILLS).every((d) => d.keywords?.length === 4)).toBe(true);
  });

  it("scores a clean transmission: decoded, not intercepted", () => {
    const r = scoreEncrypt(drill, ["a", "b", "c"], read(code, wrong));
    expect(r.decoded).toBe(true);
    expect(r.intercepted).toBe(false);
    expect(encryptVerdict(r).good).toBe(true);
    expect(summarizeEncrypt([r])).toEqual({ drills: 1, clean: 1, decoded: 1, intercepted: 0 });
  });

  it("an intercepted code is never good, even when decoded", () => {
    const r = scoreEncrypt(drill, ["a", "b", "c"], read(code, code));
    expect(encryptVerdict(r).good).toBe(false);
    expect(r.interceptHits).toEqual([true, true, true]);
  });

  it("deals unseen drills first and starts the pass over when they run out", () => {
    const order = encryptOrder(DRILLS);
    const first = nextEncryptSession(order, { seen: [], played: 0, clean: 0 }, 2);
    expect(first.drills).toEqual(order.slice(0, 2));
    let p = first.progress;
    for (const d of order.slice(0, order.length - 1)) {
      p = recordEncrypt(p, scoreEncrypt(d, ["a", "b", "c"], read(wrong, wrong)));
    }
    const wrapped = nextEncryptSession(order, p, 2);
    expect(wrapped.drills[0]).toBe(order[order.length - 1]);
    expect(wrapped.progress.seen).toEqual([]);
  });
});
