import { describe, expect, it } from "vitest";
import { CHARACTERS } from "../../characters.ts";
import type { InfoPayload } from "../../info.ts";
import { BotcConfigSchema } from "../../manifest.ts";
import { createOnlineGame } from "../create.ts";
import type { BotcOnline } from "../state.ts";
import { playerView } from "../view.ts";
import { livingNeighbours, playerBrief } from "./brief.ts";
import { driveGame } from "./driver.ts";
import { isLegalLie } from "./lies.ts";
import { clip, givesAwayEvil, repeatsItself, sanitize, seatsToNames } from "./sanitize.ts";
import type { AgentRequest, BotcAiAgent, LieOptions, PlayerBrief } from "./types.ts";

function table(players: number, edition: "trouble-brewing" | "bad-moon-rising", seed: number) {
  return createOnlineGame({
    names: Array.from({ length: players + 1 }, (_, i) => (i === 0 ? "Storyteller" : `P${i}`)),
    config: BotcConfigSchema.parse({ edition }),
    seed,
  });
}

const allAi = (game: BotcOnline) => ({
  bots: game.names.map((_, i) => i),
  tiers: Object.fromEntries(game.names.map((_, i) => [String(i), "botc-regular"])),
});

/** A scripted "model": always a legal answer, built from the request alone. */
const scripted: BotcAiAgent = {
  async decide(request: AgentRequest) {
    const notes = `seat ${request.role === "player" ? request.seat : 0}: ${request.ask.kind}`;
    if (request.role === "storyteller") {
      const ask = request.ask;
      if (ask.kind === "st-heir") return { option: ask.options.length - 1, notes };
      const t = ask.truthPayload;
      const payload =
        t.kind === "number"
          ? { ...t, value: t.value === 0 ? 1 : 0 }
          : t.kind === "yes-no"
            ? { ...t, value: !t.value }
            : t;
      return { payload, notes };
    }
    const ask = request.ask;
    const living = new Set(request.brief.town.filter((t) => t.alive && !t.you).map((t) => t.seat));
    // The living first, then the rest: a Demon that points at the dead kills nobody.
    const prefer = (seats: readonly number[]) => [
      ...seats.filter((s) => living.has(s)),
      ...seats.filter((s) => !living.has(s)),
    ];
    switch (ask.kind) {
      case "night": {
        const p = ask.prompt;
        if (p.kind === "players")
          return { seats: prefer(p.candidates).slice(0, Math.max(1, p.min)), notes };
        if (p.kind === "character") return { seats: [], character: p.candidates[0], notes };
        return { seats: prefer(p.candidates).slice(0, 1), character: p.characters[0], notes };
      }
      // The town gangs up on the first player nominated each day, so someone dies.
      case "vote":
        return { raise: ask.onTheBlock === null, notes };
      case "nominate":
        return ask.onTheBlock
          ? { nominee: null, notes }
          : { nominee: ask.candidates[0] ?? null, accusation: "I don't trust them.", notes };
      case "floor":
        return {
          say: `I'm the ${request.brief.you.character ?? "nobody"}.`,
          // A whisper to the next player along, so whisper replies happen too.
          whisper: ask.canWhisper
            ? {
                to: request.brief.town.find((t) => !t.you && t.seat > request.seat)?.seat ?? 0,
                text: "Just checking in.",
              }
            : null,
          shootAt: null,
          notes,
          claim: request.brief.you.character,
        };
      case "whisper-reply":
        return { reply: "Noted.", notes, claim: null };
    }
  },
};

const garbage: BotcAiAgent = { decide: async () => ({ nonsense: true }) };
const broken: BotcAiAgent = {
  decide: async () => {
    throw new Error("provider down");
  },
};

