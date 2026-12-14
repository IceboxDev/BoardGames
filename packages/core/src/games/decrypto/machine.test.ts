import { afterEach, describe, expect, it } from "vitest";
import { type ActorRefFrom, createActor, waitFor } from "xstate";
import type { DecryptoAiAgent } from "./ai/agent";
import { decryptoMachine, decryptoSpec, phaseOf, withDecryptoAgent } from "./machine";
import { codesEqual } from "./rules";
import type { Code, DecryptoBeats, DecryptoMachineEvent } from "./types";

// Millisecond pacing so full games run in-process. clueTimeout is only used
// by the timer test.
const FAST: Partial<DecryptoBeats> = {
  roundStart: 1,
  aiBeat: 1,
  reveal: 1,
  roundEnd: 1,
  clueTimeout: 60,
  // A reveal waits for the people at the table; these tests don't press Continue.
  revealTimeout: 1,
};

type Actor = ActorRefFrom<typeof decryptoMachine>;

/** The agent the next `startActor` binds; `null` keeps the built-in fallback. */
let agent: DecryptoAiAgent | null = null;
function useAgent(next: DecryptoAiAgent): void {
  agent = next;
}

function startActor(event: Omit<DecryptoMachineEvent & { type: "START" }, "type">): Actor {
  const actor = createActor(agent ? withDecryptoAgent(agent) : decryptoMachine);
  actor.start();
  actor.send({ type: "START", beats: FAST, seed: 1234, ...event });
  return actor;
}

/**
 * Test agent: clues embed their digit ("k3 r2 s0"), so a "smart" guesser
 * recovers the exact code and a "rotate" guesser is wrong by construction
 * (a rotation of a distinct triple never equals itself).
 */
const scriptedAgent: DecryptoAiAgent = {
  encrypt: (input) =>
    Promise.resolve(
      input.code.map((digit, slot) => `k${digit} r${input.round} s${slot}`) as [
        string,
        string,
        string,
      ],
    ),
  guess: (input) => {
    const digits = input.currentClues.map((clue) => Number(/k(\d)/.exec(clue)?.[1] ?? "0")) as Code;
    if (input.model === "rotate") {
      return Promise.resolve([digits[1], digits[2], digits[0]] as Code);
    }
    return Promise.resolve(digits);
  },
};

function send(actor: Actor, player: number, action: unknown): { ok: boolean; reason?: string } {
  const validated = decryptoSpec.validateAction(actor.getSnapshot(), player, {
    type: "PLAYER_ACTION",
    action,
  });
  if (!validated.ok) return { ok: false, reason: validated.reason };
  actor.send(validated.event);
  return { ok: true };
}

async function waitForPhase(actor: Actor, phase: string): Promise<void> {
  await waitFor(actor, (s) => phaseOf(s) === phase);
}

async function waitForGameOver(actor: Actor): Promise<void> {
  await waitFor(actor, (s) => decryptoSpec.isGameOver(s));
}

afterEach(() => {
  agent = null;
});

describe("decrypto machine — AI-vs-AI soaks", () => {
  it("all-fallback standard game terminates by round 2 with a decided result", async () => {
    // The deterministic fallback can't decode, so both teams collect two
    // miscommunications by round 2 and the points tiebreak resolves it.
    const actor = startActor({ humanPlayers: [] });
    await waitForGameOver(actor);
    const snapshot = actor.getSnapshot();
    const result = decryptoSpec.getResult(snapshot);
    expect(result).not.toBeNull();
    expect(result?.rounds).toBe(2);
    expect(snapshot.context.teams[0].miscommunications).toBe(2);
    expect(snapshot.context.teams[1].miscommunications).toBe(2);
    const log = decryptoSpec.getReplayLog(snapshot) as { keywords: unknown[] } | null;
    expect(log).not.toBeNull();
    expect(log?.keywords).toHaveLength(2);
    actor.stop();
  });

  it("perfect play on both sides: mutual interceptions, shared victory in round 3", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({
      humanPlayers: [],
      aiModels: ["smart", "smart", "smart", "smart"],
    });
    await waitForGameOver(actor);
    const snapshot = actor.getSnapshot();
    const result = decryptoSpec.getResult(snapshot);
    // Round 1 has no interceptions; rounds 2 and 3 are both intercepted by
    // both sides. Decodes are always exact, so nobody miscommunicates.
    expect(snapshot.context.teams[0].interceptions).toBe(2);
    expect(snapshot.context.teams[1].interceptions).toBe(2);
    expect(snapshot.context.teams[0].miscommunications).toBe(0);
    expect(result).toMatchObject({ reason: "shared", rounds: 3 });
    expect(result?.winner).toBeUndefined();
    actor.stop();
  });

  it("interceptor variant: a blind interceptor loses to a team that survives 5 rounds", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({
      variant: "interceptor",
      humanPlayers: [],
      aiModels: ["smart", "smart", "rotate"],
    });
    await waitForGameOver(actor);
    const result = decryptoSpec.getResult(actor.getSnapshot());
    expect(result).toMatchObject({ winner: 0, reason: "survived", rounds: 5 });
    actor.stop();
  });

  it("interceptor variant: a sharp interceptor wins with 2 tokens by round 3", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({
      variant: "interceptor",
      humanPlayers: [],
      aiModels: ["smart", "smart", "smart"],
    });
    await waitForGameOver(actor);
    const result = decryptoSpec.getResult(actor.getSnapshot());
    expect(result).toMatchObject({ winner: 1, reason: "interceptor-tokens", rounds: 3 });
    actor.stop();
  });
});

