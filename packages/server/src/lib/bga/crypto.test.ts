import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { bgaCookieKey, openBgaCookies, sealBgaCookies } from "./crypto.ts";

describe("BGA cookie encryption", () => {
  const key = randomBytes(32);

  it("round-trips and never stores the plaintext", () => {
    const sealed = sealBgaCookies("PHPSESSID=abc; TournoiEnLigneid=1", key);
    expect(sealed).not.toContain("PHPSESSID");
    expect(openBgaCookies(sealed, key)).toBe("PHPSESSID=abc; TournoiEnLigneid=1");
  });

  it("fails on another key or a flipped byte", () => {
    const sealed = sealBgaCookies("x=1", key);
    expect(() => openBgaCookies(sealed, randomBytes(32))).toThrow();
    const blob = Buffer.from(sealed.slice(3), "base64");
    blob[blob.length - 1] ^= 1;
    expect(() => openBgaCookies(`v1.${blob.toString("base64")}`, key)).toThrow();
  });

  it("is off without a key and refuses a malformed one", () => {
    expect(bgaCookieKey({})).toBeNull();
    expect(bgaCookieKey({ BGA_COOKIE_KEY: key.toString("base64") })?.length).toBe(32);
    expect(() => bgaCookieKey({ BGA_COOKIE_KEY: "short" })).toThrow(/32 bytes/);
  });
});