describe("AI bots on a scripted agent", () => {
  for (const players of [5, 8, 11, 15]) {
    it(`a whole Trouble Brewing game ends with AI in every seat (${players} players)`, async () => {
      const start = table(players, "trouble-brewing", players * 7);
      const result = await driveGame(start, { ...allAi(start), agent: scripted });
      expect(result.game.stage).toBe("over");
      expect(result.decisions).toBeGreaterThan(players);
      expect(result.standIns).toBe(0);
      // They talked, nominated and told lies for the drunk where it came up.
      const kinds = new Set(result.game.log.map((l) => (l.action as { kind: string }).kind));
      expect(kinds.has("chat")).toBe(true);
      expect(kinds.has("nominate")).toBe(true);
    });
  }

  it("whispers are answered off the floor: a reply goes straight back, and only to the whisperer", async () => {
    const start = table(8, "trouble-brewing", 31);
    const replies: { seat: number; to: number | null }[] = [];
    const result = await driveGame(start, {
      ...allAi(start),
      agent: scripted,
      onThought: (thought, decision) => {
        const ask = decision.request.ask;
        if (ask.kind !== "whisper-reply" || thought.answer.kind !== "talk") return;
        for (const m of thought.answer.messages) {
          replies.push({ seat: thought.seat, to: m.to });
          expect(m.to).toBe(ask.from);
        }
      },
    });
    expect(replies.length).toBeGreaterThan(0);
    // Each reply was delivered as a whisper back to whoever whispered.
    const back = result.game.whispers.filter((w) => w.text === "Noted.");
    expect(back.length).toBeGreaterThan(0);
    for (const w of back) {
      expect(
        result.game.whispers.some((x) => x.from === w.to && x.to === w.from && x.at <= w.at),
      ).toBe(true);
    }
  });

  it("an agent that answers nonsense or throws still finishes the game, on the stand-in", async () => {
    for (const agent of [garbage, broken]) {
      const start = table(9, "trouble-brewing", 3);
      const result = await driveGame(start, { ...allAi(start), agent });
      expect(result.game.stage).toBe("over");
      expect(result.decisions).toBeGreaterThan(0);
      expect(result.standIns).toBe(result.decisions);
    }
  });

  it("a player bot is asked from its own view and notebook only", async () => {
    const start = table(8, "trouble-brewing", 21);
    const notebooks = new Map<number, string>();
    let checked = 0;
    await driveGame(start, {
      ...allAi(start),
      agent: scripted,
      onThought: (thought, decision, game) => {
        const r = decision.request;
        if (r.role === "player") {
          if (checked < 150)
            expect(r.brief).toEqual(playerBrief(playerView(game, r.seat), r.brief.mind));
          // Its notebook is the one it wrote itself.
          expect(r.brief.mind.notes).toBe(notebooks.get(r.seat) ?? "");
          checked += 1;
        }
        if (thought.mind) notebooks.set(thought.seat, thought.mind.notes);
      },
    });
    expect(checked).toBeGreaterThan(20);
  });

  it("every lie a bot Storyteller is offered could be true at that table, and so is its fallback", async () => {
    let asked = 0;
    for (let seed = 1; seed <= 24 && asked < 3; seed++) {
      const start = table(8, "trouble-brewing", seed * 13);
      const seats = start.names.map((_, i) => i).filter((s) => s !== 0);
      await driveGame(start, {
        ...allAi(start),
        agent: scripted,
        onThought: (_thought, decision) => {
          const r = decision.request;
          if (r.role !== "storyteller" || r.ask.kind !== "st-info") return;
          asked += 1;
          const { options, truthPayload } = r.ask;
          if (options.kind === "number") {
            expect(options.values.every((v) => v >= 0 && v <= 4)).toBe(true);
            if (r.ask.character === "Empath") expect(Math.max(...options.values)).toBe(2);
          }
          if (options.kind === "players-character") {
            expect(options.seats.every((s) => seats.includes(s))).toBe(true);
            const want = {
              Washerwoman: "townsfolk",
              Librarian: "outsider",
              Investigator: "minion",
            }[r.ask.character];
            for (const name of options.characters) {
              expect(Object.values(CHARACTERS).find((c) => c.name === name)?.type).toBe(want);
            }
          }
          // The truth and the stand-in's shaded answer are both among the options.
          expect(isLegalLie(truthPayload, truthPayload, options)).toBe(true);
          const fallback = decision.fallback;
          expect(fallback.kind).toBe("st-info");
          if (fallback.kind === "st-info") {
            expect(isLegalLie(fallback.payload, truthPayload, options)).toBe(true);
          }
        },
      });
    }
    expect(asked).toBeGreaterThan(0);
  });

  it("a German table: the bots are told so, and the stand-in's own lines are German", async () => {
    const start = createOnlineGame({
      names: ["Storyteller", "Ada", "Basil", "Clara", "Dorian", "Edith", "Felix", "Greta"],
      config: BotcConfigSchema.parse({ language: "de" }),
      seed: 44,
    });
    const languages = new Set<string>();
    // A broken agent: every answer is the stand-in's, so its lines are what reach the square.
    const result = await driveGame(start, {
      ...allAi(start),
      agent: broken,
      onThought: (_t, d) => {
        if (d.request.role === "player") languages.add(d.request.brief.language);
      },
    });
    expect([...languages]).toEqual(["de"]);
    const lines = result.game.chat.map((m) => m.text);
    expect(lines.length).toBeGreaterThan(0);
    expect(
      lines.every((t) => /^Ich bin |^Für alle: |hier\. Noch nichts Nützliches\.$/.test(t)),
    ).toBe(true);
  });

  it("Bad Moon Rising bots stay stand-ins (no AI for that script yet)", async () => {
    const start = table(9, "bad-moon-rising", 4);
    const result = await driveGame(start, { ...allAi(start), agent: scripted });
    expect(result.game.stage).toBe("over");
    expect(result.decisions).toBe(0);
  });
});

