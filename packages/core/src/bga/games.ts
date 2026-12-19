// ── Which of our games Board Game Arena hosts ───────────────────────────
//
// The one record of it, for every playable game: the BGA game key (the
// `game=` of its game panel), BGA's name for it and the day it was checked —
// or `null`, checked and not on BGA. The Multiplayer screen offers BGA from
// it (a working entry where one is built, else a "Coming soon" card).
//
// Checked 2026-12-16 against each game panel (`gamepanel?game=<key>`: a real
// key answers with "Play <name> online on Board Game Arena", an unknown one
// with an error) and against BGA's full public game list that every panel
// page carries (1,484 games, released and beta, with their BGG ids), by BGG id
// and by name. Alpha ports aren't in the public list: an unannounced one
// could exist. Recheck a `null` before building anything on it.

export interface BgaListing {
  /** BGA's game key: `https://boardgamearena.com/gamepanel?game=<id>`. */
  id: string;
  /** BGA's display name. */
  name: string;
  /** The day the listing was checked (YYYY-MM-DD). */
  checked: string;
}

const CHECKED = "2026-12-16";
const on = (id: string, name: string): BgaListing => ({ id, name, checked: CHECKED });

export const BGA_GAMES: Readonly<Record<string, BgaListing | null>> = {
  // Edition not stated by BGA. Also there, other games: sevenwondersduel,
  // sevenwondersarchitects, sevenwondersdice.
  "7-wonders": on("sevenwonders", "7 Wonders"),
  "blood-on-the-clocktower": null,
  // No bughouse ("bug" is an unrelated game; Martian / Commander Chess aren't it).
  "chess-bughouse": null,
  chess: on("chess", "Chess"),
  "codenames-duet": null,
  codenames: null,
  "connect-4": on("connectfour", "Connect 4"),
  decrypto: on("decrypto", "Decrypto"),
  "dungeons-and-dragons": null,
  durak: on("durak", "Durak"),
  "exploding-kittens": on("explodingkittens", "Exploding Kittens"),
  // The key is `classicgo`; `go` doesn't exist.
  go: on("classicgo", "Go"),
  "lost-cities": on("lostcities", "Lost Cities"),
  pandemic: on("pandemic", "Pandemic"),
  parks: on("parks", "Parks"),
  quiztopia: null,
  // Searched senso, sensobattleforjapan (Shogun is a different game).
  "senso-battle-for-japan": null,
  set: null,
  "sky-team": on("skyteam", "Sky Team"),
  // The base game (BGG 133473); Sushi Go Party! is BGA's separate `sushigoparty`.
  "sushi-go": on("sushigo", "Sushi Go!"),
  "the-hunger": null,
  // Neither The Resistance nor Avalon.
  "the-resistance": null,
};

/** The game's BGA listing, or `null` when BGA doesn't host it. */
export function bgaListing(slug: string): BgaListing | null {
  return BGA_GAMES[slug] ?? null;
}

/** The listing's BGA game page. */
export function bgaGameUrl(listing: BgaListing): string {
  return `https://boardgamearena.com/gamepanel?game=${listing.id}`;
}
