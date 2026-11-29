// Board Games Wrapped over the wire: the member's own stories, and the admin
// desk that builds and publishes an edition.

import {
  type WrappedAdminCardsResponse,
  WrappedAdminCardsResponseSchema,
  type WrappedAdminPreviewResponse,
  WrappedAdminPreviewResponseSchema,
  type WrappedAdminResponse,
  WrappedAdminResponseSchema,
  type WrappedBuildBody,
  WrappedBuildBodySchema,
  type WrappedCardBody,
  WrappedCardBodySchema,
  type WrappedEditionSummary,
  WrappedEditionSummarySchema,
  type WrappedIndexResponse,
  WrappedIndexResponseSchema,
  WrappedOkResponseSchema,
  type WrappedProgressBody,
  WrappedProgressBodySchema,
  type WrappedStoryResponse,
  WrappedStoryResponseSchema,
  type WrappedVerdictBody,
  WrappedVerdictBodySchema,
} from "@boardgames/core/protocol";
import { apiFetch } from "./api-fetch.ts";
import { queueActivity } from "./page-views.ts";

export function fetchWrappedIndex(signal?: AbortSignal): Promise<WrappedIndexResponse> {
  return apiFetch("/api/wrapped", { response: WrappedIndexResponseSchema, signal });
}

export function fetchWrappedStory(
  year: number,
  signal?: AbortSignal,
): Promise<WrappedStoryResponse> {
  return apiFetch(`/api/wrapped/${year}`, { response: WrappedStoryResponseSchema, signal });
}

/** Rides the activity queue, so "finished" lands after the views before it. */
export async function saveWrappedProgress(year: number, body: WrappedProgressBody): Promise<void> {
  await queueActivity(() =>
    apiFetch(`/api/wrapped/${year}/progress`, {
      method: "POST",
      request: WrappedProgressBodySchema,
      body,
      response: WrappedOkResponseSchema,
    }),
  );
}

// ── Admin ──────────────────────────────────────────────────────────────

export function fetchAdminWrapped(signal?: AbortSignal): Promise<WrappedAdminResponse> {
  return apiFetch("/api/admin/wrapped", { response: WrappedAdminResponseSchema, signal });
}

export function buildWrapped(body: WrappedBuildBody): Promise<WrappedEditionSummary> {
  return apiFetch("/api/admin/wrapped/build", {
    method: "POST",
    request: WrappedBuildBodySchema,
    body,
    response: WrappedEditionSummarySchema,
  });
}

export function setWrappedStatus(
  year: number,
  action: "publish" | "retract",
): Promise<WrappedEditionSummary> {
  return apiFetch(`/api/admin/wrapped/${year}/${action}`, {
    method: "POST",
    response: WrappedEditionSummarySchema,
  });
}

export function fetchWrappedPreview(
  year: number,
  userId: string,
  signal?: AbortSignal,
): Promise<WrappedAdminPreviewResponse> {
  return apiFetch(`/api/admin/wrapped/${year}/preview/${encodeURIComponent(userId)}`, {
    response: WrappedAdminPreviewResponseSchema,
    signal,
  });
}

export async function setWrappedVerdict(
  year: number,
  userId: string,
  body: WrappedVerdictBody,
): Promise<void> {
  await apiFetch(`/api/admin/wrapped/${year}/verdict/${encodeURIComponent(userId)}`, {
    method: "POST",
    request: WrappedVerdictBodySchema,
    body,
    response: WrappedOkResponseSchema,
  });
}

export function fetchWrappedCards(
  year: number,
  userId: string,
  signal?: AbortSignal,
): Promise<WrappedAdminCardsResponse> {
  return apiFetch(`/api/admin/wrapped/${year}/cards/${encodeURIComponent(userId)}`, {
    response: WrappedAdminCardsResponseSchema,
    signal,
  });
}

export function setWrappedCard(
  year: number,
  userId: string,
  body: WrappedCardBody,
): Promise<WrappedAdminCardsResponse> {
  return apiFetch(`/api/admin/wrapped/${year}/cards/${encodeURIComponent(userId)}`, {
    method: "POST",
    request: WrappedCardBodySchema,
    body,
    response: WrappedAdminCardsResponseSchema,
  });
}