describe("answers are held to the request", () => {
  const start = table(7, "trouble-brewing", 2);
  const view = playerView(start, 3);
  const base = {
    role: "player" as const,
    tier: "botc-regular" as const,
    seat: 3,
    brief: playerBrief(view, { notes: "" }),
  };

  it("a night pick outside the prompt is refused", () => {
    const request: AgentRequest = {
      ...base,
      ask: { kind: "night", prompt: { kind: "players", min: 1, max: 1, candidates: [1, 2] } },
    };
    expect(sanitize(request, { seats: [5] })).toBeNull();
    expect(sanitize(request, { seats: [1, 2] })).toBeNull();
    expect(sanitize(request, { seats: [2] })?.answer).toEqual({ kind: "night", seats: [2] });
  });

  it("a character must be on the script, by name or id", () => {
    const request: AgentRequest = {
      ...base,
      ask: { kind: "night", prompt: { kind: "character", candidates: ["Fortune Teller", "Imp"] } },
    };
    expect(sanitize(request, { seats: [], character: "the Fortune Teller" })?.answer).toEqual({
      kind: "night",
      seats: [],
      character: "fortune-teller",
    });
    expect(sanitize(request, { seats: [], character: "Pukka" })).toBeNull();
  });

  it("over-long free text is trimmed, never a reason to refuse; a claim becomes the character it names", () => {
    const request: AgentRequest = {
      ...base,
      ask: { kind: "nominate", candidates: [1, 2], onTheBlock: null },
    };
    const clean = sanitize(request, {
      nominee: 2,
      accusation: "x".repeat(900),
      claim: "I'm going to keep claiming the Chef, and I'll say I got a 1 on the first night.",
      notes: "n".repeat(5000),
    });
    expect(clean?.answer).toMatchObject({ kind: "nominate", nominee: 2 });
    expect(clean?.answer.kind === "nominate" && clean.answer.accusation?.length).toBe(400);
    expect(clean?.mind).toEqual({ claim: "Chef", notes: "n".repeat(2000) });
  });

  it("a nominee must be on the list; a whisper to yourself is dropped", () => {
    const nominate: AgentRequest = {
      ...base,
      ask: { kind: "nominate", candidates: [1, 2], onTheBlock: null },
    };
    expect(sanitize(nominate, { nominee: 6 })).toBeNull();
    expect(sanitize(nominate, { nominee: null })?.answer).toEqual({
      kind: "nominate",
      nominee: null,
    });
    const floor: AgentRequest = {
      ...base,
      ask: { kind: "floor", sinceYouSpoke: [], canWhisper: true, canShoot: false },
    };
    // One line, trimmed; one whisper; a shot it may not take is dropped.
    const said = sanitize(floor, {
      say: "  hello   town ",
      whisper: { to: 1, text: "psst" },
      shootAt: 2,
    });
    expect(said?.answer).toEqual({
      kind: "talk",
      messages: [
        { to: null, text: "hello town" },
        { to: 1, text: "psst" },
      ],
    });
    // A whisper to yourself is dropped; a pass is no line at all.
    expect(
      sanitize(floor, { say: null, whisper: { to: 3, text: "note to self" } })?.answer,
    ).toEqual({ kind: "talk", messages: [] });
    const reply: AgentRequest = {
      ...base,
      ask: { kind: "whisper-reply", from: 2, said: 'Basil: "who are you?"' },
    };
    expect(sanitize(reply, { reply: "The Chef." })?.answer).toEqual({
      kind: "talk",
      messages: [{ to: 2, text: "The Chef." }],
    });
  });

  it("a long line is cut after its last whole sentence, else at a word — never mid-word", () => {
    const two = `${"a".repeat(200)}. ${"b".repeat(200)}.`;
    expect(clip(two, 300)).toBe(`${"a".repeat(200)}.`);
    expect(clip("one two three four", 12)).toBe("one two…");
    expect(clip("short", 300)).toBe("short");
  });

  const stRequest = (
    truthPayload: InfoPayload,
    options: LieOptions,
    character = "Empath",
  ): AgentRequest => ({
    role: "storyteller",
    tier: "botc-regular",
    brief: {
      edition: "Trouble Brewing",
      editionId: "trouble-brewing",
      when: "Night 1",
      grimoire: [],
      balance: "",
      story: [],
      claims: [],
      square: [],
      notes: "",
    },
    ask: { kind: "st-info", player: "P3", character, truth: "1", truthPayload, why: "", options },
  });

  it("the Storyteller's lie keeps the truth's shape and stays among the options", () => {
    const request = stRequest(
      { kind: "number", value: 1, label: "evil neighbours" },
      { kind: "number", values: [0, 1, 2] },
    );
    expect(sanitize(request, { payload: { kind: "yes-no", value: true, label: "x" } })).toBeNull();
    expect(
      sanitize(request, { payload: { kind: "number", value: 2, label: "anything" } })?.answer,
    ).toEqual({
      kind: "st-info",
      payload: { kind: "number", value: 2, label: "evil neighbours" },
    });
    // An Empath never counts more than two neighbours.
    expect(sanitize(request, { payload: { kind: "number", value: 5, label: "x" } })).toBeNull();
  });

  it("a pair lie names players at the table (never the woken one) and a character of the right type", () => {
    const request = stRequest(
      { kind: "players-character", seats: [2, 3], character: "chef" },
      { kind: "players-character", count: 2, seats: [1, 2, 4, 5], characters: ["Chef", "Monk"] },
      "Washerwoman",
    );
    const lie = (seats: number[], character: string) =>
      sanitize(request, { payload: { kind: "players-character", seats, character } });
    expect(lie([1, 4], "monk")?.answer).toEqual({
      kind: "st-info",
      payload: { kind: "players-character", seats: [1, 4], character: "monk" },
    });
    expect(lie([1, 14], "monk")).toBeNull(); // nobody sits at 14
    expect(lie([1, 3], "monk")).toBeNull(); // 3 is the woken player
    expect(lie([1, 1], "monk")).toBeNull(); // the same player twice
    expect(lie([1], "monk")).toBeNull(); // the truth shows two
    expect(lie([1, 4], "imp")).toBeNull(); // a Washerwoman is shown a Townsfolk
  });
});

