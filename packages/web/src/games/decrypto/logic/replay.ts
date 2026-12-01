import { canonicalDecryptoModel } from "@boardgames/core/games/decrypto/ai/models";
import { type DecryptoReplayLog, seatTeam } from "@boardgames/core/games/decrypto/record";
import { maxRounds } from "@boardgames/core/games/decrypto/rules";
import type {
  DecryptoPlayerView,
  DecryptoResult,
  Digit,
  RevealedClueView,
  RoundSummaryView,
  Team,
} from "@boardgames/core/games/decrypto/types";
import type { MatchSummary } from "@boardgames/core/protocol";

// A saved game as the debrief's view: everything a finished game's player
// view holds, rebuilt from the replay log, from the viewer's seat.

export function viewFromReplay(log: DecryptoReplayLog, match?: MatchSummary): DecryptoPlayerView {
  const seat = match?.viewerSeat ?? 0;
  const team = seatTeam(log, seat);
  const tokens = [
    { interceptions: 0, miscommunications: 0 },
    { interceptions: 0, miscommunications: 0 },
  ];
  const noteSheet: [RevealedClueView[][], RevealedClueView[][]] = [
    [[], [], [], []],
    [[], [], [], []],
  ];
  const roundSummaries: RoundSummaryView[] = log.rounds.map((r) => ({
    round: r.round,
    transmissions: r.transmissions
      .filter((t) => t.resolved !== null)
      .map((t) => {
        const intercepted = t.resolved?.intercepted ?? false;
        const miscommunicated = t.resolved?.miscommunicated ?? false;
        const own = tokens[t.team];
        if (own && miscommunicated) own.miscommunications += 1;
        const taker = log.variant === "interceptor" ? tokens[1] : tokens[t.team === 0 ? 1 : 0];
        if (taker && intercepted) taker.interceptions += 1;
        if (taker && log.variant === "interceptor" && miscommunicated) taker.interceptions += 1;
        t.clues?.forEach((clue, i) => {
          const digit = t.code[i] as Digit;
          noteSheet[t.team][digit - 1]?.push({ round: r.round, clue, digit });
        });
        return {
          team: t.team,
          encryptor: t.encryptor,
          clues: t.clues,
          skipped: t.skipped,
          skipReason: t.skipReason ?? null,
          code: t.code,
          decodeGuess: t.decodeGuess,
          interceptGuess: t.interceptGuess,
          intercepted,
          miscommunicated,
          encryptNote: t.encryptNote ?? null,
          decodeNote: t.decodeNote ?? null,
          interceptNote: t.interceptNote ?? null,
        };
      }),
  }));
  const seats = Array.from({ length: log.playerCount }, (_, i) => {
    const fromMatch = match?.seats[i];
    const model = fromMatch
      ? fromMatch.kind === "ai"
        ? canonicalDecryptoModel(fromMatch.strategy ?? "")
        : null
      : (log.aiModels?.[i] ?? null);
    return {
      seat: i,
      team: seatTeam(log, i) as Team,
      isAi: model !== null,
      model,
      isEncryptor: false,
      away: false,
      handoverAt: null,
      standIn: false,
    };
  });
  const keywords = log.keywords;
  const result: DecryptoResult = {
    reason: log.result.reason as DecryptoResult["reason"],
    points: log.result.points,
    rounds: log.result.rounds,
    ...(log.result.winner !== undefined ? { winner: log.result.winner } : {}),
    ...(log.result.tiebreak ? { tiebreak: log.result.tiebreak } : {}),
  };
  return {
    variant: log.variant,
    language: log.language ?? "en",
    phase: "gameOver",
    round: log.result.rounds,
    maxRounds: maxRounds(log.variant),
    seat,
    team,
    myKeywords: (keywords[team] as DecryptoPlayerView["myKeywords"]) ?? null,
    tokens,
    seats,
    transmissions: [],
    txIdx: 0,
    noteSheet,
    roundSummaries,
    chat: [],
    rivalNotes: ["", "", "", ""],
    timerEnabled: false,
    clueTimerDeadlineTs: null,
    myPending: {
      encrypt: false,
      decode: false,
      intercept: false,
      continue: false,
      nameKeywords: false,
    },
    revealWaiting: [],
    guessTimerEnabled: false,
    guessDeadlineTs: null,
    tiebreak: null,
    result: { ...result, keywords: [keywords[0] ?? null, keywords[1] ?? null] },
  };
}

/** Seat display names from the match: a person's name, or null (the desk names AIs by tier). */
export function replayNames(log: DecryptoReplayLog, match?: MatchSummary): (string | null)[] {
  return Array.from({ length: log.playerCount }, (_, i) => {
    const s = match?.seats[i];
    return s && s.kind === "human" && !s.isViewer ? s.name : null;
  });
}
