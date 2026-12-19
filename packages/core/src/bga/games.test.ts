import { describe, expect, it } from "vitest";
import { GAME_MANIFESTS } from "../games/manifests";
import { BGA_GAMES, bgaGameUrl, bgaListing } from "./games";

describe("BGA listing", () => {
  it("records every server game, listed or not", () => {
    const slugs = GAME_MANIFESTS.map((m) => m.slug);
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs) expect(BGA_GAMES, slug).toHaveProperty([slug]);
  });

  it("keeps keys BGA-shaped, unique and dated", () => {
    const listed = Object.values(BGA_GAMES).filter((l) => l !== null);
    for (const l of listed) {
      expect(l.id).toMatch(/^[a-z0-9]+$/);
      expect(l.name.trim()).not.toBe("");
      expect(l.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(new Set(listed.map((l) => l.id)).size).toBe(listed.length);
  });

  it("answers null for a game BGA doesn't host, or one it doesn't know", () => {
    expect(bgaListing("codenames")).toBeNull();
    expect(bgaListing("no-such-game")).toBeNull();
    const go = bgaListing("go");
    expect(go?.id).toBe("classicgo");
    expect(go && bgaGameUrl(go)).toBe("https://boardgamearena.com/gamepanel?game=classicgo");
  });
});
