import { describe, expect, it } from "vitest";
import { CHARACTERS } from "../../characters.ts";
import { BotcConfigSchema } from "../../manifest.ts";
import { createOnlineGame } from "../create.ts";
import { driveGame } from "./driver.ts";
import { evilMetrics } from "./metrics.ts";
import type { BotcAiAgent } from "./types.ts";

/** Every decision on the stand-in (the agent always throws): a whole game, no model. */
const offline: BotcAiAgent = {
  decide: async () => {
    throw new Error("offline");
  },
};

describe("evil's game metrics (bench)", () => {
  it("a game good won names the Demon's death, its day and how; whispers are counted", async () => {
    let goodWins = 0;
    for (const seed of [3, 8, 15, 22, 29, 36]) {
      const start = createOnlineGame({
        names: Array.from({ length: 9 }, (_, i) => (i === 0 ? "Storyteller" : `P${i}`)),
        config: BotcConfigSchema.parse({ edition: "trouble-brewing" }),
        seed,
      });
      const bots = start.names.map((_, i) => i);
      const { game } = await driveGame(start, {
        bots,
        tiers: Object.fromEntries(bots.map((i) => [String(i), "botc-regular"])),
        agent: offline,
      });
      const phase = game.companion?.phase;
      if (phase?.kind !== "ended") continue;
      const m = evilMetrics(game);
      expect(m.evilPairWhispers).toBeLessThanOrEqual(m.whispers);
      if (phase.winner !== "good") continue;
      goodWins += 1;
      const death = m.demonDeath;
      if (!death) throw new Error(`seed ${seed}: good won, no Demon death found`);
      expect(death.day).toBeGreaterThanOrEqual(1);
      expect(death.msIntoDay).toBeGreaterThanOrEqual(0);
      if (death.cause === "execution") {
        const demon = game.companion?.players.find(
          (p) => CHARACTERS[p.character].type === "demon" && !p.alive,
        );
        const name = demon?.roomSeat !== undefined ? game.names[demon.roomSeat] : "?";
        expect(game.timeline.some((t) => t.text === `${name} is executed.`)).toBe(true);
      }
    }
    expect(goodWins).toBeGreaterThan(0);
  });

  it("a Slayer's shot on the Demon on day 1 reads as a day-1 death by the Slayer", async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const start = createOnlineGame({
        names: Array.from({ length: 9 }, (_, i) => (i === 0 ? "Storyteller" : `P${i}`)),
        config: BotcConfigSchema.parse({ edition: "trouble-brewing" }),
        seed,
      });
      const bots = start.names.map((_, i) => i);
      const tiers = Object.fromEntries(bots.map((i) => [String(i), "botc-regular"]));
      const { game: morning, now } = await driveGame(start, {
        bots,
        tiers,
        agent: offline,
        until: (g) => g.day.since !== undefined,
      });
      const players = morning.companion?.players ?? [];
      const slayer = players.find((p) => p.character === "slayer" && !p.poisoned)?.roomSeat;
      const demon = players.find((p) => CHARACTERS[p.character].type === "demon")?.roomSeat;
      if (slayer === undefined || demon === undefined || morning.publicLife[slayer] === false)
        continue;
      // The Slayer speaks and shoots the Demon; everyone else is the stand-in.
      const shooter: BotcAiAgent = {
        decide: async (request) => {
          if (request.role === "player" && request.ask.kind === "floor" && request.seat === slayer)
            return {
              say: "I have a strong read.",
              whisper: null,
              shootAt: demon,
              notes: null,
              claim: null,
            };
          throw new Error("offline");
        },
      };
      const { game } = await driveGame(morning, { bots, tiers, agent: shooter, start: now });
      const death = evilMetrics(game).demonDeath;
      if (death?.cause !== "slayer") continue; // the Slayer was drunk, or never got the floor
      expect(death.day).toBe(1);
      return;
    }
    throw new Error("no seed had a sober Slayer shoot the Demon on day 1");
  });
});
