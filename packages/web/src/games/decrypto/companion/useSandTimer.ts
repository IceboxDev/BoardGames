import { useCallback, useEffect, useState } from "react";

/** The rulebook's sand timer: once one Encryptor has finished, the other has 30 seconds. */
export const SAND_MS = 30_000;

/** A visual 30-second countdown (no sound, no vibration). Lives in memory only. */
export function useSandTimer(durationMs = SAND_MS) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endsAt === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [endsAt]);

  const start = useCallback(() => {
    const t = Date.now();
    setNow(t);
    setEndsAt(t + durationMs);
  }, [durationMs]);
  const stop = useCallback(() => setEndsAt(null), []);

  return {
    running: endsAt !== null,
    remainingMs: endsAt === null ? durationMs : Math.max(0, endsAt - now),
    start,
    stop,
  };
}