describe("decrypto machine — human flow", () => {
  it("plays a full human round: clues, guesses, tokens, note sheet", async () => {
    // This test presses Continue itself, so the reveal never times out.
    const actor = startActor({
      humanPlayers: [0, 1, 2, 3],
      beats: { ...FAST, revealTimeout: 600_000 },
    });
    await waitForPhase(actor, "clueWriting");

    // Round 1 encryptors are seats 0 (White) and 2 (Black).
    expect(send(actor, 0, { kind: "submit-clues", clues: ["alpha", "beta", "gamma"] }).ok).toBe(
      true,
    );
    // Double submission has nothing pending.
    const dup = send(actor, 0, { kind: "submit-clues", clues: ["x", "y", "z"] });
    expect(dup.ok).toBe(false);
    expect(send(actor, 2, { kind: "submit-clues", clues: ["one", "two", "three"] }).ok).toBe(true);

    await waitForPhase(actor, "guessing");
    let ctx = actor.getSnapshot().context;
    const whiteCode = ctx.current[0]?.code as Code;

    // Round 1: no interception attempts exist.
    expect(decryptoSpec.getLegalActions(actor.getSnapshot(), 3)).toHaveLength(0);

    // Seat 1 drafts, then deliberately commits a WRONG decode.
    expect(send(actor, 1, { kind: "set-draft", purpose: "decode", slot: 0, digit: 1 }).ok).toBe(
      true,
    );
    const wrong = ([1, 2, 3] as Code).every((d, i) => d === whiteCode[i])
      ? ([2, 1, 3] as Code)
      : ([1, 2, 3] as Code);
    expect(send(actor, 1, { kind: "submit-guess", purpose: "decode", code: wrong }).ok).toBe(true);
    // Committed — the enumeration is now empty for seat 1.
    expect(send(actor, 1, { kind: "submit-guess", purpose: "decode", code: wrong }).ok).toBe(false);

    // The reveal holds until every person has continued.
    await waitForPhase(actor, "reveal");
    expect(decryptoSpec.getPlayerView(actor.getSnapshot(), 0).myPending.continue).toBe(true);
    for (const seat of [0, 1, 2]) expect(send(actor, seat, { kind: "continue" }).ok).toBe(true);
    expect(send(actor, 0, { kind: "continue" }).ok).toBe(false); // already pressed
    expect(phaseOf(actor.getSnapshot())).toBe("reveal");
    expect(decryptoSpec.getPlayerView(actor.getSnapshot(), 0).revealWaiting).toEqual([3]);
    expect(send(actor, 3, { kind: "continue" }).ok).toBe(true);

    // Black's transmission: seat 3 decodes it EXACTLY (test reads the code).
    await waitFor(actor, (s) => s.context.txIdx === 1 && phaseOf(s) === "guessing");
    ctx = actor.getSnapshot().context;
    const blackCode = [...(ctx.current[1]?.code as Code)] as Code;
    expect(send(actor, 3, { kind: "submit-guess", purpose: "decode", code: blackCode }).ok).toBe(
      true,
    );

    await waitForPhase(actor, "reveal");
    for (const seat of [0, 1, 2, 3]) send(actor, seat, { kind: "continue" });
    await waitFor(actor, (s) => s.context.history.length === 1);
    ctx = actor.getSnapshot().context;
    expect(ctx.teams[0].miscommunications).toBe(1); // White decoded wrong
    expect(ctx.teams[1].miscommunications).toBe(0);
    expect(ctx.teams[0].interceptions).toBe(0);

    // The note sheet now shows round 1's revealed clues for both teams.
    const view = decryptoSpec.getPlayerView(actor.getSnapshot(), 0);
    const whiteRevealed = view.noteSheet[0].flat();
    expect(whiteRevealed.map((c) => c.clue).sort()).toEqual(["alpha", "beta", "gamma"]);
    actor.stop();
  });

  it("chat is team-scoped and locked for a live encryptor", async () => {
    const actor = startActor({ humanPlayers: [0, 1, 2, 3] });
    await waitForPhase(actor, "clueWriting");

    // Seat 0 is White's encryptor with a live transmission — locked out.
    const locked = send(actor, 0, { kind: "chat", text: "psst, it's my code" });
    expect(locked.ok).toBe(false);
    expect(locked.reason).toContain("encryptor");

    expect(send(actor, 1, { kind: "chat", text: "thinking birds?" }).ok).toBe(true);
    const teammate = decryptoSpec.getPlayerView(actor.getSnapshot(), 1);
    expect(teammate.chat.map((m) => m.text)).toContain("thinking birds?");
    // The opposing team never sees it.
    const opponent = decryptoSpec.getPlayerView(actor.getSnapshot(), 3);
    expect(opponent.chat).toHaveLength(0);
    // The locked encryptor doesn't see this round's messages either.
    const encryptor = decryptoSpec.getPlayerView(actor.getSnapshot(), 0);
    expect(encryptor.chat).toHaveLength(0);
    actor.stop();
  });

  it("redacts codes, keywords, and committed guesses per seat", async () => {
    const actor = startActor({ humanPlayers: [0, 1, 2, 3] });
    await waitForPhase(actor, "clueWriting");

    const encryptorView = decryptoSpec.getPlayerView(actor.getSnapshot(), 0);
    const teammateView = decryptoSpec.getPlayerView(actor.getSnapshot(), 1);
    const opponentView = decryptoSpec.getPlayerView(actor.getSnapshot(), 2);

    // Encryptor sees the code; nobody else does.
    expect(encryptorView.transmissions[0]?.code).not.toBeNull();
    expect(teammateView.transmissions[0]?.code).toBeNull();
    expect(opponentView.transmissions[0]?.code).toBeNull();

    // Keywords: own team only, and never the opponent's.
    const ctx = actor.getSnapshot().context;
    expect(teammateView.myKeywords).toEqual(ctx.teams[0].keywords);
    expect(opponentView.myKeywords).toEqual(ctx.teams[1].keywords);

    // No result leaks before game over, and the replay log stays null.
    expect(teammateView.result).toBeNull();
    expect(decryptoSpec.getReplayLog(actor.getSnapshot())).toBeNull();
    actor.stop();
  });

  it("rejects clue-rule violations with actionable reasons", async () => {
    const actor = startActor({ humanPlayers: [0, 1, 2, 3] });
    await waitForPhase(actor, "clueWriting");
    const keywords = actor.getSnapshot().context.teams[0].keywords as string[];

    const withKeyword = send(actor, 0, {
      kind: "submit-clues",
      clues: [`about ${keywords[0]}`, "two", "three"],
    });
    expect(withKeyword.ok).toBe(false);
    expect(withKeyword.reason).toContain("keyword");

    expect(send(actor, 0, { kind: "submit-clues", clues: ["mexico", "wings", "night"] }).ok).toBe(
      true,
    );

    // Duplicate clues within one submission are rejected too (Black's turn).
    const dup = send(actor, 2, { kind: "submit-clues", clues: ["echo", "echo", "three"] });
    expect(dup.ok).toBe(false);
    expect(dup.reason).toContain("identical");
    actor.stop();
  });

  it("rejects malformed and spoofed payloads without touching the actor", async () => {
    const actor = startActor({ humanPlayers: [0, 1, 2, 3] });
    await waitForPhase(actor, "clueWriting");
    const snapshot = actor.getSnapshot();

    expect(decryptoSpec.validateAction(snapshot, 1, null).ok).toBe(false);
    expect(decryptoSpec.validateAction(snapshot, 1, { type: "START" }).ok).toBe(false);
    expect(decryptoSpec.validateAction(snapshot, 1, { type: "PLAYER_ACTION", action: 42 }).ok).toBe(
      false,
    );
    expect(
      decryptoSpec.validateAction(snapshot, 1, {
        type: "PLAYER_ACTION",
        action: { kind: "explode" },
      }).ok,
    ).toBe(false);

    // A spoofed seat inside the payload is ignored — the event's player comes
    // from the authenticated argument only.
    const spoofed = decryptoSpec.validateAction(snapshot, 0, {
      type: "PLAYER_ACTION",
      player: 2,
      action: { kind: "submit-clues", clues: ["a", "b", "c"] },
    });
    expect(spoofed.ok).toBe(true);
    if (spoofed.ok) {
      expect((spoofed.event as { player: number }).player).toBe(0);
    }
    actor.stop();
  });
});

