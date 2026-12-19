// Each operative's temperament: how it plays, whatever its role. Without one,
// bots holding the same evidence reason to the same answer and the table votes
// as a block. Dealt from the game's seed and the seat ONLY — it must never
// depend on (or hint at) a character, so nothing here may read the deal. Only
// the bot itself is told its own.

import { createRng, shuffle } from "../../../lib/rng";

const AXES = {
  trust: {
    trusting:
      "Trusting: you give people the benefit of the doubt and need real evidence before you turn on someone.",
    even: "Even-handed: you neither trust nor doubt anyone without a reason.",
    suspicious:
      "Suspicious: you assume someone is lying; a smooth story or an eager volunteer makes you doubt more.",
  },
  voice: {
    loud: "Outspoken: you name suspects early, push your view and challenge people directly.",
    measured: "Measured: you speak when you have a point, and you ask questions.",
    quiet: "Quiet: you say little, in short plain lines, and let your votes speak.",
  },
  weighs: {
    votes: "You read people by their VOTES: who backed which team matters most to you.",
    talk: "You read people by their TALK: dodges, contradictions and sudden changes of story matter most to you.",
    missions:
      "You read people by MISSION results: who was aboard matters most to you, and talk is cheap.",
  },
  loyalty: {
    steady: "Steady: once you've made up your mind about a player it takes a lot to change it.",
    open: "Open-minded: you change your view when a good argument or new evidence comes.",
    fickle: "Quick to turn: one bad sign and you drop a player you backed a moment ago.",
  },
} as const;

export type Temperament = {
  readonly [A in keyof typeof AXES]: keyof (typeof AXES)[A];
};

/**
 * Every seat's temperament. Each axis is dealt like a deck holding its values
 * in turn, so a table always gets a mix instead of, by chance, five alike.
 */
export function temperamentsOf(playerCount: number, seed: number): Temperament[] {
  const rng = createRng(Math.imul(seed ^ 0x7e3a, 2654435761) >>> 0);
  const deal = <T extends string>(axis: Record<T, string>): T[] => {
    const order = shuffle(Object.keys(axis) as T[], rng);
    return shuffle(
      Array.from({ length: playerCount }, (_, i) => order[i % order.length] as T),
      rng,
    );
  };
  const trust = deal(AXES.trust);
  const voice = deal(AXES.voice);
  const weighs = deal(AXES.weighs);
  const loyalty = deal(AXES.loyalty);
  return Array.from({ length: playerCount }, (_, i) => ({
    trust: trust[i] ?? "even",
    voice: voice[i] ?? "measured",
    weighs: weighs[i] ?? "missions",
    loyalty: loyalty[i] ?? "open",
  }));
}

/** A temperament as the lines its bot reads. */
export function temperamentLines(t: Temperament): string[] {
  return [AXES.trust[t.trust], AXES.voice[t.voice], AXES.weighs[t.weighs], AXES.loyalty[t.loyalty]];
}
