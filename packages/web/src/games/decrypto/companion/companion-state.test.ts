import { describe, expect, it } from "vitest";
import {
  ALL_CODES,
  type Code,
  CodeSchema,
  cluesByKeyword,
  cryptoRandomInt,
  drawCode,
  type Game,
  type GameAction,
  GameSchema,
  gameReducer,
  judgeKeywords,
  judgeRound,
  newGame,
  type TeamIndex,
  type TokenKind,
} from "./companion-state";

const play = (game: Game | null, ...actions: GameAction[]): Game => {
  const next = actions.reduce<Game | null>(gameReducer, game);
  if (!next) throw new Error("no game");
  return next;
};

const token = (team: TeamIndex, kind: TokenKind, delta: 1 | -1 = 1): GameAction => ({
  type: "token",
  team,
  token: kind,
  delta,
});
const endRound: GameAction = { type: "endRound" };

/** A standard game moved to round `round` (2+) with no tokens. */
const atRound = (round: number, mode: "standard" | "interceptor" = "standard") => {
  let game = newGame(mode, ["", ""]);
  while (game.round < round) game = play(game, endRound);
  return game;
};

/** Standard game teams with these token counts, judged at `round`. */
const judge = (counts: [[number, number], [number, number]], round = 3) =>
  judgeRound({
    mode: "standard",
    round,
    teams: [
      { name: "W", interceptions: counts[0][0], miscommunications: counts[0][1] },
      { name: "B", interceptions: counts[1][0], miscommunications: counts[1][1] },
    ],
  });

describe("codes", () => {
  it("the deck is the 24 codes of three distinct digits 1–4", () => {
    expect(ALL_CODES).toHaveLength(24);
    expect(new Set(ALL_CODES.map((c) => c.join(""))).size).toBe(24);
    for (const code of ALL_CODES) expect(CodeSchema.safeParse(code).success).toBe(true);
  });

  it("every draw is a valid code, and each card can be drawn", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 24; i++) seen.add(drawCode(() => i).join(""));
    expect(seen.size).toBe(24);
    for (let i = 0; i < 200; i++) {
      const code = drawCode();
      expect(new Set(code).size).toBe(3);
      expect(code.every((d) => d >= 1 && d <= 4)).toBe(true);
    }
  });

  it("rejects a code with a repeated digit", () => {
    expect(CodeSchema.safeParse([1, 1, 2]).success).toBe(false);
  });

  it("cryptoRandomInt stays in range", () => {
    for (let i = 0; i < 500; i++) {
      const v = cryptoRandomInt(24);
      expect(Number.isInteger(v) && v >= 0 && v < 24).toBe(true);
    }
  });
});

describe("verdicts — standard game", () => {
  it("continues while nobody has two of anything", () => {
    expect(
      judge([
        [1, 1],
        [1, 0],
      ]),
    ).toEqual({ status: "continue" });
  });

  it("two interceptions win; two miscommunications lose", () => {
    expect(
      judge([
        [2, 0],
        [0, 1],
      ]),
    ).toEqual({ status: "over", verdict: { winner: 0, by: "tokens" } });
    expect(
      judge([
        [0, 2],
        [0, 0],
      ]),
    ).toEqual({ status: "over", verdict: { winner: 1, by: "tokens" } });
    // One wins and the other loses: no conflict, the winner wins.
    expect(
      judge([
        [2, 0],
        [0, 2],
      ]),
    ).toEqual({ status: "over", verdict: { winner: 0, by: "tokens" } });
  });

  it("conflicts go to points", () => {
    // A team with both.
    expect(
      judge([
        [2, 2],
        [1, 0],
      ]),
    ).toEqual({ status: "over", verdict: { winner: 1, by: "points" } });
    // Both teams' 2nd interception in one round.
    expect(
      judge([
        [2, 1],
        [2, 0],
      ]),
    ).toEqual({ status: "over", verdict: { winner: 1, by: "points" } });
    // Both teams' 2nd miscommunication in one round.
    expect(
      judge([
        [1, 2],
        [0, 2],
      ]),
    ).toEqual({ status: "over", verdict: { winner: 0, by: "points" } });
  });

  it("round 8 ends the game on points, then keywords", () => {
    expect(
      judge(
        [
          [1, 0],
          [0, 1],
        ],
        7,
      ),
    ).toEqual({ status: "continue" });
    expect(
      judge(
        [
          [1, 0],
          [0, 1],
        ],
        8,
      ),
    ).toEqual({ status: "over", verdict: { winner: 0, by: "points" } });
    expect(
      judge(
        [
          [1, 1],
          [0, 0],
        ],
        8,
      ),
    ).toEqual({ status: "keywords" });
    expect(
      judge([
        [2, 2],
        [2, 2],
      ]),
    ).toEqual({ status: "keywords" });
  });

  it("keywords decide a level game, else the win is shared", () => {
    expect(judgeKeywords(3, 1)).toEqual({ winner: 0, by: "keywords" });
    expect(judgeKeywords(0, 2)).toEqual({ winner: 1, by: "keywords" });
    expect(judgeKeywords(2, 2)).toEqual({ winner: null, by: "shared" });
  });

  it("the reducer walks the keyword tiebreak", () => {
    let game = play(atRound(8), token(0, "interception"), token(0, "miscommunication"), endRound);
    expect(game.phase).toBe("keywords");
    game = play(game, { type: "keywords", team: 0, count: 2 });
    expect(game.phase).toBe("keywords");
    game = play(game, { type: "keywords", team: 1, count: 3 });
    expect(game.phase).toBe("over");
    expect(game.verdict).toEqual({ winner: 1, by: "keywords" });
  });
});