describe("an evil bot keeps its cover", () => {
  const start = table(7, "trouble-brewing", 2);
  const good = playerBrief(playerView(start, 3), { notes: "" });
  const brief: PlayerBrief = {
    ...good,
    you: {
      ...good.you,
      character: "Scarlet Woman",
      characterType: "minion",
      alignment: "evil",
    },
    evilTeam: { demon: "P5", minions: ["P3"], bluffs: [] },
    square: ['you: "I am the Chef and I got a 1 last night."'],
  };
  const base = { role: "player" as const, tier: "botc-regular" as const, seat: 3, brief };

  it("never says its own character or that it is evil, in public", () => {
    expect(givesAwayEvil("I'm the one who's supposed to be the Scarlet Woman", brief)).toBe(true);
    expect(givesAwayEvil("Fine, I'm evil, happy?", brief)).toBe(true);
    expect(givesAwayEvil("Our Demon is safe", brief)).toBe(true);
    expect(givesAwayEvil("Ich bin böse", brief)).toBe(true);
    expect(givesAwayEvil("I'm not evil, I'm the Chef.", brief)).toBe(false);
    expect(givesAwayEvil("Scarlet Woman is on the script, watch for it", good)).toBe(false);
  });

  it("drops a confession from a line, an accusation and a whisper to the good; a teammate may hear it", () => {
    const floor: AgentRequest = {
      ...base,
      ask: { kind: "floor", sinceYouSpoke: [], canWhisper: true, canShoot: false },
    };
    const to = (name: string) => brief.town.find((t) => t.name === name)?.seat ?? -1;
    const said = sanitize(floor, {
      say: "OK, I'm the Scarlet Woman.",
      whisper: { to: to("P1"), text: "I'm a Minion, keep it quiet" },
      claim: "Scarlet Woman",
    });
    expect(said?.answer).toEqual({ kind: "talk", messages: [] });
    // The cover claim never becomes the real (evil) character.
    expect(said?.mind?.claim).toBeUndefined();
    const toDemon = sanitize(floor, {
      say: null,
      whisper: { to: to("P5"), text: "I'm your Scarlet Woman" },
    });
    expect(toDemon?.answer).toEqual({
      kind: "talk",
      messages: [{ to: to("P5"), text: "I'm your Scarlet Woman" }],
    });
    const nominate: AgentRequest = {
      ...base,
      ask: { kind: "nominate", candidates: [1, 2], onTheBlock: null },
    };
    expect(sanitize(nominate, { nominee: 1, accusation: "As a Minion I know." })?.answer).toEqual({
      kind: "nominate",
      nominee: 1,
    });
    expect(sanitize(floor, { say: null, claim: "Chef" })?.mind?.claim).toBe("Chef");
  });

  it("does not say the same line twice", () => {
    expect(repeatsItself("I am the Chef and I got a 1 last night!", brief)).toBe(true);
    expect(repeatsItself("Basil voted for Ada, why?", brief)).toBe(false);
  });

  it("names players instead of seat numbers", () => {
    expect(seatsToNames("seats 1 and 2 are odd; seat 4 too", brief)).toBe(
      "P1 and P2 are odd; P4 too",
    );
  });

  it("an evil bot gets bluff ideas; a good one none", () => {
    expect(good.bluffIdeas).toEqual([]);
    const evilSeat = start.names.findIndex((_, s) => {
      const v = playerView(start, s);
      return s > 0 && v.me.shown?.alignment === "evil";
    });
    if (evilSeat > 0) {
      const b = playerBrief(playerView(start, evilSeat), { notes: "" });
      expect(b.bluffIdeas.length).toBeGreaterThan(0);
    }
  });
});

describe("neighbours", () => {
  const town = [1, 2, 3, 4, 5].map((seat) => ({ seat, alive: seat !== 2 && seat !== 5 }));
  it("are the nearest living players each way round the circle", () => {
    expect(livingNeighbours(town, 1).map((t) => t.seat)).toEqual([4, 3]);
    expect(livingNeighbours(town, 3).map((t) => t.seat)).toEqual([1, 4]);
  });
  it("one living other player is one neighbour", () => {
    const two = [
      { seat: 1, alive: true },
      { seat: 2, alive: false },
      { seat: 3, alive: true },
    ];
    expect(livingNeighbours(two, 1).map((t) => t.seat)).toEqual([3]);
  });
});
