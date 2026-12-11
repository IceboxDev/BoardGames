// Scenes' access to Wrapped's sound. Only the story player turns sound on
// (`SoundOn`); a scene rendered anywhere else (the admin Cards editor) stays
// silent. Sounds a scene schedules are cancelled when it unmounts, so a slide
// left early doesn't keep playing.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  type Cue,
  duck,
  isMuted,
  type PlayOptions,
  play,
  setMuted,
  subscribeMuted,
  type Voice,
} from "./engine.ts";

export const SoundOn = createContext(false);

export type PlaySfx = (cue: Cue, opts?: PlayOptions) => void;

/** A `play` bound to this component: its sounds stop when it unmounts. */
export function useSfx(): PlaySfx {
  const on = useContext(SoundOn);
  const voices = useRef(new Set<Voice>());
  useEffect(() => {
    const live = voices.current;
    return () => {
      for (const v of live) v.stop();
      live.clear();
    };
  }, []);
  return useCallback(
    (cue: Cue, opts?: PlayOptions) => {
      if (!on) return;
      const v = play(cue, opts);
      if (v) voices.current.add(v);
    },
    [on],
  );
}

/** One sound cue on a scene's timeline: [cue, seconds after mount, options]. */
export type Beat = readonly [Cue, number, PlayOptions?];

/**
 * Plays a scene's beats once, on mount, at the times its pieces move. Pass
 * `duckAt` to dip the music under the scene's big reveal.
 */
export function useBeats(beats: readonly Beat[] | null, duckAt?: number): void {
  const sfx = useSfx();
  const on = useContext(SoundOn);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a scene's beats are its mount-time choreography
  useEffect(() => {
    if (!beats) return;
    for (const [cue, at, opts] of beats) sfx(cue, { ...opts, at });
    if (on && duckAt !== undefined) duck(1.8, duckAt);
  }, []);
}

/** The remembered mute switch: `[muted, toggle]`. */
export function useWrappedMuted(): readonly [boolean, () => void] {
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => true);
  const toggle = useCallback(() => setMuted(!isMuted()), []);
  return [muted, toggle] as const;
}

/**
 * Beats for `count` pieces landing one after another (`start + i * per`),
 * thinned to at most `max` so a pile of cubes clatters rather than buzzes.
 */
export function landingBeats(
  count: number,
  start: number,
  per: number,
  cue: Beat[0],
  { max = 14, volume = 0.6 }: { max?: number; volume?: number } = {},
): Beat[] {
  const every = Math.max(1, Math.ceil(count / max));
  const out: Beat[] = [];
  for (let i = 0; i < count; i += every) out.push([cue, start + i * per, { volume }]);
  return out;
}
