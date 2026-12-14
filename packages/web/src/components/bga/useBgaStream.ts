import type { BgaEvent } from "@boardgames/core/protocol";
import { BgaStreamEventSchema } from "@boardgames/core/protocol";
import { useEffect, useRef, useState } from "react";
import { streamBgaSession } from "../../lib/bga";
import { gameLog } from "../../lib/game-log";

/**
 * A bridge session's event stream: `onReset` on every (re)connect — the
 * server replays from its last checkpoint, so a game folds from scratch —
 * then `onEvent` per event. Returns whether the stream is up.
 */
export function useBgaStream(
  sessionId: string,
  onEvent: (event: BgaEvent) => void,
  onReset: () => void,
): boolean {
  const [connected, setConnected] = useState(false);
  // The latest handlers, so only a new session reconnects.
  const handlers = useRef({ onEvent, onReset });
  handlers.current = { onEvent, onReset };
  useEffect(() => {
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const connect = () => {
      if (closed) return;
      handlers.current.onReset();
      source = streamBgaSession(sessionId);
      source.onopen = () => setConnected(true);
      source.onmessage = (message) => {
        const parsed = BgaStreamEventSchema.safeParse(JSON.parse(message.data));
        if (!parsed.success) {
          gameLog("bga frame dropped (schema mismatch)");
          return;
        }
        if (parsed.data.type === "event") handlers.current.onEvent(parsed.data.event);
      };
      source.onerror = () => {
        setConnected(false);
        // The browser retries network drops itself, but a clean HTTP error
        // (e.g. a 404 while the session is being revived after a server
        // restart) closes the stream for good — reopen it ourselves.
        if (source && source.readyState === EventSource.CLOSED) {
          source.close();
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
    };
    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      source?.close();
    };
  }, [sessionId]);
  return connected;
}