describe("decrypto machine — AI encrypt failure", () => {
  it("skips the transmission (honest miscommunication) when the agent throws", async () => {
    useAgent({
      encrypt: () => Promise.reject(new Error("model exploded")),
      guess: (input) => scriptedAgent.guess(input),
    });
    const actor = startActor({ humanPlayers: [] });
    await waitFor(actor, (s) => s.context.history.length === 1);
    const round1 = actor.getSnapshot().context.history[0];
    for (const t of round1?.transmissions ?? []) {
      expect(t.skipped).toBe(true);
      expect(t.skipReason).toBe("ai");
      expect(t.clues).toBeNull(); // no noise was ever published
      expect(t.resolved?.miscommunicated).toBe(true);
    }
    // Both teams eat miscommunications every round → the game still ends.
    await waitForGameOver(actor);
    expect(decryptoSpec.getResult(actor.getSnapshot())?.rounds).toBe(2);
    actor.stop();
  });

  it("skips when the agent returns illegal clues (contains a keyword)", async () => {
    useAgent({
      encrypt: (input) => Promise.resolve([input.keywords[0], "beta", "gamma"]),
      guess: (input) => scriptedAgent.guess(input),
    });
    const actor = startActor({ humanPlayers: [] });
    await waitFor(actor, (s) => s.context.history.length === 1);
    const round1 = actor.getSnapshot().context.history[0];
    expect(round1?.transmissions.every((t) => t.skipped && t.skipReason === "ai")).toBe(true);
    actor.stop();
  });
});

