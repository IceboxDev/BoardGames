import { describe, expect, it } from "vitest";
import { DecryptoRecordSchema } from "./decrypto";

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
