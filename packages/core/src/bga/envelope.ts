/**
 * The envelope every BGA bridge event comes in, shared by each game's
 * adapter (7 Wonders, Connect 4). A bridge event is either a `gamedatas`
 * checkpoint (the whole table) or a batch of notifications; notifications
 * arrive twice — on the WebSocket tee and in the notifqueue — so each carries
 * BGA's `uid` for a game to dedupe on where re-applying would double count.
 *
 * Envelope shapes: notifqueue `{data:[{type,args,uid}]}` and Centrifugo push
 * `{push:{pub:{data:{data:[...]}}}}`. Runs client-side and in the server's
 * record hook; nothing here knows any game.
 */

export interface RawNotif {
  type: string;
  args: Record<string, unknown>;
  uid?: string;
}

export interface BgaBridgeEvent {
  kind: "gamedatas" | "notif";
  payload: unknown;
  /** When it was captured (epoch ms): BGA's clocks count from it. */
  ts?: number;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** A number from a number or a numeric string (BGA sends both), else null. */
export function num(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Pull game notifs out of either envelope shape a bridge event may carry. */
export function extractNotifs(payload: unknown): RawNotif[] {
  const p = asRecord(payload);
  const data = asRecord(p.data);
  const out: RawNotif[] = [];

  const collect = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const n of list) {
      const rec = asRecord(n);
      if (typeof rec.type === "string") {
        out.push({
          type: rec.type,
          args: asRecord(rec.args),
          uid: typeof rec.uid === "string" ? rec.uid : undefined,
        });
      }
    }
  };

  // notifqueue: { packet_type, channel, data: [ {type,args,uid} ] }
  collect(data.data);

  // Centrifugo WebSocket push: { push: { pub: { data: { data: [...] } } } }
  const pub = asRecord(asRecord(data.push).pub);
  const pubData = asRecord(pub.data);
  collect(pubData.data);

  return out;
}
