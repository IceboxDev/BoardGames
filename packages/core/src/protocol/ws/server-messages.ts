import { z } from "zod";
import { GameOutcomeSchema } from "../../machines/outcome.ts";
import { SeatRequestSchema } from "../../machines/seats.ts";
import { GameSlugSchema } from "../common.ts";
import { RoomSlotSchema, RoomStateSchema } from "./room.ts";

// ── Solo session messages ──────────────────────────────────────────────
//
// Per-game `playerView`, `legalActions`, and `result` shapes stay `unknown`
// at the envelope; per-game schemas ship in a follow-up. The discriminator
// is `type` and zod's `discriminatedUnion` narrows on that.

const SessionCreatedSchema = z.object({
  type: z.literal("session-created"),
  sessionId: z.string(),
  /** The seat this socket plays — its first human seat (not always 0). */
  playerIndex: z.number().int().min(0),
  playerView: z.unknown(),
  legalActions: z.array(z.unknown()),
  // Same sentinel as state-update. Load-bearing: the client's `activePlayer`
  // survives across solo sessions on one socket, so a "Play Again" that did
  // not carry the new game's active seat left the old one in place and the
  // board waited for a turn that had already come.
  activePlayer: z.number().int().min(-1),
  phase: z.string(),
});

const StateUpdateSchema = z.object({
  type: z.literal("state-update"),
  sessionId: z.string(),
  playerView: z.unknown(),
  legalActions: z.array(z.unknown()),
  // -1 is the "no active player" sentinel the server sends during briefing,
  // round transitions, and simultaneous-move phases (GameMachineSpec.getActivePlayer).
  activePlayer: z.number().int().min(-1),
  playerIndex: z.number().int().min(0).optional(),
  phase: z.string(),
});

const AiThinkingSchema = z.object({
  type: z.literal("ai-thinking"),
  sessionId: z.string(),
});

const GameOverSchema = z.object({
  type: z.literal("game-over"),
  sessionId: z.string(),
  result: z.unknown(),
  /** How the game ended, in the shape every game shares. */
  outcome: GameOutcomeSchema.nullable(),
  playerView: z.unknown(),
  playerIndex: z.number().int().min(0).optional(),
  replayId: z.number().int().optional(),
});

/**
 * A parked solo game, back on this socket (answer to `resume-session`): the
 * whole game as it stands, so the client can land straight on the board — or
 * on the result, when it ended while nobody was watching. `seats` and
 * `config` are what the game was started with, so Play Again can repeat it.
 */
const SessionResumedSchema = z.object({
  type: z.literal("session-resumed"),
  sessionId: z.string(),
  gameSlug: GameSlugSchema,
  playerIndex: z.number().int().min(0),
  seats: z.array(SeatRequestSchema).min(1),
  config: z.unknown(),
  playerView: z.unknown(),
  legalActions: z.array(z.unknown()),
  activePlayer: z.number().int().min(-1),
  phase: z.string(),
  aiThinking: z.boolean(),
  /** Set when the game is over: what `game-over` would have said. */
  gameOver: z
    .object({
      result: z.unknown(),
      outcome: GameOutcomeSchema.nullable(),
      replayId: z.number().int().optional(),
    })
    .nullable(),
});

/** Answer to `resume-session` when this member has no solo game of that slug to go back to. */
const NoResumableSessionSchema = z.object({
  type: z.literal("no-resumable-session"),
  gameSlug: GameSlugSchema,
});

const ErrorSchema = z.object({
  type: z.literal("error"),
  sessionId: z.string().optional(),
  message: z.string(),
});

// ── Room / lobby messages ──────────────────────────────────────────────

const RoomCreatedSchema = z.object({
  type: z.literal("room-created"),
  roomCode: z.string(),
  roomState: RoomStateSchema,
});

const RoomJoinedSchema = z.object({
  type: z.literal("room-joined"),
  roomCode: z.string(),
  roomState: RoomStateSchema,
  yourSlot: z.number().int().min(0),
});

const RoomUpdatedSchema = z.object({
  type: z.literal("room-updated"),
  roomCode: z.string(),
  roomState: RoomStateSchema,
});

const RoomClosedSchema = z.object({
  type: z.literal("room-closed"),
  roomCode: z.string(),
  reason: z.string(),
});

const GameStartedSchema = z.object({
  type: z.literal("game-started"),
  roomCode: z.string(),
  sessionId: z.string(),
  playerIndex: z.number().int().min(0),
  // -1 = no active player (briefing / round transition / simultaneous-move).
  activePlayer: z.number().int().min(-1),
  playerView: z.unknown(),
  legalActions: z.array(z.unknown()),
  phase: z.string(),
});

const PlayerDisconnectedSchema = z.object({
  type: z.literal("player-disconnected"),
  sessionId: z.string(),
  playerIndex: z.number().int().min(0),
  playerName: z.string(),
});

const PlayerReconnectedSchema = z.object({
  type: z.literal("player-reconnected"),
  sessionId: z.string(),
  playerIndex: z.number().int().min(0),
  playerName: z.string(),
});

// Chat broadcast. The server stamps `fromSlot` / `fromName` from the
// sender's seat so clients can't forge identity, and `timestampMs` for
// stable ordering when messages cross paths in flight.
const ChatMessageSchema = z.object({
  type: z.literal("chat-message"),
  roomCode: z.string(),
  fromSlot: z.number().int().min(0),
  fromName: z.string(),
  text: z.string(),
  timestampMs: z.number().int().nonnegative(),
});

// Liveness response to a client `{type:"ping"}`. Carries no payload — its
// arrival is the signal, refreshing the client's last-activity timestamp.
const PongSchema = z.object({
  type: z.literal("pong"),
});

// ── Discriminated union ────────────────────────────────────────────────

export const ServerMessageSchema = z.discriminatedUnion("type", [
  SessionCreatedSchema,
  StateUpdateSchema,
  AiThinkingSchema,
  GameOverSchema,
  SessionResumedSchema,
  NoResumableSessionSchema,
  ErrorSchema,
  RoomCreatedSchema,
  RoomJoinedSchema,
  RoomUpdatedSchema,
  RoomClosedSchema,
  GameStartedSchema,
  PlayerDisconnectedSchema,
  PlayerReconnectedSchema,
  ChatMessageSchema,
  PongSchema,
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

// Re-export individual variant schemas for typed builders on the server.
// `GameSlugSchema` is re-exported for callers that need to validate slugs
// before constructing messages.
export {
  AiThinkingSchema,
  ChatMessageSchema,
  ErrorSchema,
  GameOverSchema,
  GameSlugSchema,
  GameStartedSchema,
  NoResumableSessionSchema,
  PlayerDisconnectedSchema,
  PlayerReconnectedSchema,
  PongSchema,
  RoomClosedSchema,
  RoomCreatedSchema,
  RoomJoinedSchema,
  RoomSlotSchema,
  RoomStateSchema,
  RoomUpdatedSchema,
  SessionCreatedSchema,
  SessionResumedSchema,
  StateUpdateSchema,
};