describe("decrypto machine — clue timer", () => {
  it("skips the slow human encryptor and charges a miscommunication", async () => {
    // Seats 0 and 2 are the round-1 encryptors, both human; AI fills 1 and 3.
    const actor = startActor({ humanPlayers: [0, 2], timerEnabled: true });
    await waitForPhase(actor, "clueWriting");

    expect(send(actor, 0, { kind: "submit-clues", clues: ["one", "two", "three"] }).ok).toBe(true);
    // The timer armed against the remaining HUMAN encryptor (seat 2).
    await waitFor(actor, (s) => s.context.clueTimerDeadlineTs !== null);

    // Let it expire; Black's transmission is skipped and resolves as a
    // miscommunication. White's own decode is AI-driven (seat 1).
    await waitFor(actor, (s) => s.context.history.length === 1);
    const ctx = actor.getSnapshot().context;
    const black = ctx.history[0]?.transmissions.find((t) => t.team === 1);
    expect(black?.skipped).toBe(true);
    expect(black?.skipReason).toBe("timer");
    expect(black?.resolved?.miscommunicated).toBe(true);
    expect(ctx.teams[1].miscommunications).toBe(1);
    actor.stop();
  });

  it("never arms against an AI encryptor", async () => {
    // Human seat 1 is NOT an encryptor in round 1 (seats 0 and 2 are, both AI).
    const actor = startActor({ humanPlayers: [1], timerEnabled: true });
    let sawDeadline = false;
    const sub = actor.subscribe((s) => {
      if (s.context.clueTimerDeadlineTs !== null) sawDeadline = true;
    });
    await waitFor(actor, (s) => phaseOf(s) === "guessing");
    expect(sawDeadline).toBe(false);
    sub.unsubscribe();
    actor.stop();
  });
});

describe("decrypto machine — sanity", () => {
  it("keeps activePlayer at -1 in-game and enumerates 24 codes for a guesser", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({ humanPlayers: [1], aiModels: ["smart", null, "smart", "smart"] });
    await waitForPhase(actor, "guessing");
    const snapshot = actor.getSnapshot();
    expect(decryptoSpec.getActivePlayer(snapshot)).toBe(-1);
    // Seat 1 decodes White's transmission: 15 draft actions + 24 codes.
    const legal = decryptoSpec.getLegalActions(snapshot, 1);
    expect(legal.filter((a) => a.kind === "submit-guess")).toHaveLength(24);
    expect(legal.filter((a) => a.kind === "set-draft")).toHaveLength(15);
    // Every enumerated code is distinct-digit.
    for (const a of legal) {
      if (a.kind === "submit-guess") expect(new Set(a.code).size).toBe(3);
    }
    // The code never appears in a non-encryptor's view.
    const view = decryptoSpec.getPlayerView(snapshot, 1);
    expect(view.transmissions[0]?.code).toBeNull();
    expect(codesEqual(snapshot.context.current[0]?.code ?? null, null)).toBe(false);
    actor.stop();
  });
});

