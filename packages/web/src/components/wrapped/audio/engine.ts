// Wrapped's sound: recorded CC0 effects (Kenney's casino, impact and
// interface packs) and a looping background tune, all in
// `assets/wrapped/audio/` (sources in CREDITS.md there). Plain WebAudio, no
// React: one music bus and one effects bus into a master gain that mutes.
//
// Files are only fetched once a story opens. Effects are decoded into
// buffers (a few kB each) and played with a little pitch and level jitter so
// a run of the same sound never repeats exactly; the tune is decoded once and
// looped gaplessly between its first and last audible samples.
//
// Without WebAudio (jsdom, old browsers) every call is a no-op.

import { audioContext } from "../../../lib/sound/synth.ts";

const files = import.meta.glob<string>("../../../assets/wrapped/audio/*.mp3", {
  eager: true,
  query: "?url",
  import: "default",
});
const fileUrl = (name: string) => files[`../../../assets/wrapped/audio/${name}.mp3`];

/** Every effect and its recorded variations (file names without `.mp3`). */
export const CUES = {
  cardDeal: ["card-deal-1", "card-deal-2", "card-deal-3", "card-deal-4"],
  cardFlip: ["card-flip-1", "card-flip-2"],
  cardSlide: ["card-slide-1", "card-slide-2", "card-slide-3"],
  diceShake: ["dice-shake-1", "dice-shake-2"],
  diceHit: ["dice-hit-1", "dice-hit-2", "dice-hit-3", "dice-hit-4"],
  chipClick: ["chip-click-1", "chip-click-2", "chip-click-3"],
  chipStack: ["chip-stack-1", "chip-stack-2", "chip-stack-3"],
  cubeDrop: ["cube-drop-1", "cube-drop-2", "cube-drop-3"],
  woodKnock: ["wood-knock-1", "wood-knock-2", "wood-knock-3"],
  boxLid: ["box-lid-1", "box-lid-2"],
  stamp: ["stamp-1", "stamp-2"],
  paper: ["paper-1", "paper-2"],
  tick: ["tick-1", "tick-2"],
  chime: ["chime-1"],
  toggle: ["toggle-1"],
} as const satisfies Record<string, readonly string[]>;
export type Cue = keyof typeof CUES;

/** The background tunes; `?tune=<name>` on the page picks one. */
export const TUNES = ["kings-feast", "minstrel-dance", "bossa"] as const;
const DEFAULT_TUNE: (typeof TUNES)[number] = "kings-feast";

/** Each cue's level against the others (the files are all normalised). */
const LEVEL: Partial<Record<Cue, number>> = {
  cardSlide: 0.35,
  tick: 0.5,
  chime: 0.55,
  toggle: 0.4,
  cubeDrop: 0.7,
  chipClick: 0.7,
};
const MUSIC_LEVEL = 0.32;
const SFX_LEVEL = 0.9;
const MAX_VOICES = 14;
const MUTE_KEY = "wrapped-sound-muted";

type Buses = { ac: AudioContext; master: GainNode; music: GainNode; sfx: GainNode };
let buses: Buses | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let voices = 0;
let music: { source: AudioBufferSourceNode; tune: string } | null = null;
let musicWanted = false;
let musicTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

// ── Mute (remembered per browser) ─────────────────────────────────────

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}
let muted = typeof window === "undefined" ? true : readMuted();

export function isMuted(): boolean {
  return muted;
}
export function subscribeMuted(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function setMuted(next: boolean): void {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? "1" : "0");
  } catch {
    // Storage blocked: the choice lasts this page only.
  }
  const b = bus();
  if (b) ramp(b.master.gain, next ? 0 : 1, 0.25);
  if (!next) startMusic();
  for (const fn of listeners) fn();
}

// ── Plumbing ───────────────────────────────────────────────────────────

function bus(): Buses | null {
  if (buses) return buses;
  const ac = audioContext();
  if (!ac) return null;
  const master = ac.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(ac.destination);
  const musicGain = ac.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(master);
  const sfx = ac.createGain();
  sfx.gain.value = SFX_LEVEL;
  sfx.connect(master);
  buses = { ac, master, music: musicGain, sfx };
  return buses;
}

function ramp(param: AudioParam, to: number, seconds: number, at = 0): void {
  const b = buses;
  if (!b) return;
  const t = b.ac.currentTime + at;
  param.cancelScheduledValues(t);
  param.setValueAtTime(param.value, t);
  param.linearRampToValueAtTime(to, t + seconds);
}

function load(name: string): Promise<AudioBuffer | null> {
  let p = buffers.get(name);
  if (!p) {
    const url = fileUrl(name);
    const b = bus();
    p =
      url && b
        ? fetch(url)
            .then((r) => r.arrayBuffer())
            .then((data) => b.ac.decodeAudioData(data))
            .catch(() => null)
        : Promise.resolve(null);
    buffers.set(name, p);
  }
  return p;
}

/**
 * Wake the audio inside a tap (iOS only lets a gesture start sound) and start
 * fetching the effects. Safe to call often.
 */
