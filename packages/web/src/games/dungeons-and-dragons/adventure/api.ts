// D&D Singleplayer client API (`/api/dnd/solo/*`): typed fetchers, React Query hooks and the
// run's live stream. Every call goes through apiFetch with the shared protocol schemas.

import type { BattleCommand } from "@boardgames/core/games/dungeons-and-dragons/engine/commands";
import {
  AbandonRunResponseSchema,
  BattleResponseSchema,
  type CreateRunRequest,
  CreateRunResponseSchema,
  type GetRunResponse,
  GetRunResponseSchema,
  ListAdventuresResponseSchema,
  ListLobbiesResponseSchema,
  ListRunsResponseSchema,
  type LobbyHero,
  LobbyResponseSchema,
  type LobbyView,
  type PlayerAction,
  PlayerActionResponseSchema,
  PostRollResponseSchema,
  PostTurnResponseSchema,
  RewindResponseSchema,
  type RunView,
  SoloStreamEventSchema,
  StartLobbyResponseSchema,
  type TurnView,
} from "@boardgames/core/protocol";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../../lib/api-fetch";

const BASE = "/api/dnd/solo";

export const soloKeys = {
  adventures: ["dnd-solo", "adventures"] as const,
  runs: ["dnd-solo", "runs"] as const,
  run: (id: string) => ["dnd-solo", "run", id] as const,
  lobbies: ["dnd-solo", "lobbies"] as const,
  lobby: (id: string) => ["dnd-solo", "lobby", id] as const,
};

export function useAdventures() {
  return useQuery({
    queryKey: soloKeys.adventures,
    queryFn: ({ signal }) =>
      apiFetch(`${BASE}/adventures`, { response: ListAdventuresResponseSchema, signal }),
  });
}

export function useRuns() {
  return useQuery({
    queryKey: soloKeys.runs,
    queryFn: ({ signal }) => apiFetch(`${BASE}/runs`, { response: ListRunsResponseSchema, signal }),
  });
}

export function useRun(id: string) {
  return useQuery({
    queryKey: soloKeys.run(id),
    queryFn: ({ signal }) =>
      apiFetch(`${BASE}/runs/${id}`, { response: GetRunResponseSchema, signal }),
  });
}

export function useCreateRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateRunRequest) =>
      apiFetch(`${BASE}/runs`, { method: "POST", body, response: CreateRunResponseSchema }),
    onSuccess: () => qc.invalidateQueries({ queryKey: soloKeys.runs }),
  });
}

export function abandonRun(id: string) {
  return apiFetch(`${BASE}/runs/${id}`, { method: "DELETE", response: AbandonRunResponseSchema });
}

/** Merge a turn into the cached run response (insert or replace). */
function withTurn(data: GetRunResponse, turn: TurnView): GetRunResponse {
  const turns = data.feed.turns.some((t) => t.id === turn.id)
    ? data.feed.turns.map((t) => (t.id === turn.id ? turn : t))
    : [...data.feed.turns, turn];
  return { ...data, feed: { ...data.feed, turns } };
}

function withRun(data: GetRunResponse, run: RunView): GetRunResponse {
  return { ...data, run };
}

export function usePostTurn(runId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { text: string; to: string | null }) =>
      apiFetch(`${BASE}/runs/${runId}/turns`, {
        method: "POST",
        body,
        response: PostTurnResponseSchema,
      }),
    onSuccess: ({ turn }) => {
      if (turn)
        qc.setQueryData<GetRunResponse>(soloKeys.run(runId), (d) => (d ? withTurn(d, turn) : d));
    },
  });
}

export function useRoll(runId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (turnId: string) =>
      apiFetch(`${BASE}/runs/${runId}/turns/${turnId}/roll`, {
        method: "POST",
        body: {},
        response: PostRollResponseSchema,
      }),
    onSuccess: ({ turn }) =>
      qc.setQueryData<GetRunResponse>(soloKeys.run(runId), (d) => (d ? withTurn(d, turn) : d)),
  });
}

export function useBattle(runId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { cmd: BattleCommand; seq: number }) =>
      apiFetch(`${BASE}/runs/${runId}/battle`, {
        method: "POST",
        body: args,
        response: BattleResponseSchema,
      }),
    onSuccess: (r) => {
      qc.setQueryData<GetRunResponse>(soloKeys.run(runId), (d) =>
        d
          ? {
              ...d,
              run: r.run,
              feed: { ...d.feed, loose: [...d.feed.loose, { seq: r.run.seq, events: r.events }] },
            }
          : d,
      );
    },
    onError: () => qc.invalidateQueries({ queryKey: soloKeys.run(runId) }),
  });
}