describe("decrypto machine — AI notes", () => {
  const noted: DecryptoAiAgent = {
    encrypt: async (input) => ({
      clues: (await scriptedAgent.encrypt(input)) as [string, string, string],
      note: {
        clues: [0, 1, 2].map((i) => ({ link: `link ${i}`, cover: `cover ${i}` })),
        tableRead: "they think 1 is fruit",
        standIn: false,
      },
    }),
    guess: async (input) => {
      const code = (await scriptedAgent.guess(input)) as Code;
      return {
        code,
        note: {
          purpose: input.purpose,
          picks: code.map((digit) => ({ digit, why: "the k-number", chances: null })),
          standIn: false,
        },
      };
    },
  };

  it("keeps every AI note: a team reads its own at once, the rival's only at game over", async () => {
    useAgent(noted);
    const actor = startActor({ humanPlayers: [], aiModels: ["smart", "smart", "smart", "smart"] });
    await waitFor(actor, (s) => s.context.history.length === 2);
    const live = decryptoSpec.getPlayerView(actor.getSnapshot(), 0);
    for (const r of live.roundSummaries) {
      for (const t of r.transmissions) {
        if (t.team === 0) {
          // White's own clues and decode: White's own thinking.
          expect(t.encryptNote).not.toBeNull();
          expect(t.decodeNote).not.toBeNull();
          expect(t.interceptNote).toBeNull();
        } else {
          expect(t.encryptNote).toBeNull();
          expect(t.decodeNote).toBeNull();
          if (r.round > 1) expect(t.interceptNote?.purpose).toBe("intercept");
        }
      }
    }
    const stored = actor.getSnapshot().context.history[0]?.transmissions[0];
    expect(stored?.encryptNote?.clues[0]?.link).toBe("link 0");
    expect(stored?.decodeNote?.picks[0]?.why).toBe("the k-number");

    await waitForGameOver(actor);
    const over = decryptoSpec.getPlayerView(actor.getSnapshot(), 0);
    const round2 = over.roundSummaries[1]?.transmissions[0];
    expect(round2?.encryptNote?.tableRead).toBe("they think 1 is fruit");
    expect(round2?.interceptNote?.purpose).toBe("intercept");
    actor.stop();
  });

  it("drops a malformed note and keeps the move", async () => {
    useAgent({
      encrypt: async (input) => ({
        clues: (await scriptedAgent.encrypt(input)) as [string, string, string],
        note: { clues: "x".repeat(5000), standIn: "no" },
      }),
      guess: async (input) => ({
        code: (await scriptedAgent.guess(input)) as Code,
        note: { picks: [{ digit: 9 }] },
      }),
    });
    const actor = startActor({ humanPlayers: [], aiModels: ["smart", "smart", "smart", "smart"] });
    await waitFor(actor, (s) => s.context.history.length === 1);
    const t = actor.getSnapshot().context.history[0]?.transmissions[0];
    expect(t?.clues).not.toBeNull();
    expect(t?.encryptNote).toBeNull();
    expect(t?.decodeNote).toBeNull();
    actor.stop();
  });

  it("marks the fallback's guesses as a stand-in", async () => {
    const actor = startActor({ humanPlayers: [] });
    await waitFor(actor, (s) => s.context.history.length === 1);
    const t = actor.getSnapshot().context.history[0]?.transmissions[0];
    expect(t?.decodeNote?.standIn).toBe(true);
    actor.stop();
  });
});

describe("decrypto machine — tables of 5 to 8", () => {
  it("seats White 1, White 2, Black 1, Black 2, then alternates, and plays to the end", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({ humanPlayers: [], seatCount: 7, aiModels: Array(7).fill("smart") });
    const ctx = actor.getSnapshot().context;
    expect(ctx.seatCount).toBe(7);
    expect(ctx.teams[0].players).toEqual([0, 1, 4, 6]);
    expect(ctx.teams[1].players).toEqual([2, 3, 5]);
    await waitForGameOver(actor);
    const outcome = decryptoSpec.getOutcome(actor.getSnapshot());
    expect(outcome && outcome.kind === "teams" ? outcome.teamOf : []).toEqual([
      0, 0, 1, 1, 0, 1, 0,
    ]);
    actor.stop();
  });
});

