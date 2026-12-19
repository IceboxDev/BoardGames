/**
 * What one seat may see. TOTAL: any seat (a spectator is -1), any step, never
 * throws. Characters, loyalties and individual mission cards appear only when
 * the game is over; a look (plot card, Sergeant, Trapper, Inquisitor,
 * investigation) reaches only the seat that made it. The bots read the game
 * through this projection too, so they can't cheat.
 */

import type { CharacterId } from "./characters";
import { actorsOf, currentStep, leaderNow } from "./game-engine";
import type { ResistanceRecord, Role, RoundEvent } from "./record";
import { provesSpy } from "./reveal";
import { tablePosition } from "./rules";
import type { GameState, PrivateLook, ResistancePlayerView } from "./types";

/** Spies a seat knows for sure: itself when a spy, plus what the reveal proved. */
export function knownSpiesOf(state: GameState, seat: number): number[] {
  if (seat < 0 || seat >= state.record.playerCount) return [];
  const own = state.allegiance[seat] === "spy" ? [seat] : [];
  const seen = (state.sightings[seat] ?? []).filter((s) => provesSpy(s.as)).map((s) => s.seat);
  return [...new Set([...own, ...seen])].sort((a, b) => a - b);
}

/** One event as `seat` may see it: secret parts only for their viewer. */
function eventFor(e: RoundEvent, seat: number, over: boolean): RoundEvent {
  if (over) return { ...e };
  switch (e.type) {
    case "plot-play": {
      const { seen, ...rest } = e;
      return seen !== undefined && e.viewer === seat ? { ...e } : rest;
    }
    case "sergeant": {
      const { seen, ...rest } = e;
      return seen !== undefined && e.sergeant === seat ? { ...e } : rest;
    }
    case "trapper": {
      const { seen, ...rest } = e;
      return seen !== undefined && e.leader === seat ? { ...e } : rest;
    }
    case "inquisitor": {
      const { seen, ...rest } = e;
      return seen !== undefined && e.holder === seat ? { ...e } : rest;
    }
    case "investigation": {
      const { shown, ...rest } = e;
      return shown !== undefined && e.investigator === seat ? { ...e } : rest;
    }
    default:
      return { ...e };
  }
}

/** The record as `seat` may see it. */
export function publicRecord(state: GameState, seat: number): ResistanceRecord {
  const { record } = state;
  const over = state.phase === "game-over";
  return {
    playerCount: record.playerCount,
    ...(record.names ? { names: [...record.names] } : {}),
    variants: record.variants,
    firstLeader: record.firstLeader,
    rounds: record.rounds.map((round) => ({
      proposals: round.proposals.map((p) => ({ ...p, team: [...p.team] })),
      result: round.result
        ? (() => {
            const { cards, ...rest } = round.result;
            return over && cards
              ? { ...rest, team: [...rest.team], cards: [...cards] }
              : { ...rest, team: [...rest.team] };
          })()
        : null,
      events: (round.events ?? []).map((e) => eventFor(e, seat, over)),
    })),
    roles: over ? [...record.roles] : null,
    characters: over ? [...record.characters] : null,
    finalRoles: over && record.finalRoles ? [...record.finalRoles] : null,
    winner: record.winner ?? null,
    winReason: record.winReason ?? null,
    rogueWinner: record.rogueWinner ?? null,
    talk: (record.talk ?? []).map((t) => ({ ...t })),
  };
}

/** Everything `seat` alone learned, in order. */
export function looksOf(state: GameState, seat: number): PrivateLook[] {
  const out: PrivateLook[] = [];
  state.record.rounds.forEach((round, r) => {
    for (const e of round.events ?? []) {
      if (e.type === "plot-play" && e.seen !== undefined && e.viewer === seat) {
        const source = e.card;
        if (
          source === "overheard-conversation" ||
          source === "keeping-a-close-eye" ||
          source === "establish-confidence" ||
          source === "open-up"
        ) {
          // Establish Confidence / Open Up: the viewer saw the PLAYER's loyalty.
          const target =
            source === "establish-confidence" || source === "open-up" ? e.seat : (e.target ?? -1);
          out.push({ round: r, source, target, seen: e.seen });
        }
      }
      if (e.type === "sergeant" && e.sergeant === seat && e.target !== null && e.seen) {
        out.push({ round: r, source: "sergeant", target: e.target, seen: e.seen });
      }
      if (e.type === "trapper" && e.leader === seat && e.seen) {
        out.push({ round: r, source: "trapper", target: e.target, seen: e.seen });
      }
      if (e.type === "inquisitor" && e.holder === seat && e.seen) {
        out.push({ round: r, source: "inquisitor", target: e.target, seen: e.seen });
      }
      if (e.type === "investigation" && e.investigator === seat && e.shown) {
        out.push({ round: r, source: "investigation", target: e.target, seen: e.shown });
      }
    }
  });
  return out;
}

