import type { ResistancePlayerView } from "@boardgames/core/games/the-resistance/types";
import { useCallback, useEffect, useRef, useState } from "react";
import { youLine } from "./board";
import { briefing, type Moment, momentsBetween } from "./moments";

/** The queue of announcements, fed by the live view; `current` is on the table now. */
export function useMoments(
  view: ResistancePlayerView,
  names: readonly string[],
  still: boolean,
): { current: Moment | null; dismiss: () => void } {
  const prev = useRef<ResistancePlayerView | null>(null);
  const [queue, setQueue] = useState<readonly Moment[]>([]);
  useEffect(() => {
    if (still) return;
    const before = prev.current;
    prev.current = view;
    if (before === view) return;
    const opening = before ? null : briefing(view, youLine(view));
    const fresh = before ? momentsBetween(before, view, names) : opening ? [opening] : [];
    if (fresh.length > 0) {
      setQueue((q) => [...q, ...fresh.filter((m) => !q.some((x) => x.key === m.key))]);
    }
  }, [view, names, still]);
  const current = still ? null : (queue[0] ?? null);
  const dismiss = useCallback(() => setQueue((q) => q.slice(1)), []);
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(dismiss, current.ms);
    return () => clearTimeout(t);
  }, [current, dismiss]);
  return { current, dismiss };
}