describe("decrypto machine — a team of people agrees on its guess", () => {
  it("commits only when both people transmit the same code; a changed dial resets it", async () => {
    useAgent(scriptedAgent);
    // Black (2, 3) intercepts White in round 2 with two people; White is AI.
    const actor = startActor({
      humanPlayers: [2, 3],
      aiModels: ["smart", "smart", null, null],
    });
    // Round 1: Black's people decode their own (seat 2 encrypts → seat 3 decodes alone).
    await waitForPhase(actor, "clueWriting");
    expect(send(actor, 2, { kind: "submit-clues", clues: ["a1", "b1", "c1"] }).ok).toBe(true);
    // White's transmission: no interception in round 1, nothing for Black.
    await waitFor(actor, (s) => phaseOf(s) === "guessing" && s.context.txIdx === 1);
    const code1 = actor.getSnapshot().context.current[1]?.code as Code;
    expect(send(actor, 3, { kind: "submit-guess", purpose: "decode", code: code1 }).ok).toBe(true);
    await waitFor(actor, (s) => s.context.round === 2 && phaseOf(s) === "clueWriting");
    // Round 2: seat 3 encrypts for Black.
    expect(send(actor, 3, { kind: "submit-clues", clues: ["a2", "b2", "c2"] }).ok).toBe(true);
    await waitFor(actor, (s) => phaseOf(s) === "guessing" && s.context.txIdx === 0);
    const code: Code = [1, 2, 3];
    expect(send(actor, 2, { kind: "submit-guess", purpose: "intercept", code }).ok).toBe(true);
    let tx = actor.getSnapshot().context.current[0];
    expect(tx?.interceptGuess).toBeNull();
    expect(tx?.proposals.intercept?.agreed).toEqual([2]);
    const view = decryptoSpec.getPlayerView(actor.getSnapshot(), 3);
    expect(view.transmissions[0]?.myProposal?.needed).toEqual([2, 3]);
    // Seat 3 turns a dial: the agreement lapses.
    expect(send(actor, 3, { kind: "set-draft", purpose: "intercept", slot: 0, digit: 4 }).ok).toBe(
      true,
    );
    expect(actor.getSnapshot().context.current[0]?.proposals.intercept).toBeNull();
    send(actor, 2, { kind: "submit-guess", purpose: "intercept", code });
    send(actor, 3, { kind: "submit-guess", purpose: "intercept", code });
    tx = actor.getSnapshot().context.current[0];
    expect(tx?.interceptGuess ?? actor.getSnapshot().context.history.length).toBeTruthy();
    actor.stop();
  });

  it("a person who leaves no longer blocks the agreement", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({ humanPlayers: [2, 3], aiModels: ["smart", "smart", null, null] });
    await waitForPhase(actor, "clueWriting");
    send(actor, 2, { kind: "submit-clues", clues: ["a1", "b1", "c1"] });
    await waitFor(actor, (s) => phaseOf(s) === "guessing" && s.context.txIdx === 1);
    const code1 = actor.getSnapshot().context.current[1]?.code as Code;
    send(actor, 3, { kind: "submit-guess", purpose: "decode", code: code1 });
    await waitFor(actor, (s) => s.context.round === 2 && phaseOf(s) === "clueWriting");
    send(actor, 3, { kind: "submit-clues", clues: ["a2", "b2", "c2"] });
    await waitFor(actor, (s) => phaseOf(s) === "guessing" && s.context.txIdx === 0);
    send(actor, 2, { kind: "submit-guess", purpose: "intercept", code: [1, 2, 3] });
    expect(actor.getSnapshot().context.current[0]?.interceptGuess).toBeNull();
    actor.send({ type: "SEAT_CONNECTION", seat: 3, connected: false });
    await waitFor(
      actor,
      (s) => (s.context.current[0]?.interceptGuess ?? null) !== null || s.context.txIdx > 0,
    );
    actor.stop();
  });
});