/** Characters the table knows from public reveals (accusing Hunters, a blaming Deep Agent). */
function revealedAs(state: GameState, seat: number): CharacterId | null {
  if (!state.revealedHunters.includes(seat)) return null;
  for (const round of state.record.rounds) {
    for (const e of round.events ?? []) {
      if (e.type === "accusation" && e.hunter === seat) {
        return e.side === "resistance" ? "hunter-resistance" : "hunter-spy";
      }
      if (e.type === "blame" && e.seat === seat) return "deep-agent";
    }
  }
  return null;
}

export function buildPlayerView(
  state: GameState,
  seat: number,
  liveSolver = true,
): ResistancePlayerView {
  const { record } = state;
  const step = currentStep(state);
  const pos = tablePosition(record);
  const inRange = seat >= 0 && seat < record.playerCount;
  const role: Role | null = inRange ? (state.allegiance[seat] ?? null) : null;
  const actors = actorsOf(state);
  const simultaneous = step.kind === "discuss" || step.kind === "vote" || step.kind === "play";
  const earlyVoters = state.plotHands.flatMap((h, s) => (h.includes("opinion-maker") ? [s] : []));
  const earlyVotes =
    step.kind === "vote" && !step.early
      ? earlyVoters.flatMap((s) => {
          const v = state.pendingVotes[s];
          return v === null || v === undefined ? [] : [{ seat: s, approve: v }];
        })
      : [];
  const spot = state.mission.spotlight;

  return {
    phase: state.phase,
    step: structuredClone(step),
    playerCount: record.playerCount,
    variants: record.variants,
    record: publicRecord(state, inRange ? seat : -1),
    seat: inRange ? seat : -1,
    role,
    character: inRange ? (state.characters[seat] ?? null) : null,
    sightings: inRange ? (state.sightings[seat] ?? []).map((s) => ({ ...s })) : [],
    knownSpies: inRange ? knownSpiesOf(state, seat) : [],
    looks: inRange ? looksOf(state, seat) : [],
    leader: state.phase === "game-over" ? pos.leader : leaderNow(state),
    rejections: pos.rejections,
    missionResults: pos.missionResults,
    seats: state.characters.map((_, i) => ({
      seat: i,
      isAi: state.strategies[i] !== null,
      submitted: simultaneous && !actors.includes(i) && isPartOf(state, i),
      plotCards: [...(state.plotHands[i] ?? [])],
      revealedAs: revealedAs(state, i),
    })),
    actors,
    earlyVotes,
    myVote: inRange && step.kind === "vote" ? (state.pendingVotes[seat] ?? null) : null,
    myCard:
      inRange && (step.kind === "play" || state.phase === "mission")
        ? (state.pendingCards[seat] ?? null)
        : null,
    spotlight: spot === null ? null : { seat: spot, card: state.pendingCards[spot] ?? null },
    plotDeckLeft: state.plotDeck.length,
    plotDrawn: [...state.plotDrawn],
    loyaltyDeckLeft: state.loyaltyDeck.length,
    inquisitor: state.inquisitor ? structuredClone(state.inquisitor) : null,
    liveSolver,
  };
}

/** Is `seat` part of the current simultaneous step (on the team, a voter…)? */
function isPartOf(state: GameState, seat: number): boolean {
  const step = currentStep(state);
  if (step.kind === "play") {
    return state.record.rounds.at(-1)?.proposals.at(-1)?.team.includes(seat) ?? false;
  }
  if (step.kind === "vote") {
    const early = state.plotHands[seat]?.includes("opinion-maker") ?? false;
    return step.early ? early : !early || state.pendingVotes[seat] !== null;
  }
  return true;
}