describe("verdicts — Interceptor variant", () => {
  it("the Interceptor wins on two tokens, from interceptions or miscommunications", () => {
    const game = play(
      atRound(2, "interceptor"),
      token(1, "interception"),
      token(0, "miscommunication"),
      endRound,
    );
    expect(game.verdict).toEqual({ winner: 1, by: "tokens" });
  });

  it("the Encryptors win after round 5 otherwise", () => {
    let game = play(newGame("interceptor", ["", ""]), endRound, endRound, endRound, endRound);
    expect(game.round).toBe(5);
    game = play(game, token(1, "interception"), endRound);
    expect(game.verdict).toEqual({ winner: 0, by: "rounds" });
  });

  it("one code card per round, and only the variant's own counters move", () => {
    const game = atRound(2, "interceptor");
    expect(game.transmissions).toHaveLength(1);
    expect(play(game, token(0, "interception"))).toBe(game);
    expect(play(game, token(1, "miscommunication"))).toBe(game);
  });
});

describe("reducer", () => {
  it("no interception in round 1", () => {
    const game = newGame("standard", ["A", "B"]);
    expect(play(game, token(0, "interception"))).toBe(game);
    expect(play(game, token(0, "miscommunication")).teams[0].miscommunications).toBe(1);
  });

  it("tokens never go below zero", () => {
    const game = atRound(2);
    expect(play(game, token(1, "interception", -1))).toBe(game);
  });

  it("undo takes back the last token change, then the round end before it", () => {
    const start = play(atRound(2), token(0, "interception"));
    let game = play(start, token(1, "miscommunication"));
    expect(game.undo.at(-1)?.label).toBe("+1 miscommunication (Black)");
    game = play(game, { type: "undo" });
    expect(game.teams[1].miscommunications).toBe(0);
    expect(game.teams[0].interceptions).toBe(1);
    game = play(game, token(0, "interception"), endRound);
    expect(game.phase).toBe("over");
    game = play(game, { type: "undo" });
    expect(game.phase).toBe("playing");
    expect(game.verdict).toBeNull();
    expect(game.teams[0].interceptions).toBe(2);
    expect(game.log).toHaveLength(1); // round 1's
  });

  it("a drawn code stays for the round and the next round starts fresh", () => {
    const code: Code = [3, 1, 4];
    let game = play(newGame("standard", ["", ""]), { type: "draw", team: 0, code });
    game = play(game, { type: "draw", team: 0, code: [1, 2, 3] });
    expect(game.transmissions[0]?.code).toEqual(code);
    game = play(game, { type: "clue", team: 0, index: 1, text: "Batman" }, endRound);
    expect(game.round).toBe(2);
    expect(game.transmissions[0]).toEqual({ code: null, revealed: false, clues: ["", "", ""] });
    expect(game.log[0]?.transmissions[0]).toEqual({ code, clues: ["", "Batman", ""] });
  });

  it("names default per mode; the stored game round-trips its schema", () => {
    const game = play(
      newGame("standard", ["  ", "Owls"]),
      { type: "draw", team: 1, code: [2, 4, 1] },
      endRound,
    );
    expect(game.teams.map((t) => t.name)).toEqual(["White", "Owls"]);
    expect(GameSchema.parse(JSON.parse(JSON.stringify(game)))).toEqual(game);
    expect(newGame("interceptor", ["", ""]).teams[1].name).toBe("Interceptor");
  });

  it("reset clears the game", () => {
    expect(gameReducer(newGame("standard", ["", ""]), { type: "reset" })).toBeNull();
  });
});

describe("clues by keyword", () => {
  it("files each clue under the digit it transmitted", () => {
    const log = [
      {
        round: 1,
        transmissions: [
          {
            code: [3, 4, 1] as Code,
            clues: ["Iced tea", "Cactus", "Batman"] as [string, string, string],
          },
        ],
      },
      {
        round: 2,
        transmissions: [{ code: null, clues: ["lost", "", ""] as [string, string, string] }],
      },
      {
        round: 3,
        transmissions: [
          { code: [1, 2, 3] as Code, clues: ["Night", " ", "Rum"] as [string, string, string] },
        ],
      },
    ];
    expect(cluesByKeyword(log, 0)).toEqual([
      ["Batman", "Night"],
      [],
      ["Iced tea", "Rum"],
      ["Cactus"],
    ]);
    expect(cluesByKeyword(log, 1)).toEqual([[], [], [], []]);
  });
});