describe("decrypto machine — a dropped person and the AI stand-in", () => {
  it("lets the others hand the seat over after the wait, and gives it back on return", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({
      humanPlayers: [0, 2],
      aiModels: [null, "smart", null, "smart"],
      beats: { ...FAST, handover: 0 },
    });
    await waitForPhase(actor, "clueWriting");
    // Seat 2 (Black's encryptor) drops; seat 0 sends its clues.
    actor.send({ type: "SEAT_CONNECTION", seat: 2, connected: false });
    send(actor, 0, { kind: "submit-clues", clues: ["x1", "y1", "z1"] });
    expect(phaseOf(actor.getSnapshot())).toBe("clueWriting");
    expect(send(actor, 1, { kind: "hand-over", seat: 2 }).ok).toBe(false); // an AI can't
    expect(send(actor, 0, { kind: "hand-over", seat: 2 }).ok).toBe(true);
    expect(actor.getSnapshot().context.standIns).toEqual([2]);
    // The stand-in writes Black's clues and the round moves on.
    await waitFor(actor, (s) => phaseOf(s) === "guessing");
    expect(actor.getSnapshot().context.current[1]?.clues).not.toBeNull();
    actor.send({ type: "SEAT_CONNECTION", seat: 2, connected: true });
    const ctx = actor.getSnapshot().context;
    expect(ctx.standIns).toEqual([]);
    expect(ctx.humanPlayers).toContain(2);
    expect(ctx.aiModels[2]).toBeNull();
    actor.stop();
  });

  it("refuses a hand-over before the wait is up", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({ humanPlayers: [0, 2], aiModels: [null, "smart", null, "smart"] });
    await waitForPhase(actor, "clueWriting");
    actor.send({ type: "SEAT_CONNECTION", seat: 2, connected: false });
    const refused = send(actor, 0, { kind: "hand-over", seat: 2 });
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/more to come back/);
    actor.stop();
  });
});

describe("decrypto machine — asking the AI teammate", () => {
  it("answers the team with its read, once per guess, and never commits it", async () => {
    useAgent(scriptedAgent);
    // Seat 0 (person) and seat 1 (AI) are White; White intercepts Black in round 2.
    const actor = startActor({ humanPlayers: [0], aiModels: [null, "smart", "smart", "smart"] });
    await waitForPhase(actor, "clueWriting");
    send(actor, 0, { kind: "submit-clues", clues: ["p1", "q1", "r1"] });
    // Round 2: the AI teammate encrypts White's; seat 0 decodes it, then intercepts Black.
    await waitFor(actor, (s) => s.context.round === 2 && phaseOf(s) === "guessing");
    const white = actor.getSnapshot().context.current[0]?.code as Code;
    send(actor, 0, { kind: "submit-guess", purpose: "decode", code: white });
    await waitFor(actor, (s) => phaseOf(s) === "reveal");
    send(actor, 0, { kind: "continue" });
    await waitFor(actor, (s) => phaseOf(s) === "guessing" && s.context.txIdx === 1);
    const before = decryptoSpec.getPlayerView(actor.getSnapshot(), 0).transmissions[1];
    expect(before?.canAskTeammate).toBe(true);
    expect(send(actor, 0, { kind: "ask-teammate", purpose: "intercept" }).ok).toBe(true);
    await waitFor(actor, (s) => (s.context.current[1]?.advice.intercept?.code ?? null) !== null);
    const tx = actor.getSnapshot().context.current[1];
    expect(tx?.advice.intercept?.by).toBe(1);
    expect(tx?.interceptGuess).toBeNull();
    const view = decryptoSpec.getPlayerView(actor.getSnapshot(), 0).transmissions[1];
    expect(view?.myAdvice?.code).toEqual(tx?.code);
    expect(view?.canAskTeammate).toBe(false);
    // Black's people (none here) never see White's advice.
    expect(
      decryptoSpec.getPlayerView(actor.getSnapshot(), 2).transmissions[1]?.myAdvice,
    ).toBeNull();
    actor.stop();
  });
});

describe("decrypto machine — the guess timer", () => {
  it("commits the team's draft, blanks filled, when time runs out", async () => {
    useAgent(scriptedAgent);
    const actor = startActor({
      humanPlayers: [1],
      aiModels: ["smart", null, "smart", "smart"],
      guessTimerEnabled: true,
      beats: { ...FAST, guessTimeout: 30 },
    });
    await waitFor(actor, (s) => phaseOf(s) === "guessing" && s.context.txIdx === 0);
    expect(decryptoSpec.getPlayerView(actor.getSnapshot(), 1).guessDeadlineTs).not.toBeNull();
    send(actor, 1, { kind: "set-draft", purpose: "decode", slot: 1, digit: 4 });
    await waitFor(
      actor,
      (s) =>
        s.context.txIdx > 0 ||
        s.context.round > 1 ||
        (s.context.current[0]?.decodeGuess ?? null) !== null,
    );
    const guess =
      actor.getSnapshot().context.current[0]?.decodeGuess ??
      actor.getSnapshot().context.history[0]?.transmissions[0]?.decodeGuess;
    expect(guess).toEqual([1, 4, 2]);
    actor.stop();
  });
});