export function unlock(): void {
  const b = bus();
  if (!b) return;
  if (b.ac.state === "suspended") void b.ac.resume();
  // A one-sample silent buffer started inside the gesture unlocks iOS.
  const blip = b.ac.createBufferSource();
  blip.buffer = b.ac.createBuffer(1, 1, b.ac.sampleRate);
  blip.connect(b.ac.destination);
  blip.start();
  for (const names of Object.values(CUES)) for (const n of names) void load(n);
}

/** Any tap on the page unlocks audio (the story is opened by one). */
let armed = false;
export function armUnlock(): () => void {
  if (armed || typeof window === "undefined") return () => {};
  armed = true;
  const onTap = () => unlock();
  window.addEventListener("pointerdown", onTap, true);
  window.addEventListener("keydown", onTap, true);
  return () => {
    armed = false;
    window.removeEventListener("pointerdown", onTap, true);
    window.removeEventListener("keydown", onTap, true);
  };
}

// ── Effects ────────────────────────────────────────────────────────────

export type PlayOptions = {
  /** Seconds from now. */
  at?: number;
  /** 0–1 on top of the cue's own level. */
  volume?: number;
  /** Playback rate (pitch); jittered ±4 %. */
  rate?: number;
};

/** A scheduled sound; `stop()` silences it (a slide left early). */
export type Voice = { stop: () => void };

/** Plays one of the cue's recordings `at` seconds from now. */
export function play(cue: Cue, { at = 0, volume = 1, rate = 1 }: PlayOptions = {}): Voice | null {
  const b = bus();
  if (!b || muted) return null;
  const names = CUES[cue];
  const name = names[Math.floor(Math.random() * names.length)] as string;
  const due = b.ac.currentTime + Math.max(0, at);
  let source: AudioBufferSourceNode | null = null;
  let stopped = false;
  void load(name).then((buffer) => {
    // Too late (still decoding when it was due) or cancelled: skip it.
    if (!buffer || stopped || voices >= MAX_VOICES || b.ac.currentTime > due + 0.12) return;
    const s = b.ac.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const g = b.ac.createGain();
    g.gain.value = Math.min(1, (LEVEL[cue] ?? 1) * volume * (0.88 + Math.random() * 0.12));
    s.connect(g).connect(b.sfx);
    voices += 1;
    s.onended = () => {
      voices -= 1;
    };
    s.start(Math.max(due, b.ac.currentTime));
    source = s;
  });
  return {
    stop: () => {
      stopped = true;
      try {
        source?.stop();
      } catch {
        // Already ended.
      }
    },
  };
}

/** Dips the music under a big reveal for `seconds`. */
export function duck(seconds = 1.6, at = 0): void {
  const b = bus();
  if (!b || !music) return;
  ramp(b.music.gain, MUSIC_LEVEL * 0.45, 0.15, at);
  b.music.gain.linearRampToValueAtTime(MUSIC_LEVEL, b.ac.currentTime + at + seconds);
}

// ── Music ──────────────────────────────────────────────────────────────

function chosenTune(): string {
  try {
    const q = new URLSearchParams(window.location.search).get("tune");
    if (q && (TUNES as readonly string[]).includes(q)) return q;
  } catch {
    // No location (tests).
  }
  return DEFAULT_TUNE;
}

/** The first and last audible sample, so the loop has no gap. */
function loopPoints(buffer: AudioBuffer): { start: number; end: number } {
  const data = buffer.getChannelData(0);
  const quiet = 0.003;
  let a = 0;
  while (a < data.length && Math.abs(data[a] ?? 0) < quiet) a++;
  let z = data.length - 1;
  while (z > a && Math.abs(data[z] ?? 0) < quiet) z--;
  return { start: a / buffer.sampleRate, end: (z + 1) / buffer.sampleRate };
}

/** Fades the tune in (fetching it first time). */
export function startMusic(): void {
  musicWanted = true;
  if (musicTimer) clearTimeout(musicTimer);
  const b = bus();
  if (!b || muted) return;
  if (music) {
    ramp(b.music.gain, MUSIC_LEVEL, 1.2);
    return;
  }
  const tune = `tune-${chosenTune()}`;
  void load(tune).then((buffer) => {
    if (!buffer || !musicWanted || music) return;
    const s = b.ac.createBufferSource();
    s.buffer = buffer;
    const { start, end } = loopPoints(buffer);
    s.loop = true;
    s.loopStart = start;
    s.loopEnd = end;
    s.connect(b.music);
    s.start(0, start);
    music = { source: s, tune };
    b.music.gain.value = 0;
    ramp(b.music.gain, MUSIC_LEVEL, 2.2);
  });
}

/** Fades the tune out and stops it (the story closed). */
export function stopMusic(fade = 0.8): void {
  musicWanted = false;
  const b = buses;
  if (!b || !music) return;
  ramp(b.music.gain, 0, fade);
  const current = music;
  if (musicTimer) clearTimeout(musicTimer);
  musicTimer = setTimeout(
    () => {
      if (musicWanted) return;
      try {
        current.source.stop();
      } catch {
        // Already stopped.
      }
      if (music === current) music = null;
    },
    fade * 1000 + 50,
  );
}

/** The tab went to the background (or came back): everything pauses. */
export function setHidden(hidden: boolean): void {
  const b = buses;
  if (!b) return;
  if (hidden) void b.ac.suspend();
  else void b.ac.resume();
}
