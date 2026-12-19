import { describe, expect, it } from "vitest";
import { CHARACTERS } from "../../characters.ts";
import { isEvilPlayer } from "../../companion.ts";
import type { InfoPayload } from "../../info.ts";
import { BotcConfigSchema } from "../../manifest.ts";
import { createOnlineGame } from "../create.ts";
import type { BotcOnline } from "../state.ts";
import { playerView } from "../view.ts";
import { onTheBlock, todaysBest } from "./asks.ts";
import { defaultCover, exposureOf, livingNeighbours, playerBrief, teamSeats } from "./brief.ts";
import { driveGame } from "./driver.ts";
import { WHISPERS_PER_DAY_GUARD } from "./floor.ts";
import { isLegalLie } from "./lies.ts";
import { clip, repeatsItself, sanitize, seatsToNames } from "./sanitize.ts";
import {
  type AgentRequest,
  type BotcAiAgent,
  type LieOptions,
  type PlayerBrief,
  parseTuning,
} from "./types.ts";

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

  it("an all-bot town gives a bot 2 floor lines a day; the talk:watched arm a watched town's 6, on a longer day", async () => {
    const start = table(7, "trouble-brewing", 49);
    const perDay = (game: BotcOnline) => {
      const dawns = game.timeline.filter((t) => / dawns\.$/.test(t.text)).map((t) => t.at);
      const count = new Map<string, number>();
      for (const m of game.chat) {
        const day = dawns.filter((at) => at <= m.at).length;
        const k = `${day}:${m.from}`;
        count.set(k, (count.get(k) ?? 0) + 1);
      }
      return Math.max(...count.values());
    };
    // Never the same line twice (a repeat is dropped as a pass).
    let n = 0;
    const chatty: BotcAiAgent = {
      async decide(request, call) {
        const answer = await scripted.decide(request, call);
        if (request.role !== "player" || request.ask.kind !== "floor") return answer;
        n += 1;
        const words = ["amber", "brook", "cinder", "dune", "ember", "fjord", "glade", "heron"];
        const say = `${words[n % 8]} ${words[(n >> 3) % 8]} ${words[(n >> 6) % 8]} ${n * 7919}`;
        return { ...(answer as object), say };
      },
    };
    const auto = await driveGame(start, { ...allAi(start), agent: chatty });
    const watched = await driveGame(start, {
      ...allAi(start),
      agent: chatty,
      tuning: parseTuning("talk:watched"),
    });
    // The floor's cap, plus a nominator's accusation.
    expect(perDay(auto.game)).toBeLessThanOrEqual(3);
    expect(perDay(watched.game)).toBeGreaterThan(3);
    expect(perDay(watched.game)).toBeLessThanOrEqual(7);
    expect(watched.game.chat.length).toBeGreaterThan(2 * auto.game.chat.length);
  });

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

  it("every lie the model Storyteller (lies:model arm) is offered could be true at that table, and so is its fallback", async () => {
    let asked = 0;
    for (let seed = 1; seed <= 24 && asked < 3; seed++) {
      const start = table(8, "trouble-brewing", seed * 13);
      const seats = start.names.map((_, i) => i).filter((s) => s !== 0);
      await driveGame(start, {
        ...allAi(start),
        agent: scripted,
        tuning: { evil: "aware", lies: "model", talk: "auto" },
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

  it("passes an evil bot's words through as it wrote them: what it says is its own call", () => {
    const floor: AgentRequest = {
      ...base,
      ask: { kind: "floor", sinceYouSpoke: [], canWhisper: true, canShoot: false },
    };
    const to = (name: string) => brief.town.find((t) => t.name === name)?.seat ?? -1;
    const said = sanitize(floor, {
      say: "Felix says I'm the Scarlet Woman, but I'm not.",
      whisper: { to: to("P1"), text: "I'm a Minion, keep it quiet" },
      claim: "Scarlet Woman",
    });
    expect(said?.answer).toEqual({
      kind: "talk",
      messages: [
        { to: null, text: "Felix says I'm the Scarlet Woman, but I'm not." },
        { to: to("P1"), text: "I'm a Minion, keep it quiet" },
      ],
    });
    expect(said?.mind?.claim).toBe("Scarlet Woman");
    const reply: AgentRequest = {
      ...base,
      ask: { kind: "whisper-reply", from: to("P5"), said: 'P5: "who are you?"' },
    };
    expect(sanitize(reply, { reply: "I'm your Scarlet Woman" })?.answer).toEqual({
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
      accusation: "As a Minion I know.",
    });
    expect(sanitize(floor, { say: null, claim: "Chef" })?.mind?.claim).toBe("Chef");
    expect(sanitize(floor, { say: null, claim: "a plain villager" })?.mind?.claim).toBeUndefined();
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

/** Which day each moment falls in (by the timeline's dawns). */
function dayAt(game: BotcOnline, at: number): number {
  return game.timeline.filter((t) => t.kind === "phase" && / dawns\.$/.test(t.text) && t.at <= at)
    .length;
}

describe("whispers are the bots' call, not the engine's", () => {
  it("two bots may whisper back and forth; only the runaway guard caps a bot's day", async () => {
    let longest = 0;
    for (const seed of [31, 44, 57]) {
      const start = table(8, "trouble-brewing", seed);
      const { game } = await driveGame(start, { ...allAi(start), agent: scripted });
      const pairs = new Map<string, number>();
      const sent = new Map<string, number>();
      for (const w of game.whispers) {
        const day = dayAt(game, w.at);
        const by = `${day}:${w.from}`;
        sent.set(by, (sent.get(by) ?? 0) + 1);
        if (w.to === 0) continue;
        const key = `${day}:${Math.min(w.from, w.to)}-${Math.max(w.from, w.to)}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
      for (const n of pairs.values()) longest = Math.max(longest, n);
      for (const [by, n] of sent) expect(n, by).toBeLessThanOrEqual(WHISPERS_PER_DAY_GUARD);
    }
    // The scripted bot always answers, so exchanges run on past a whisper and its answer.
    expect(longest).toBeGreaterThan(2);
  });

  it("evil may whisper its own team", async () => {
    // An agent that tries: evil whispers its own team whenever it may.
    const toTeam: BotcAiAgent = {
      async decide(request, call) {
        const answer = await scripted.decide(request, call);
        if (request.role !== "player" || request.ask.kind !== "floor" || !request.ask.canWhisper)
          return answer;
        const mate = teamSeats(request.brief)[0];
        return mate === undefined
          ? answer
          : {
              ...(answer as object),
              // A line it may say (the floor delivers a whisper only with a line).
              say: `Let's hear every claim before we nominate, day ${request.brief.when}.`,
              whisper: { to: mate, text: "Stick to the plan." },
            };
      },
    };
    let toMates = 0;
    for (const seed of [31, 44, 57, 70]) {
      const start = table(8, "trouble-brewing", seed);
      const { game } = await driveGame(start, { ...allAi(start), agent: toTeam });
      toMates += game.whispers.filter((w) => w.text === "Stick to the plan.").length;
    }
    expect(toMates).toBeGreaterThan(0);
  });
});

describe("evil's brief: a fixed cover and where the team is exposed", () => {
  const town = ["A", "B", "C", "D", "E", "F"].map((name, i) => ({
    seat: i + 1,
    name,
    alive: name !== "F",
    ghostVote: true,
    ...(name === "B" ? { you: true as const } : {}),
  }));

  it("a Demon beside its Minion hears that a Chef counts the pair, and who an Empath would count", () => {
    const lines = exposureOf(
      town,
      2,
      { demon: "B", minions: ["C"], bluffs: ["Monk", "Slayer", "Chef"] },
      "trouble-brewing",
      true,
    );
    expect(lines.some((l) => l.startsWith("you and C sit side by side"))).toBe(true);
    // Living neighbours, teammates left out: A for you, D for C.
    expect(lines).toContain("Your living neighbour A: if A is the Empath, they count you.");
    expect(lines).toContain("C's living neighbour D: if D is the Empath, they count C.");
    expect(lines.some((l) => l.includes("Investigator can name your Minion (C)"))).toBe(true);
    expect(lines.some((l) => l.includes("Everyone sees who whispers to whom"))).toBe(true);
  });

  it("a team apart hears that a sober Chef sees 0; a good player gets no exposure", () => {
    const lines = exposureOf(
      town,
      2,
      { demon: "B", minions: ["E"], bluffs: [] },
      "trouble-brewing",
      true,
    );
    expect(lines.some((l) => l.startsWith("None of your team sit side by side"))).toBe(true);
    expect(exposureOf(town, 2, null, "trouble-brewing", false)).toEqual([]);
  });

  it("the default cover is the easiest idea to hold; the notebook's claim wins", async () => {
    expect(defaultCover(["Slayer", "Chef", "Monk"])).toBe("Monk");
    expect(defaultCover(["Virgin", "Empath"])).toBe("Empath");
    expect(defaultCover([])).toBeNull();
    const start = table(8, "trouble-brewing", 9);
    const { game } = await driveGame(start, {
      ...allAi(start),
      agent: scripted,
      until: (g) => g.day.since !== undefined,
    });
    const players = game.companion?.players ?? [];
    for (const p of players) {
      if (p.roomSeat === undefined) continue;
      const brief = playerBrief(playerView(game, p.roomSeat), { notes: "" });
      if (isEvilPlayer(p)) {
        expect(brief.cover).not.toBeNull();
        expect(brief.bluffIdeas).toContain(brief.cover);
        expect(brief.exposure.length).toBeGreaterThan(0);
        const held = playerBrief(playerView(game, p.roomSeat), { notes: "", claim: "Mayor" });
        expect(held.cover).toBe("Mayor");
      } else {
        expect(brief.cover).toBeNull();
        expect(brief.exposure).toEqual([]);
      }
    }
  });

  it("a claim is kept when it names a character on the script, whichever the bot picks", () => {
    const start = table(7, "trouble-brewing", 2);
    const brief = playerBrief(playerView(start, 3), { notes: "", claim: "Chef" });
    const vote: AgentRequest = {
      role: "player",
      tier: "botc-regular",
      seat: 3,
      brief,
      ask: {
        kind: "vote",
        nominee: 1,
        nominator: 2,
        exile: false,
        ghost: false,
        alive: 7,
        needed: 4,
        toBeat: 4,
        onTheBlock: null,
      },
    };
    const claim = (said: string) =>
      sanitize(vote, { raise: false, notes: null, claim: said })?.mind?.claim;
    expect(claim("I'm claiming Monk")).toBe("Monk");
    expect(claim("Saint")).toBe("Saint");
    // No character: the old claim stays.
    expect(claim("just a plain villager")).toBe("Chef");
    // Which character is the bot's call, a Minion or Demon included.
    expect(claim("Imp")).toBe("Imp");
  });
});

describe("the day's public facts are typed, not read from the timeline", () => {
  it("dawn stamps the day, and a counted vote puts its nominee on the block", async () => {
    const start = table(7, "trouble-brewing", 12);
    const { game } = await driveGame(start, {
      ...allAi(start),
      agent: scripted,
      until: (g) => (g.day.block ?? null) !== null,
    });
    const block = game.day.block;
    if (!block) throw new Error("nobody went on the block");
    expect(game.day.since).toBeDefined();
    expect(block.votes).toBeGreaterThanOrEqual(block.required);
    const view = playerView(game, 1);
    expect(todaysBest(view)).toBe(block.votes);
    const said = onTheBlock(view);
    expect(said).toContain(
      block.tied ? "nobody is about to die" : `${game.names[block.nominee]} is about to die`,
    );
    // The verdict line in the story agrees.
    const verdict = [...game.timeline].reverse().find((t) => t.kind === "vote");
    expect(verdict?.text).toContain(`${block.votes} vote`);
  });

  it("nobody on the block reads as none", () => {
    const start = table(7, "trouble-brewing", 12);
    const view = playerView(start, 1);
    expect(todaysBest(view)).toBe(0);
    expect(onTheBlock(view)).toBeNull();
  });
});