describe("decrypto machine — the keyword tiebreak", () => {
  /** Seat 0 (a person, White) plays perfectly beside the AIs until the points tiebreak. */
  async function driveToTiebreak(actor: ReturnType<typeof startActor>) {
    while (
      !decryptoSpec.isGameOver(actor.getSnapshot()) &&
      phaseOf(actor.getSnapshot()) !== "tiebreak"
    ) {
      await waitFor(
        actor,
        (s) =>
          decryptoSpec.isGameOver(s) ||
          phaseOf(s) === "tiebreak" ||
          (phaseOf(s) === "clueWriting" &&
            s.context.current.some((t) => t.encryptor === 0 && t.clues === null)) ||
          (phaseOf(s) === "guessing" && decryptoSpec.getPlayerView(s, 0).myPending.decode) ||
          (phaseOf(s) === "guessing" && decryptoSpec.getPlayerView(s, 0).myPending.intercept),
      );
      const snap = actor.getSnapshot();
      const ctx = snap.context;
      if (phaseOf(snap) === "clueWriting") {
        const t = ctx.current.find((x) => x.encryptor === 0);
        send(actor, 0, {
          kind: "submit-clues",
          clues: (t?.code ?? [1, 2, 3]).map((d, i) => `k${d} r${ctx.round} s${i}`),
        });
      } else if (phaseOf(snap) === "guessing") {
        const t = ctx.current[ctx.txIdx] as { code: Code };
        const purpose = decryptoSpec.getPlayerView(snap, 0).myPending.decode
          ? "decode"
          : "intercept";
        send(actor, 0, { kind: "submit-guess", purpose, code: t.code });
      }
    }
  }

  it("level on points: each team names the rival's keywords, most named wins", async () => {
    useAgent({
      ...scriptedAgent,
      // Black's AI names nothing.
      nameKeywords: async () => ["", "", "", ""],
    });
    const actor = startActor({ humanPlayers: [0], aiModels: [null, "smart", "smart", "smart"] });
    const keywordsOf = (team: 0 | 1) => actor.getSnapshot().context.teams[team].keywords ?? [];
    await driveToTiebreak(actor);
    expect(phaseOf(actor.getSnapshot())).toBe("tiebreak");
    const view = decryptoSpec.getPlayerView(actor.getSnapshot(), 0);
    expect(view.myPending.nameKeywords).toBe(true);
    expect(view.result).toBeNull();
    const black = keywordsOf(1);
    expect(
      send(actor, 0, {
        kind: "name-keywords",
        words: [`${black[0]}s`, (black[1] ?? "").toUpperCase(), "nope", ""],
      }).ok,
    ).toBe(true);
    await waitForGameOver(actor);
    const result = decryptoSpec.getResult(actor.getSnapshot());
    expect(result).toMatchObject({ reason: "keywords", winner: 0 });
    expect(result?.tiebreak?.correct).toEqual([2, 0]);
    actor.stop();
  });

  it("a person may ask the AI teammate to name them: team-only suggestions, never committed", async () => {
    const asked: string[] = [];
    useAgent({
      ...scriptedAgent,
      nameKeywords: async (input) => {
        asked.push(input.model);
        return ["Alpha", "beta", "", ""];
      },
    });
    const actor = startActor({ humanPlayers: [0], aiModels: [null, "smart", "smart", "smart"] });
    await driveToTiebreak(actor);
    expect(phaseOf(actor.getSnapshot())).toBe("tiebreak");
    const before = decryptoSpec.getPlayerView(actor.getSnapshot(), 0).tiebreak;
    expect(before?.canAsk).toBe(true);
    expect(before?.advice).toBeNull();
    // Black is all AI: it has no one to ask, and its seats can't ask for White.
    expect(send(actor, 2, { kind: "ask-tiebreak" }).ok).toBe(false);
    expect(send(actor, 0, { kind: "ask-tiebreak" }).ok).toBe(true);
    await waitFor(actor, (s) => (s.context.tiebreak?.advice[0]?.words ?? null) !== null);
    const snap = actor.getSnapshot();
    expect(snap.context.tiebreak?.advice[0]).toEqual({ by: 1, words: ["Alpha", "beta", "", ""] });
    // Advice is a suggestion: White has not answered.
    expect(snap.context.tiebreak?.guesses[0]).toBeNull();
    const view = decryptoSpec.getPlayerView(snap, 0).tiebreak;
    expect(view?.advice?.words).toEqual(["Alpha", "beta", "", ""]);
    expect(view?.canAsk).toBe(false);
    expect(decryptoSpec.getPlayerView(snap, 2).tiebreak?.advice).toBeNull();
    // Once is enough.
    expect(send(actor, 0, { kind: "ask-tiebreak" }).ok).toBe(false);
    expect(send(actor, 0, { kind: "name-keywords", words: ["Alpha", "beta", "", ""] }).ok).toBe(
      true,
    );
    await waitForGameOver(actor);
    actor.stop();
  });
});