export function useAction(runId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { action: PlayerAction; seq: number }) =>
      apiFetch(`${BASE}/runs/${runId}/actions`, {
        method: "POST",
        body: args,
        response: PlayerActionResponseSchema,
      }),
    onSuccess: (r) => {
      qc.setQueryData<GetRunResponse>(soloKeys.run(runId), (d) =>
        d
          ? {
              ...d,
              run: r.run,
              feed: { ...d.feed, loose: [...d.feed.loose, { seq: r.run.seq, events: r.events }] },
            }
          : d,
      );
    },
    onError: () => qc.invalidateQueries({ queryKey: soloKeys.run(runId) }),
  });
}

export function useRewind(runId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (seq: number) =>
      apiFetch(`${BASE}/runs/${runId}/rewind`, {
        method: "POST",
        body: { seq },
        response: RewindResponseSchema,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: soloKeys.run(runId) }),
  });
}

/**
 * The run's live stream (same-origin SSE). Turn and run updates patch the
 * cached response; a reconnect re-reads the whole run, so nothing is missed.
 */
export function useRunStream(runId: string): { connected: boolean } {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const retry = useRef(0);
  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const open = () => {
      if (closed) return;
      es = new EventSource(`${BASE}/runs/${runId}/stream`, { withCredentials: true });
      es.onmessage = (msg) => {
        let parsed: ReturnType<typeof SoloStreamEventSchema.safeParse>;
        try {
          parsed = SoloStreamEventSchema.safeParse(JSON.parse(msg.data));
        } catch {
          return;
        }
        if (!parsed.success) return;
        const e = parsed.data;
        if (e.type === "connected") {
          setConnected(true);
          retry.current = 0;
          void qc.invalidateQueries({ queryKey: soloKeys.run(runId) });
        } else if (e.type === "turn") {
          qc.setQueryData<GetRunResponse>(soloKeys.run(runId), (d) =>
            d ? withTurn(d, e.turn) : d,
          );
        } else if (e.type === "run") {
          qc.setQueryData<GetRunResponse>(soloKeys.run(runId), (d) => (d ? withRun(d, e.run) : d));
        }
      };
      es.onerror = () => {
        setConnected(false);
        es?.close();
        retry.current += 1;
        timer = setTimeout(open, Math.min(15_000, 1000 * 2 ** retry.current));
      };
    };
    open();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      es?.close();
    };
  }, [qc, runId]);
  return { connected };
}

/* ------------------------------------------------- Multiplayer: the lobby */

type RunOptionsBody = LobbyView["options"];

export function useLobbies() {
  return useQuery({
    queryKey: soloKeys.lobbies,
    queryFn: ({ signal }) =>
      apiFetch(`${BASE}/lobbies`, { response: ListLobbiesResponseSchema, signal }),
  });
}

/** A forming party, re-read every few seconds so everyone sees the others' picks. */
export function useLobby(id: string) {
  return useQuery({
    queryKey: soloKeys.lobby(id),
    queryFn: ({ signal }) =>
      apiFetch(`${BASE}/lobbies/${id}`, { response: LobbyResponseSchema, signal }),
    refetchInterval: (q) => (q.state.data?.lobby.status === "open" ? 3000 : false),
  });
}

function useLobbyMutation<A>(path: (a: A) => string, body: (a: A) => unknown) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: A) =>
      apiFetch(`${BASE}${path(a)}`, {
        method: "POST",
        body: body(a),
        response: LobbyResponseSchema,
      }),
    onSuccess: ({ lobby }) => {
      qc.setQueryData(soloKeys.lobby(lobby.id), { lobby });
      void qc.invalidateQueries({ queryKey: soloKeys.lobbies });
    },
  });
}

export const useOpenLobby = () =>
  useLobbyMutation(
    () => "/lobbies",
    (a: { packId: string; options: RunOptionsBody }) => a,
  );
export const useJoinLobby = () =>
  useLobbyMutation(
    () => "/lobbies/join",
    (code: string) => ({ code }),
  );
export const usePickHero = (id: string) =>
  useLobbyMutation(
    () => `/lobbies/${id}/hero`,
    (hero: LobbyHero) => ({ hero }),
  );
export const useLobbyCompanions = (id: string) =>
  useLobbyMutation(
    () => `/lobbies/${id}/companions`,
    (companions: string[]) => ({ companions }),
  );
export const useLobbyOptions = (id: string) =>
  useLobbyMutation(
    () => `/lobbies/${id}/options`,
    (options: RunOptionsBody) => ({ options }),
  );

export function useStartLobby(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch(`${BASE}/lobbies/${id}/start`, {
        method: "POST",
        body: {},
        response: StartLobbyResponseSchema,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: soloKeys.runs });
      void qc.invalidateQueries({ queryKey: soloKeys.lobby(id) });
    },
  });
}

export function leaveLobby(id: string) {
  return apiFetch(`${BASE}/lobbies/${id}/leave`, {
    method: "POST",
    body: {},
    response: AbandonRunResponseSchema,
  });
}
