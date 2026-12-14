import { describe, expect, it } from "vitest";
import {
  DecryptoRecordSchema,
  EncryptDrillRequestSchema,
  EncryptDrillResponseSchema,
} from "./decrypto";

const good = {
  games: 3,
  wins: 2,
  losses: 1,
  shared: 0,
  sent: 4,
  sentDecoded: 3,
  sentIntercepted: 1,
  decodes: 4,
  decodesExact: 4,
  intercepts: 5,
  interceptsExact: 2,
};

describe("DecryptoRecordSchema", () => {
  it("parses a record", () => {
    expect(DecryptoRecordSchema.parse(good)).toEqual(good);
  });
  it("rejects a negative count", () => {
    const r = DecryptoRecordSchema.safeParse({ ...good, wins: -1 });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["wins"]);
  });
  it("rejects a missing field", () => {
    const { games: _games, ...rest } = good;
    const r = DecryptoRecordSchema.safeParse(rest);
    expect(r.error?.issues[0]?.path).toEqual(["games"]);
  });
  it("rejects a fractional count", () => {
    expect(DecryptoRecordSchema.safeParse({ ...good, sent: 1.5 }).success).toBe(false);
  });
});

const drill = {
  keywords: ["chalk", "eclipse", "handcuffs", "comet"],
  tape: [[{ round: 1, clue: "Dover" }], [], [{ round: 1, clue: "wrists" }], []],
  round: 2,
  code: [3, 2, 4],
  clues: ["click", "corona", "tail"],
};

describe("EncryptDrillRequestSchema", () => {
  it("parses a drill answer", () => {
    expect(EncryptDrillRequestSchema.parse(drill)).toEqual(drill);
  });
  it("rejects a code that repeats a digit", () => {
    const r = EncryptDrillRequestSchema.safeParse({ ...drill, code: [3, 3, 4] });
    expect(r.error?.issues[0]?.path).toEqual(["code"]);
  });
  it("rejects a blank clue", () => {
    const r = EncryptDrillRequestSchema.safeParse({ ...drill, clues: ["click", " ", "tail"] });
    expect(r.error?.issues[0]?.path).toEqual(["clues", 1]);
  });
  it("rejects a tape without four columns", () => {
    const r = EncryptDrillRequestSchema.safeParse({ ...drill, tape: drill.tape.slice(0, 3) });
    expect(r.error?.issues[0]?.path).toEqual(["tape"]);
  });
});

describe("EncryptDrillResponseSchema", () => {
  const read = { code: [3, 2, 4], reasons: ["a", "b", ""] };
  it("parses both reads", () => {
    const body = { reader: "Analyst", decode: read, intercept: read };
    expect(EncryptDrillResponseSchema.parse(body)).toEqual(body);
  });
  it("rejects a digit out of range", () => {
    const r = EncryptDrillResponseSchema.safeParse({
      reader: "Analyst",
      decode: { ...read, code: [5, 2, 4] },
      intercept: read,
    });
    expect(r.error?.issues[0]?.path).toEqual(["decode", "code", 0]);
  });
});
