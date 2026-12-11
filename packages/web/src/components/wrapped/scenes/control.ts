// What a scene may ask of the story player: hold the slide while the member
// is doing something on it (a guess), and let it go again.

import { createContext, useContext, useEffect, useRef } from "react";

export const SceneHoldContext = createContext<(holding: boolean) => void>(() => {});
/** True while the story is paused (the pause button, a held finger, a hidden tab). */
export const ScenePausedContext = createContext(false);

/**
 * Calls `fn` after `ms` of the story actually running: paused time doesn't
 * count, so a paused slide never moves on by itself. A new `restartKey`
 * starts the wait again (a guess the member is still moving).
 */
export function useSceneTimeout(
  active: boolean,
  ms: number,
  fn: () => void,
  restartKey?: unknown,
): void {
  const paused = useContext(ScenePausedContext);
  const call = useRef(fn);
  call.current = fn;
  const left = useRef(ms);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new key or activation restarts the wait
  useEffect(() => {
    left.current = ms;
  }, [active, ms, restartKey]);
  useEffect(() => {
    if (!active || paused) return;
    const started = performance.now();
    const t = window.setTimeout(() => call.current(), left.current);
    return () => {
      window.clearTimeout(t);
      left.current = Math.max(0, left.current - (performance.now() - started));
    };
  }, [active, paused, restartKey]);
}

/** Keeps the story on this slide while `holding` is true. */
export function useSceneHold(holding: boolean): void {
  const hold = useContext(SceneHoldContext);
  useEffect(() => {
    hold(holding);
    return () => hold(false);
  }, [hold, holding]);
}
