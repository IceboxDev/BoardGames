/**
 * Board Game Arena's realtime socket speaks Centrifugo's JSON protocol
 * (captured 2026-12-13): one or more JSON frames per message, separated by
 * newlines. The client connects with `{connect: {data: {user_id, username,
 * credentials}, name: "js"}, id}` — `credentials` is the page's
 * `globalUserInfos.centrifuge_cred` — then subscribes to channels
 * (`/player/p<id>`, `/table/t<id>`). The server pushes
 * `{push: {channel, pub: {data: <packet>}}}`, a packet holding BGA
 * notifications in `data`, and pings with `{}`, answered with `{}`.
 * Pure builders and readers, no I/O.
 */

import { asRecord, type RawNotif } from "./envelope";

export interface CentrifugoIdentity {
  userId: string;
  username: string;
  credentials: string;
}

export const connectFrame = (id: number, who: CentrifugoIdentity): string =>
  JSON.stringify({
    connect: {
      data: { user_id: who.userId, username: who.username, credentials: who.credentials },
      name: "js",
    },
    id,
  });

export const subscribeFrame = (id: number, channel: string): string =>
  JSON.stringify({ subscribe: { channel }, id });

export const PONG = "{}";

/** Every JSON frame in one socket message (unreadable lines are skipped). */
export function parseFrames(message: string): unknown[] {
  const out: unknown[] = [];
  for (const line of message.split("\n")) {
    const text = line.trim();
    if (!text) continue;
    try {
      out.push(JSON.parse(text));
    } catch {
      /* not JSON */
    }
  }
  return out;
}

/** A ping: the empty frame. */
export const isPing = (frame: unknown): boolean =>
  typeof frame === "object" && frame !== null && Object.keys(frame).length === 0;

/** The reply to a request by id ({id, connect | subscribe | error}). */
export function replyOf(
  frame: unknown,
): { id: number; error: unknown; body: Record<string, unknown> } | null {
  const rec = asRecord(frame);
  if (typeof rec.id !== "number") return null;
  return { id: rec.id, error: rec.error ?? null, body: rec };
}

export interface Push {
  channel: string;
  /** BGA's packet (`{packet_type, channel, id, data: notifs}`). */
  packet: Record<string, unknown>;
  notifs: RawNotif[];
}

/** A publication on a channel, with the BGA notifications it carries. */
export function pushOf(frame: unknown): Push | null {
  const push = asRecord(asRecord(frame).push);
  const channel = push.channel;
  const pub = asRecord(push.pub);
  if (typeof channel !== "string" || !push.pub) return null;
  const packet = asRecord(pub.data);
  const list = Array.isArray(packet.data) ? packet.data : [];
  const notifs: RawNotif[] = [];
  for (const raw of list) {
    const n = asRecord(raw);
    if (typeof n.type !== "string") continue;
    notifs.push({
      type: n.type,
      args: asRecord(n.args),
      uid: typeof n.uid === "string" ? n.uid : undefined,
    });
  }
  return { channel, packet, notifs };
}
