import type {
  ActiveBgaSessionResponse,
  BgaAcceptRequest,
  BgaAccountStatus,
  BgaGame,
  BgaLoginRequest,
  BgaMoveRequest,
  BgaPlayState,
  BgaPreferences,
  BgaPreferencesResponse,
  BgaQueueRequest,
  BgaRematchRequest,
  BgaResignRequest,
  BgaSessionByCodeResponse,
  CreateBgaSessionResponse,
} from "@boardgames/core/protocol";
import {
  ActiveBgaSessionResponseSchema,
  BgaAcceptRequestSchema,
  BgaAccountStatusSchema,
  BgaLoginRequestSchema,
  BgaMoveRequestSchema,
  BgaPlayStateSchema,
  BgaPreferencesResponseSchema,
  BgaPreferencesSchema,
  BgaQueueRequestSchema,
  BgaRematchRequestSchema,
  BgaResignRequestSchema,
  BgaResumeRequestSchema,
  BgaSessionByCodeResponseSchema,
  CreateBgaSessionRequestSchema,
  CreateBgaSessionResponseSchema,
} from "@boardgames/core/protocol";
import { apiFetch } from "./api-fetch";

/** BGA bridge session helpers — mirrors the beamer block in dnd-campaigns.ts. */

export function createBgaSession(game: BgaGame): Promise<CreateBgaSessionResponse> {
  return apiFetch("/api/bga/sessions", {
    method: "POST",
    body: { game },
    request: CreateBgaSessionRequestSchema,
    response: CreateBgaSessionResponseSchema,
  });
}

export function fetchActiveBgaSession(): Promise<ActiveBgaSessionResponse> {
  return apiFetch("/api/bga/sessions/active", {
    response: ActiveBgaSessionResponseSchema,
  });
}

export function bgaSessionByCode(code: string): Promise<BgaSessionByCodeResponse> {
  return apiFetch(`/api/bga/sessions/by-code/${encodeURIComponent(code.trim().toUpperCase())}`, {
    response: BgaSessionByCodeResponseSchema,
  });
}

/**
 * SSE stream of `BgaStreamEvent`s; the caller parses each frame. Same-origin
 * through the Vercel rewrite (the auth cookie lives on the app domain — the
 * same reason the beamer stream and game WebSockets avoid the Railway origin).
 */
export function streamBgaSession(sessionId: string, since?: number): EventSource {
  const query = since !== undefined ? `?since=${since}` : "";
  return new EventSource(`/api/bga/sessions/${sessionId}/stream${query}`, {
    withCredentials: true,
  });
}

// ── Play on BGA (/api/bga/play) ─────────────────────────────────────────────

export function fetchBgaAccount(): Promise<BgaAccountStatus> {
  return apiFetch("/api/bga/play/account", { response: BgaAccountStatusSchema });
}

export function bgaSignIn(body: BgaLoginRequest): Promise<BgaAccountStatus> {
  return apiFetch("/api/bga/play/login", {
    method: "POST",
    body,
    request: BgaLoginRequestSchema,
    response: BgaAccountStatusSchema,
  });
}

export function bgaSignOut(): Promise<BgaAccountStatus> {
  return apiFetch("/api/bga/play/account", { method: "DELETE", response: BgaAccountStatusSchema });
}

export function fetchBgaPlayState(): Promise<BgaPlayState> {
  return apiFetch("/api/bga/play/status", { response: BgaPlayStateSchema });
}

export function bgaQueue(body: BgaQueueRequest): Promise<BgaPlayState> {
  return apiFetch("/api/bga/play/queue", {
    method: "POST",
    body,
    request: BgaQueueRequestSchema,
    response: BgaPlayStateSchema,
  });
}

export function bgaCancelQueue(): Promise<BgaPlayState> {
  return apiFetch("/api/bga/play/queue", { method: "DELETE", response: BgaPlayStateSchema });
}

export function bgaResume(tableId: string): Promise<BgaPlayState> {
  return apiFetch("/api/bga/play/resume", {
    method: "POST",
    body: { tableId },
    request: BgaResumeRequestSchema,
    response: BgaPlayStateSchema,
  });
}

export function bgaMove(body: BgaMoveRequest): Promise<BgaPlayState> {
  return apiFetch("/api/bga/play/move", {
    method: "POST",
    body,
    request: BgaMoveRequestSchema,
    response: BgaPlayStateSchema,
  });
}

export function fetchBgaPreferences(): Promise<BgaPreferencesResponse> {
  return apiFetch("/api/bga/play/preferences", { response: BgaPreferencesResponseSchema });
}

export function saveBgaPreferences(body: BgaPreferences): Promise<BgaPreferencesResponse> {
  return apiFetch("/api/bga/play/preferences", {
    method: "PUT",
    body,
    request: BgaPreferencesSchema,
    response: BgaPreferencesResponseSchema,
  });
}

export function bgaAnswerMatch(body: BgaAcceptRequest): Promise<BgaPlayState> {
  return apiFetch("/api/bga/play/accept", {
    method: "POST",
    body,
    request: BgaAcceptRequestSchema,
    response: BgaPlayStateSchema,
  });
}

export function bgaResign(body: BgaResignRequest): Promise<BgaPlayState> {
  return apiFetch("/api/bga/play/resign", {
    method: "POST",
    body,
    request: BgaResignRequestSchema,
    response: BgaPlayStateSchema,
  });
}

export function bgaRematch(body: BgaRematchRequest): Promise<BgaPlayState> {
  return apiFetch("/api/bga/play/rematch", {
    method: "POST",
    body,
    request: BgaRematchRequestSchema,
    response: BgaPlayStateSchema,
  });
}
