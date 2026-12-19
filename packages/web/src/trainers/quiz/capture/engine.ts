// Quiz Capture's phone engine: microphones → Gemini Live transcripts → question detection (server) →
// slots, confirmed from the audio itself; the music round's recording, cut and reveal. Ported from the
// pub-tested spike (2026-11-23/30); every watchdog below exists because of something that went wrong at
// the pub (see the comments). Plain TypeScript: React only renders `snapshot()`.
import type {
  CaptureRound,
  CaptureSlot,
  MusicAnswer,
  PictureRound,
  QuizQuestionsResponse,
} from "@boardgames/core/protocol";
import { captureApi } from "./api";
import { appendAudio, audioPieceCount } from "./audio-archive";
import {
  appendChunk,
  deleteChunks,
  latestMusic,
  loadChunks,
  musicKey,
  parseMusicKey,
  type StoredMusic,
  saveMusic,
  unfinishedMusic,
} from "./music-store";
import { uploadRecording, withUpload } from "./upload";
import { blobToBase64, halve, tailOfRing, wavBlob, wavFromParts } from "./wav";

export type CaptureMode = "quiz" | "music";
export interface Slot extends CaptureSlot {
  at: number;
  bars?: number[];
  liveBars?: number[];
  answer?: MusicAnswer & { confirmed?: boolean };
}
export interface Round {
  n: number;
  start: number;
  slots: (Slot | null)[];
  done: boolean;
  /** The round's category: heard from the host, or guessed from the questions at the end. */
  category?: string | null;
  categorySource?: "host" | "questions" | null;
  /** Which check named it: once the audio check has, the live check no longer overrides it. */
  categoryBy?: "live" | "audio";
}
export type MusicPhase =
  | "idle"
  | "saving"
  | "cutting"
  | "ready"
  | "revealing"
  | "revealed"
  | "saved"
  | "failed";
export interface Snapshot {
  mode: CaptureMode;
  slotsPerRound: number;
  view: Round;
  roundNo: number;
  paused: boolean;
  listening: boolean;
  starting: boolean;
  mics: string;
  warn: string | null;
  missing: string[];
  level: boolean;
  /** Each microphone that should be on: open + its Live session ready, and whether it hears sound now. */
  micList: { label: "glasses" | "phone"; live: boolean; loud: boolean }[];
  finishedShown: boolean;
  music: {
    phase: MusicPhase;
    text: string;
    unsure: number;
    memory: number;
    /** What the host asks for each clip, heard in the recording ("name the film…"); null: not heard. */
    task: string | null;
    round: number | null;
    run: string | null;
    /** A music round saved piece by piece but never finished (page closed, reloaded or crashed). */
    recover: { key: string; minutes: number } | null;
  };
  /** A picture round, photographed after answering: its analysis replaces the slots until dismissed. */
  pictures: {
    phase: "idle" | "working" | "done" | "failed";
    text: string;
    result: PictureRound | null;
    /** Tonight's picture round is saved (or skipped): it never comes back tonight. */
    doneTonight: boolean;
  };
  /** The picture round is the round after round `pictureAfter`: between rounds, its own screen. */
  pictureAfter: number;
  pictureScreen: boolean;
  /** The finished round before the picture round is on screen; the footer opens the picture round. */
  pictureNext: boolean;
  /** Quiz screen: the round about to start is the music round (the round after round `musicAfter`). */
  musicNext: boolean;
  log: string[];
}

const RING_S = { quiz: 240, music: 1500 } as const;
const WINDOW_MS = { quiz: 180_000, music: 120_000 } as const;
const LIVE_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=";
const LIVE_MODEL = "models/gemini-3.5-transcribe-live";
const WORKLET = `class Tap extends AudioWorkletProcessor { process(i) { const c = i[0] && i[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; } } registerProcessor("tap", Tap);`;
const GLASSES = /bluetooth|rb meta|glasses/i;
const PHONE = /speakerphone|built-?in/i;

/** The night a round belongs to: the local date 6 hours earlier, so 1 am still counts as the evening. */
export function nightOf(ms: number): string {
  const d = new Date(ms - 6 * 3600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const sameQuestionWords = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 3);
function sameText(a: string, b: string): boolean {
  const A = new Set(sameQuestionWords(a));
  const B = sameQuestionWords(b);
  const hit = B.filter((w) => A.has(w)).length;
  return hit >= Math.max(3, 0.6 * Math.min(A.size, B.length));
}

interface LiveSocket extends WebSocket {
  ready?: boolean;
}
interface Track {
  key: "a" | "b";
  label: "glasses" | "phone";
  stream: MediaStream;
  ctx: AudioContext;
  node: AudioWorkletNode;
  ring: Int16Array;
  written: number;
  pending: Int16Array[];
  pendingLen: number;
  heard: { at: number; text: string }[];
  ws: LiveSocket | null;
  level: number;
  recording: boolean;
  reconnecting: boolean;
}

export class CaptureEngine {
  private readonly key: string;
  private readonly N: number;
  private round: Round;
  private shownPrev: Round | null = null;
  private tracks: Track[] = [];
  private missing: string[] = [];
  private paused = false;
  private starting = false;
  private started = false;
  private wakeLock: WakeLockSentinel | null = null;
  private readonly logLines: string[] = [];
  private listeners = new Set<() => void>();
  private snap: Snapshot;
  private timers: ReturnType<typeof setInterval>[] = [];
  private detectTimer: ReturnType<typeof setTimeout> | null = null;
  private detecting = false;
  private detectAgain = false;
  private passing = false;
  private lastPassAt = 0;
  private quietSince = 0;
  private reopening = false;
  private lastReopen = 0;
  private silentWarning = false;
  private stallLast = new Map<Track, { w: number; at: number }>();
  private stallStrikes = 0;
  private music: Snapshot["music"] = {
    phase: "idle",
    text: "",
    unsure: 0,
    memory: 0,
    task: null,
    round: null,
    run: null,
    recover: null,
  };
  private disposed = false;
  private pictures: Snapshot["pictures"] = {
    phase: "idle",
    text: "",
    result: null,
    doneTonight: false,
  };
  // Music: the round's recording is appended to IndexedDB every 15 s (see music-store.ts).
  private musicRecKey: string | null = null;
  private chunkSeq = 0;
  private chunkTrack: Track | null = null;
  private savedUpTo = 0;
  private flushing: Promise<void> = Promise.resolve();
  private uploadIds = new Map<string, string>();
  private hiddenAt = 0;
  private readonly onVisibility = () => this.visibilityChanged();
  private readonly onDeviceChange = () => {
    if (!this.paused) void this.addGlassesIfNew();
  };

  constructor(
    readonly mode: CaptureMode,
    slotsPerRound: number,
    readonly pictureAfter = 3,
    /** The question rounds before the music round (6 at our pub): round musicAfter + 1 is the music round. */
    readonly musicAfter = 6,
  ) {
    this.N = slotsPerRound;
    this.key = `quiz-capture-${mode}`;
    // A music round is numbered in the night's sequence (round 7 after six question rounds).
    const firstRound = mode === "music" ? musicAfter + 1 : 1;
    this.round = { n: firstRound, start: Date.now(), slots: Array(this.N).fill(null), done: false };
    try {
      let saved = JSON.parse(localStorage.getItem(`${this.key}-round`) ?? "null") as Round | null;
      // A new night starts clean: last week's round number, pause and "running" flag stay with last week
      // (2026-12-14: the phone would have opened at round 7, the number after last week's last round).
      if (saved && nightOf(saved.start) !== nightOf(Date.now())) {
        saved = null;
        for (const k of ["round", "paused", "running"]) localStorage.removeItem(`${this.key}-${k}`);
      }
      const lastAt =
        saved?.slots?.length === this.N
          ? Math.max(0, ...saved.slots.filter(Boolean).map((x) => (x as Slot).at))
          : 0;
      // Resume a round touched in the last 10 minutes (a reload keeps what is on screen).
      if (saved && lastAt && Date.now() - lastAt < 10 * 60_000)
        this.round = { ...saved, done: false };
      else if (saved && !(mode === "music" && saved.done))
        this.round.n = Math.max(firstRound, saved.done ? saved.n + 1 : saved.n);
      this.paused = Boolean(localStorage.getItem(`${this.key}-paused`));
    } catch {
      /* private mode: start fresh */
    }
    this.snap = this.build();
    document.addEventListener("visibilitychange", this.onVisibility);
    this.timers.push(setInterval(() => this.silenceWatch(), 2000));
    this.timers.push(setInterval(() => this.stallWatch(), 2000));
    // A socket that is neither open nor connecting gets reconnected.
    this.timers.push(
      setInterval(() => {
        for (const t of this.tracks)
          if (t.recording && (!t.ws || t.ws.readyState >= 2)) void this.reconnect(t);
      }, 5000),
    );
    this.timers.push(setInterval(() => this.emit(), 1000));
    if (this.mode === "quiz") void this.checkPicturesTonight();
    if (this.mode === "quiz") this.timers.push(setInterval(() => void this.flushAudio(), 15000));
    if (this.mode === "music") {
      this.timers.push(setInterval(() => void this.flushMusicChunk(), 15000));
      void this.checkRecoverable();
    }
  }

  // ── React glue ──
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  snapshot = () => this.snap;
  private build(): Snapshot {
    const view = this.shownPrev ?? this.round;
    const down = this.tracks
      .filter((t) => !(t.ws?.readyState === 1 && t.ws.ready))
      .map((t) => t.label);
    return {
      mode: this.mode,
      slotsPerRound: this.N,
      view: { ...view, slots: view.slots.map((s) => (s ? { ...s } : null)) },
      roundNo: this.round.n,
      paused: this.paused,
      listening: this.tracks.length > 0,
      starting: this.starting,
      mics: this.tracks.map((t) => t.label).join(" + "),
      warn: this.silentWarning
        ? "mics silent · keep this screen in front"
        : down.length
          ? `reconnecting ${down.join(" + ")}…`
          : null,
      missing: [...this.missing],
      level: this.tracks.some((t) => t.level > 0.02),
      micList: [
        ...this.tracks.map((t) => ({
          label: t.label,
          live: t.ws?.readyState === 1 && Boolean(t.ws.ready),
          loud: t.level > 0.02,
        })),
        ...this.missing.map((m) => ({
          label: (m === "glasses" ? "glasses" : "phone") as "glasses" | "phone",
          live: false,
          loud: false,
        })),
      ].sort((a, b) => (a.label === b.label ? 0 : a.label === "glasses" ? -1 : 1)),
      finishedShown: Boolean(this.shownPrev),
      music: { ...this.music },
      pictures: { ...this.pictures },
      pictureAfter: this.pictureAfter,
      // Round 3 stays on screen once it's over, like every round; the picture round opens from the footer
      // ("Round 3 saved · ▶ Picture round", owner 2026-12-14). After a reload it opens by itself.
      pictureScreen:
        this.mode === "quiz" &&
        this.tracks.length === 0 &&
        (Boolean(this.pictures.result) ||
          this.pictures.phase === "working" ||
          (this.picturesDue() && !this.shownPrev)),
      pictureNext:
        this.mode === "quiz" &&
        this.tracks.length === 0 &&
        this.picturesDue() &&
        Boolean(this.shownPrev),
      musicNext:
        this.mode === "quiz" &&
        this.tracks.length === 0 &&
        this.round.n === this.musicAfter + 1 &&
        !this.round.slots.some(Boolean),
      log: [...this.logLines],
    };
  }
  private emit(): void {
    if (this.disposed) return;
    // The finished round stays on screen while the mic is muted between rounds; it goes when the next
    // round fills its first slot (or a minute after Listen, if nothing has been asked yet).
    if (
      this.shownPrev &&
      (this.round.slots.some(Boolean) || (!this.paused && Date.now() - this.round.start > 60000))
    )
      this.shownPrev = null;
    try {
      localStorage.setItem(`${this.key}-round`, JSON.stringify(this.round));
    } catch {
      /* storage full or blocked */
    }
    this.snap = this.build();
    for (const fn of this.listeners) fn();
  }
  /** A line for the on-screen log and the server log. It carries the phone's own time: on 2026-11-30 the
   *  lines reached the server in bursts (the phone's network stalled), so the server's time was useless. */
  note(m: string): void {
    const line = `${new Date().toTimeString().slice(0, 8)} ${m}`;
    this.logLines.push(line);
    if (this.logLines.length > 200) this.logLines.shift();
    captureApi.note(line).catch(() => {});
  }

  // ── Microphones and Gemini Live ──
  private async openTrack(
    key: "a" | "b",
    deviceId: string,
    label: "glasses" | "phone",
  ): Promise<Track> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: deviceId },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
    const ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule(
      URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" })),
    );
    const node = new AudioWorkletNode(ctx, "tap");
    const t: Track = {
      key,
      label,
      stream,
      ctx,
      node,
      ring: new Int16Array(16000 * RING_S[this.mode]),
      written: 0,
      pending: [],
      pendingLen: 0,
      heard: [],
      ws: null,
      level: 0,
      recording: true,
      reconnecting: false,
    };
    node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
      const block = ev.data;
      let peak = 0;
      const pcm = new Int16Array(block.length);
      for (let i = 0; i < block.length; i++) {
        const v = Math.max(-1, Math.min(1, block[i] ?? 0));
        pcm[i] = v * 0x7fff;
        peak = Math.max(peak, Math.abs(v));
      }
      t.level = Math.max(peak, t.level * 0.9);
      for (let i = 0; i < pcm.length; i++) t.ring[(t.written + i) % t.ring.length] = pcm[i] ?? 0;
      t.written += pcm.length;
      t.pending.push(pcm);
      t.pendingLen += pcm.length;
      if (t.pendingLen >= 1600 && t.ws?.readyState === 1 && t.ws.ready) {
        const all = new Int16Array(t.pendingLen);
        let o = 0;
        for (const p of t.pending) {
          all.set(p, o);
          o += p.length;
        }
        t.pending = [];
        t.pendingLen = 0;
        const bytes = new Uint8Array(all.buffer);
        let bin = "";
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] ?? 0);
        t.ws.send(
          JSON.stringify({
            realtimeInput: { audio: { data: btoa(bin), mimeType: "audio/pcm;rate=16000" } },
          }),
        );
      } else if (t.pendingLen > 16000 * 20) {
        t.pending = [];
        t.pendingLen = 0;
      }
    };
    ctx.createMediaStreamSource(stream).connect(node);
    t.ws = await this.openLive(t);
    return t;
  }

  private async openLive(t: Track): Promise<LiveSocket> {
    const { token } = await captureApi.token();
    const ws: LiveSocket = new WebSocket(LIVE_URL + encodeURIComponent(token));
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          setup: {
            model: LIVE_MODEL,
            inputAudioTranscription: { languageCodes: ["en-GB", "en-US"] },
          },
        }),
      );
    ws.onmessage = async (ev: MessageEvent<string | Blob>) => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : await ev.data.text()) as {
        setupComplete?: unknown;
        serverContent?: { inputTranscription?: { text?: string } };
      };
      if (msg.setupComplete) {
        ws.ready = true;
        this.note(`${t.key} live ready`);
        this.emit();
        return;
      }
      const text = msg.serverContent?.inputTranscription?.text?.trim();
      if (text) {
        t.heard.push({ at: Date.now(), text });
        this.scheduleDetect();
      }
    };
    ws.onclose = (ev) => {
      this.note(`${t.key} live closed ${ev.code} ${ev.reason || ""}`);
      if (t.recording && t.ws === ws) void this.reconnect(t);
    };
    return ws;
  }

  /** Keep trying until the live session is back (a network blip, a session cap): it dropped 1006 three times in one evening. */
  private async reconnect(t: Track): Promise<void> {
    if (t.reconnecting) return;
    t.reconnecting = true;
    for (let attempt = 1; t.recording && !this.disposed; attempt++) {
      await new Promise((r) => setTimeout(r, Math.min(10000, 500 * attempt)));
      try {
        t.ws = await this.openLive(t);
        this.note(`${t.key} reconnected (try ${attempt})`);
        break;
      } catch (e) {
        this.note(`${t.key} reconnect try ${attempt} failed: ${(e as Error).message}`);
      }
    }
    t.reconnecting = false;
  }

  private closeTracks(): void {
    if (this.mode === "music") void this.flushMusicChunk();
    else void this.flushAudio();
    for (const t of this.tracks) {
      t.recording = false;
      try {
        t.ws?.close();
      } catch {
        /* already closed */
      }
      for (const x of t.stream.getTracks()) x.stop();
      void t.ctx.close();
    }
    this.tracks = [];
  }

  private anyLoud(seconds = 1): boolean {
    return this.tracks.some((t) => {
      const n = Math.min(t.written, 16000 * seconds);
      if (n < 8000) return true;
      let s = 0;
      for (let i = 1; i <= n; i++) {
        const v = (t.ring[(t.written - i + t.ring.length) % t.ring.length] ?? 0) / 32768;
        s += v * v;
      }
      return Math.sqrt(s / n) > 0.003;
    });
  }

  // Silence watchdog: in a pub a live mic is never near-silent for 12 s. When it is, Android has handed the
  // audio route elsewhere (2026-11-23: Bluetooth SCO "active external", both inputs ~0.0001): reopen them.
  private silenceWatch(): void {
    if (this.paused || !this.tracks.length || this.reopening || document.hidden) {
      this.quietSince = 0;
      return;
    }
    if (this.anyLoud(1)) {
      this.quietSince = 0;
      this.silentWarning = false;
      return;
    }
    this.quietSince ||= Date.now();
    if (Date.now() - this.quietSince < 12000) return;
    this.note("mics silent for 12 s: reopening them");
    void this.reopenAll();
  }
  // Stall watchdog: audio must keep pace with the clock. Android can leave the AudioContext "running" but
  // not processing after the page was in the background (music round 2026-11-23: 370 s missing).
  private stallWatch(): void {
    if (this.paused || !this.tracks.length || this.reopening) {
      this.stallLast.clear();
      return;
    }
    const now = Date.now();
    let behind = false;
    for (const t of this.tracks) {
      const prev = this.stallLast.get(t);
      if (prev) {
        const got = (t.written - prev.w) / 16;
        const want = now - prev.at;
        if (want > 1500 && got < want * 0.5) behind = true;
      }
      this.stallLast.set(t, { w: t.written, at: now });
    }
    if (!behind) {
      this.stallStrikes = 0;
      return;
    }
    this.stallStrikes++;
    this.note(`audio stalled (strike ${this.stallStrikes}): resuming the audio engine`);
    for (const t of this.tracks) void t.ctx.resume().catch(() => {});
    if (this.stallStrikes >= 3) {
      this.stallStrikes = 0;
      this.lastReopen = 0;
      this.note("audio still stalled: reopening the mic");
      void this.reopenAll();
    }
  }
  private async reopenAll(): Promise<void> {
    if (this.reopening || this.paused || document.hidden) return;
    if (Date.now() - this.lastReopen < 30000) {
      if (!this.silentWarning) {
        this.silentWarning = true;
        this.note("mics still silent after reopening — screen must stay in front");
        try {
          navigator.vibrate?.([200, 100, 200]);
        } catch {
          /* no vibration */
        }
        this.emit();
      }
      return;
    }
    this.lastReopen = Date.now();
    this.reopening = true;
    this.quietSince = 0;
    const keep = this.round.start;
    this.closeTracks();
    await new Promise((r) => setTimeout(r, 800));
    if (this.paused) {
      this.reopening = false;
      return;
    }
    await this.start();
    this.round.start = keep;
    this.reopening = false;
    this.emit();
  }
  // Android feeds a background Chrome pure zeros ("silenced", round 6 lost 4 questions): log it, and check
  // the mics when the screen is back.
  private visibilityChanged(): void {
    if (!document.hidden) {
      for (const t of this.tracks) void t.ctx.resume().catch(() => {});
      if (this.wakeLock?.released !== false) void this.requestWakeLock();
    }
    if (this.paused || !this.tracks.length) return;
    if (document.hidden) {
      this.hiddenAt = Date.now();
      this.note("screen left the foreground — Android silences the mics until it is back");
    } else {
      const away = this.hiddenAt ? Math.round((Date.now() - this.hiddenAt) / 1000) : null;
      this.hiddenAt = 0;
      this.note(
        `screen back in front${away == null ? "" : ` after ${away} s (that stretch is silent)`}`,
      );
      setTimeout(() => {
        if (!this.paused && this.tracks.length && !this.anyLoud(2)) {
          this.lastReopen = 0;
          this.note("still silent after coming back: reopening");
          void this.reopenAll();
        }
      }, 3000);
    }
  }
  private async requestWakeLock(): Promise<void> {
    try {
      this.wakeLock = (await navigator.wakeLock?.request("screen")) ?? null;
    } catch {
      /* not granted */
    }
  }

  // ── Start / pause / listen ──
  async start(): Promise<void> {
    if (this.tracks.length || this.starting) return;
    this.starting = true;
    this.emit();
    try {
      // Device labels need permission. Only when they are missing, open a primer — and keep it open until the
      // real mics run: stopping it first toggles Bluetooth SCO off/on, which left both inputs silent for 3 min.
      let inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === "audioinput",
      );
      let primer: MediaStream | null = null;
      if (!inputs.some((d) => d.label)) {
        primer = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === "audioinput",
        );
      }
      const bt = inputs.find((d) => GLASSES.test(d.label));
      const phone =
        inputs.find((d) => PHONE.test(d.label)) ??
        inputs.find((d) => d !== bt && d.deviceId !== "default");
      this.missing = [];
      // Music: the phone mic only (the glasses' 8 kHz hands-free audio is no use for lyrics).
      const wanted: ["a" | "b", MediaDeviceInfo | undefined, "glasses" | "phone"][] =
        this.mode === "music"
          ? phone
            ? [["b", phone, "phone"]]
            : [["a", bt, "glasses"]]
          : [
              ["a", bt, "glasses"],
              ["b", phone, "phone"],
            ];
      for (const [key, dev, label] of wanted) {
        if (!dev) {
          this.missing.push(label);
          continue;
        }
        try {
          this.tracks.push(await this.openTrack(key, dev.deviceId, label));
        } catch (e) {
          this.missing.push(label);
          this.note(`${label} mic failed: ${(e as Error).name} ${(e as Error).message}`);
        }
      }
      for (const x of primer?.getTracks() ?? []) x.stop();
      if (this.paused) {
        this.closeTracks();
        return;
      }
      if (!this.tracks.length) throw new Error(`no microphone opened (${this.missing.join(", ")})`);
      // A silent start is reopened at once.
      setTimeout(() => {
        if (!this.paused && !document.hidden && this.tracks.length && !this.anyLoud(4)) {
          this.note("mics silent right after start: reopening");
          void this.reopenAll();
        }
      }, 6000);
      localStorage.setItem(`${this.key}-running`, String(Date.now()));
      if (this.mode === "music" && !this.musicRecKey) {
        const key = musicKey(nightOf(this.round.start), this.round.n);
        // After a reload mid-round the same round goes on: append after the pieces already saved.
        this.chunkSeq = (await loadChunks(key).catch(() => [])).length;
        this.musicRecKey = key;
        if (this.music.recover?.key === key) this.music = { ...this.music, recover: null };
        if (this.chunkSeq)
          this.note(`music: continuing round ${this.round.n} after ${this.chunkSeq} saved pieces`);
      }
      await this.requestWakeLock();
      if (!this.started) {
        this.started = true;
        navigator.mediaDevices.addEventListener("devicechange", this.onDeviceChange);
        this.timers.push(
          setInterval(() => this.everyFewSeconds(), this.mode === "music" ? 3000 : 45000),
        );
      }
    } catch (e) {
      this.note(`listen failed: ${(e as Error).message}`);
      throw e;
    } finally {
      this.starting = false;
      this.emit();
    }
  }
  private everyFewSeconds(): void {
    if (this.round.done) return;
    if (this.mode === "quiz") {
      if (Date.now() - this.round.start > 20000) void this.audioPass("rolling");
      return;
    }
    let changed = false;
    this.round.slots.forEach((s, i) => {
      if (s && !s.bars) {
        s.liveBars = this.liveBarsFor(i);
        changed = true;
      }
    });
    if (changed) this.emit();
    // No auto-end: the host plays the set twice, so "song 12 was heard" is the middle of the round, not its
    // end (the old 75-s rule would have cut 2026-12-07's round in half had detection worked). You end it.
    if (Date.now() - this.lastListenAt > 30000) void this.listenForSongs();
  }
  // Music: song starts found in the AUDIO every 30 s — the live transcript is nearly empty over music.
  private songStarts: number[] = [];
  private lastListenAt = 0;
  private listeningForSongs = false;
  clipsHeard = 0;
  private async listenForSongs(): Promise<void> {
    const t = this.tracks[0];
    if (!t || this.listeningForSongs || this.round.done) return;
    this.listeningForSongs = true;
    this.lastListenAt = Date.now();
    const seconds = Math.min(45, t.written / 16000);
    const sentAt = Date.now();
    const forRound = this.round;
    try {
      if (seconds < 5) return;
      const wav = await blobToBase64(
        wavBlob(halve(tailOfRing(t.ring, t.written, seconds * 16000)), 8000),
      );
      const r = await captureApi.musicListen({ round: forRound.n, wav, seconds });
      if (forRound !== this.round) return;
      // The host's opening words: the round's title and what to name for each clip ("the film each song
      // is from"). Kept with the round, so the reveal answers that question even after a reload.
      if (r.category && !forRound.category) {
        forRound.category = r.category;
        forRound.categorySource = "host";
        this.note(`category heard: ${r.category}`);
      }
      if (r.task && !this.music.task) {
        this.music = { ...this.music, task: r.task };
        try {
          localStorage.setItem(
            `${this.key}-task`,
            JSON.stringify({ night: nightOf(forRound.start), round: forRound.n, task: r.task }),
          );
        } catch {
          /* storage blocked */
        }
        this.note(`task heard: ${r.task}`);
      }
      for (const s of r.starts) {
        const at = sentAt - (seconds - s.at) * 1000;
        if (!this.songStarts.some((x) => Math.abs(x - at) < 12000)) this.songStarts.push(at);
      }
      this.songStarts.sort((a, b) => a - b);
      this.clipsHeard = this.songStarts.length;
      // The first N clips are the songs (the second playthrough repeats them).
      this.songStarts.slice(0, this.N).forEach((at, i) => {
        const cur = forRound.slots[i];
        if (!cur || cur.src === "live")
          forRound.slots[i] = { text: `Song ${i + 1}`, src: "audio", at };
      });
      this.emit();
    } catch (e) {
      this.note(`song detection: ${(e as Error).message}`);
    } finally {
      this.listeningForSongs = false;
    }
  }

  pause(reason = "paused by hand"): void {
    this.paused = true;
    localStorage.setItem(`${this.key}-paused`, "1");
    localStorage.removeItem(`${this.key}-running`);
    this.closeTracks();
    this.missing = [];
    void this.wakeLock?.release().catch(() => {});
    this.note(reason);
    this.emit();
  }
  async listen(): Promise<void> {
    // Listening means the next round has begun: an open picture-round grid is done with.
    if (this.pictures.result) this.closePictures();
    this.paused = false;
    localStorage.removeItem(`${this.key}-paused`);
    // A finished music round stays on screen until the next Listen starts the next round.
    if (this.round.done) {
      this.round = {
        n: this.round.n + 1,
        start: Date.now(),
        slots: Array(this.N).fill(null),
        done: false,
      };
      this.shownPrev = null;
      this.musicRecKey = null;
      this.music = {
        phase: "idle",
        text: "",
        unsure: 0,
        memory: 0,
        task: null,
        round: null,
        run: null,
        recover: this.music.recover,
      };
    }
    // A fresh round's clock starts now, so talk from before the round never counts, and the last round
    // leaves the screen (owner, 2026-12-14: Listen for round 2 clears round 1).
    if (!this.round.slots.some(Boolean)) {
      this.round.start = Date.now();
      this.shownPrev = null;
    }
    this.note(`listening (${this.mode} round ${this.round.n})`);
    await this.start();
  }
  /** After a reload during a quiz: resume by itself when the mic permission is still granted. */
  async resumeIfRunning(): Promise<boolean> {
    if (this.paused) return false;
    const was = Number(localStorage.getItem(`${this.key}-running`) ?? 0);
    if (!was || Date.now() - was > 3 * 3600_000) return false;
    try {
      const p = await navigator.permissions.query({ name: "microphone" as PermissionName });
      if (p.state !== "granted") return false;
    } catch {
      return false;
    }
    this.note("page reloaded during the quiz: resuming by itself");
    await this.listen();
    return true;
  }

  async retryMissing(): Promise<void> {
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === "audioinput",
    );
    for (const label of [...this.missing]) {
      const dev =
        label === "glasses"
          ? inputs.find((d) => GLASSES.test(d.label))
          : inputs.find((d) => PHONE.test(d.label));
      if (!dev) continue;
      try {
        const t = await this.openTrack(
          label === "glasses" ? "a" : "b",
          dev.deviceId,
          label === "glasses" ? "glasses" : "phone",
        );
        if (label === "glasses") this.tracks.unshift(t);
        else this.tracks.push(t);
        this.missing = this.missing.filter((m) => m !== label);
        this.note(`${label} mic opened on retry`);
      } catch (e) {
        this.note(`${label} retry failed: ${(e as Error).message}`);
      }
    }
    this.emit();
  }
  private adding = false;
  /** The glasses connected after the start: add them as track A. */
  private async addGlassesIfNew(): Promise<void> {
    if (
      this.mode === "music" ||
      this.adding ||
      this.tracks.some((t) => t.key === "a") ||
      !this.tracks.length
    )
      return;
    this.adding = true;
    try {
      const bt = (await navigator.mediaDevices.enumerateDevices()).find(
        (d) => d.kind === "audioinput" && GLASSES.test(d.label),
      );
      if (bt) {
        this.tracks.unshift(await this.openTrack("a", bt.deviceId, "glasses"));
        this.missing = this.missing.filter((m) => m !== "glasses");
        this.note("glasses added");
      }
    } catch (e) {
      this.note(`glasses ${(e as Error).message}`);
    }
    this.adding = false;
    this.emit();
  }

  // ── Detection ──
  private scheduleDetect(): void {
    if (this.detectTimer) clearTimeout(this.detectTimer);
    this.detectTimer = setTimeout(() => void this.detect(), 1200);
  }
  /** The last few minutes of a mic (the questions on screen travel as `known`), so a request stays small. */
  private transcriptOf(t: Track | undefined): string {
    if (!t) return "";
    const from = Math.max(this.round.start, Date.now() - WINDOW_MS[this.mode]);
    return t.heard
      .filter((h) => h.at >= from)
      .map((h) => `[${Math.round((h.at - this.round.start) / 1000)}s] ${h.text}`)
      .join("\n");
  }
  private known() {
    return this.round.slots.flatMap((s, i) => (s ? [{ n: i + 1, text: s.text }] : []));
  }
  private async detect(): Promise<void> {
    if (this.round.done) return;
    if (this.detecting) {
      this.detectAgain = true;
      return;
    }
    this.detecting = true;
    const forRound = this.round;
    try {
      const r = await captureApi.detect({
        mode: this.mode,
        round: forRound.n,
        n: this.N,
        a: this.transcriptOf(
          this.tracks.find((t) => (this.mode === "music" ? true : t.key === "a")),
        ),
        b: this.mode === "music" ? "" : this.transcriptOf(this.tracks.find((t) => t.key === "b")),
        known: this.known(),
      });
      this.applyQuestions(r, "live", 0, forRound);
    } catch (e) {
      this.note(
        `detect ${(e as Error).name === "TimeoutError" ? "timed out" : (e as Error).message}`,
      );
    } finally {
      this.detecting = false;
    }
    if (this.detectAgain) {
      this.detectAgain = false;
      void this.detect();
    }
  }

  // Confirmation from the audio itself — up to 3 minutes back, at 8 kHz (half the mobile data).
  async audioPass(reason: string): Promise<void> {
    if (this.mode === "music" || this.passing || this.tracks.length === 0 || this.round.done)
      return;
    const lastHeard = Math.max(0, ...this.tracks.map((t) => t.heard.at(-1)?.at ?? 0));
    if (reason === "rolling" && lastHeard <= this.lastPassAt) return;
    this.passing = true;
    this.lastPassAt = Date.now();
    const sinceStart = (Date.now() - this.round.start) / 1000 + 2;
    const unconfirmed = this.round.slots
      .filter((x): x is Slot => Boolean(x) && x?.src !== "audio")
      .map((x) => x.at);
    const back = unconfirmed.length ? (Date.now() - Math.min(...unconfirmed)) / 1000 + 45 : 90;
    const seconds = Math.min(180, sinceStart, Math.max(90, back));
    this.note(`audio pass (${reason}, ${Math.round(seconds)} s)`);
    const forRound = this.round;
    try {
      const tracks = await Promise.all(
        this.tracks.map(async (t) => ({
          key: t.key,
          wav: await blobToBase64(
            wavBlob(halve(tailOfRing(t.ring, t.written, seconds * 16000)), 8000),
          ),
        })),
      );
      // The audio check is told only what IT confirmed: a number live detection guessed must not anchor it
      // (2026-12-07 round 5: a live slot-2 guess for question 4 was kept by the audio check).
      const known = this.round.slots.flatMap((x, i) =>
        x?.src === "audio" ? [{ n: i + 1, text: x.text }] : [],
      );
      const body = { round: forRound.n, n: this.N, known, tracks };
      // A network failure ("Failed to fetch": a quarter of these on 2026-11-30's pub network) gets one
      // retry; a timeout or a server error does not — the next rolling check covers the same audio.
      const r = await captureApi.audioPass(body).catch(async (e: Error) => {
        if (e.name !== "TypeError" || forRound !== this.round) throw e;
        this.note("audio pass: network failed, retrying once");
        await new Promise((res) => setTimeout(res, 2000));
        return captureApi.audioPass(body);
      });
      this.applyQuestions(r, "audio", Date.now() - seconds * 1000, forRound);
    } catch (e) {
      this.note(
        `audio pass ${(e as Error).name === "TimeoutError" ? "timed out" : (e as Error).message}`,
      );
    } finally {
      this.passing = false;
    }
    const round = this.round;
    // The last question was read (the audio confirmed slot N), 90 s have passed and an audio check since
    // found nothing new: the round is over even with gaps — a missed question can't be recovered once it is
    // older than the audio check's 3-minute reach (2026-12-07: round 1 kept listening with 1–4 missing).
    const last = round.slots[this.N - 1];
    if (
      !round.done &&
      last?.src === "audio" &&
      Date.now() - last.at > 90000 &&
      this.lastPassAt > last.at + 45000
    ) {
      const missing = round.slots.flatMap((x, i) => (x ? [] : [i + 1]));
      this.note(
        `last question confirmed ${Math.round((Date.now() - last.at) / 1000)} s ago: round over${missing.length ? ` (never heard: ${missing.join(", ")})` : ""}`,
      );
      this.finishRound();
      return;
    }
    if (!round.done && round.slots.every(Boolean) && round.slots.some((x) => x?.src !== "audio")) {
      // Every slot filled but not every one confirmed: close once the last has had 60 s and an audio check after it.
      const lastFilled = Math.max(...round.slots.map((x) => x?.at ?? 0));
      if (Date.now() - lastFilled > 60000 && this.lastPassAt > lastFilled) {
        this.note("closing the round with live wording for the unconfirmed");
        this.finishRound();
      } else
        setTimeout(() => {
          if (this.round === round) void this.audioPass("recheck");
        }, 8000);
    }
  }

  private applyQuestions(
    r: QuizQuestionsResponse,
    src: "live" | "audio",
    windowStart: number,
    forRound: Round,
  ): void {
    // A response to a request made in an earlier round (an audio check takes 8–20 s) must not fill this one.
    if (forRound !== this.round) {
      this.note(`dropped a ${src} answer for round ${forRound.n} (now round ${this.round.n})`);
      return;
    }
    const round = this.round;
    if (round.done) return;
    // The audio check hears the host's intro whole; the live check only sees the transcript so far and kept
    // putting back a worse title over the audio's (2026-12-14, round 3: Technology ↔ Names from Mythology).
    // So the audio's category wins, and the live one only fills in until the audio has spoken.
    if (
      r.category &&
      this.mode === "quiz" &&
      round.category !== r.category &&
      (src === "audio" || round.categoryBy !== "audio")
    ) {
      round.category = r.category;
      round.categorySource = "host";
      round.categoryBy = src;
      this.note(`category heard: ${r.category}`);
      this.emit();
    }
    const qs =
      this.mode === "music" ? r.questions.map((q) => ({ ...q, text: `Song ${q.n}` })) : r.questions;
    const filledBefore = round.slots.filter(Boolean).length;
    let changed = false;
    if (src === "audio") {
      // The audio heard the whole stretch and found nothing where a live-only slot sits: chatter. Clear it only
      // after TWO checks in a row miss it — one check missing it once cleared a real question.
      const found = new Set(qs.filter((q) => q.complete).map((q) => q.n - 1));
      round.slots.forEach((x, i) => {
        if (
          x &&
          x.src === "live" &&
          !found.has(i) &&
          x.at > windowStart + 5000 &&
          Date.now() - x.at > 20000
        ) {
          x.misses = (x.misses ?? 0) + 1;
          if (x.misses >= 2) {
            this.note(`cleared slot ${i + 1}: ${x.text}`);
            round.slots[i] = null;
            changed = true;
          } else this.note(`slot ${i + 1} not in audio yet (1 miss): ${x.text}`);
        } else if (x && found.has(i)) x.misses = 0;
      });
    }
    for (const q of qs) {
      const i = q.n - 1;
      if (!(i >= 0 && i < this.N) || !q.text || !q.complete) continue;
      // The same question in another slot was numbered by position; the audio's (host's) number wins.
      if (src === "audio")
        round.slots.forEach((x, j) => {
          if (j !== i && x && sameText(x.text, q.text)) {
            this.note(`moved "${x.text.slice(0, 40)}…" from slot ${j + 1} to ${i + 1}`);
            round.slots[j] = null;
            changed = true;
          }
        });
      const cur = round.slots[i];
      if (src === "audio" || !cur || cur.src === "live") {
        if (!cur || cur.text !== q.text || cur.src !== src) {
          round.slots[i] = { text: q.text, src, at: Date.now() };
          changed = true;
        }
      }
    }
    if (changed) {
      if (round.slots.filter(Boolean).length > filledBefore) {
        try {
          navigator.vibrate?.(25);
        } catch {
          /* no vibration */
        }
      }
      this.emit();
      // The last slot filled live: confirm soon (the host often repeats it first).
      if (src === "live" && this.mode === "quiz" && round.slots.every(Boolean))
        setTimeout(() => {
          if (this.round === round) void this.audioPass("all filled");
        }, 8000);
    }
    if (this.mode === "quiz" && round.slots.every((s) => s?.src === "audio")) this.finishRound();
  }

  removeSlot(i: number): void {
    const s = this.round.slots[i];
    if (!s) return;
    this.note(`removed by hand: ${s.text}`);
    this.round.slots[i] = null;
    this.emit();
  }

  // ── Round end ──
  finishRound(manual = false): void {
    if (this.round.done) return;
    try {
      navigator.vibrate?.([60, 80, 60]);
    } catch {
      /* no vibration */
    }
    if (manual) this.note("round ended by hand");
    const finished = this.round;
    finished.done = true;
    if (this.mode === "music") {
      void this.finishMusic(finished);
      this.emit();
      return;
    }
    void (async () => {
      try {
        const { questions, rejected, category } = await captureApi.polish(
          finished.slots.map((x) => x?.text ?? ""),
        );
        finished.slots.forEach((x, i) => {
          const q = questions[i];
          if (x && q && q !== x.text) {
            x.heard = x.text;
            x.text = q;
          }
        });
        if (category && !finished.category) {
          finished.category = category;
          finished.categorySource = "questions";
          this.note(`category guessed from the questions: ${category}`);
        }
        if (rejected.length)
          this.note(
            `polish: kept ${rejected.length} question(s) as heard (the fix changed too much)`,
          );
      } catch (e) {
        this.note(`polish ${(e as Error).message}`);
      }
      await captureApi
        .saveRound({
          night: nightOf(finished.start),
          round: finished.n,
          kind: "quiz",
          slots: finished.slots.map((s) =>
            s
              ? { text: s.text, src: s.src, at: s.at, ...(s.heard ? { heard: s.heard } : {}) }
              : null,
          ),
          startedAt: finished.start,
          endedAt: Date.now(),
          category: finished.category ?? null,
          categorySource: finished.category ? (finished.categorySource ?? null) : null,
        })
        .catch((e) => this.note(`save failed: ${(e as Error).message}`));
      this.emit();
    })();
    // The finished round's last seconds go into its own recording before the round number moves on
    // (2026-12-14: round 5's tail was saved as round 6).
    void this.flushAudio();
    this.shownPrev = finished;
    this.round = {
      n: finished.n + 1,
      start: Date.now(),
      slots: Array(this.N).fill(null),
      done: false,
    };
    // Between rounds the mic is muted: nothing listens to the break, and the next round's clock starts
    // only when Listen is tapped (owner, 2026-12-07: "don't skip over to the new round so fast").
    this.pause(
      `round ${finished.n} over: microphone muted until you tap Listen for round ${this.round.n}`,
    );
  }

  // ── Music ──
  private liveBarsFor(i: number): number[] {
    const t = this.tracks[0];
    const s = this.round.slots[i];
    if (!t || !s) return [];
    const next = this.round.slots.slice(i + 1).find(Boolean);
    const endAt = next ? next.at : Date.now();
    let a = t.written - Math.round((Date.now() - s.at) * 16);
    let b = t.written - Math.round((Date.now() - endAt) * 16);
    a = Math.max(a, t.written - t.ring.length, 0);
    b = Math.max(a + 1, Math.min(b, t.written));
    const bars: number[] = [];
    const step = Math.max(1, Math.floor((b - a) / 48));
    for (let k = 0; k < 48; k++) {
      let sum = 0;
      let c = 0;
      for (let j = a + k * step; j < Math.min(b, a + (k + 1) * step); j += 8) {
        const v = (t.ring[j % t.ring.length] ?? 0) / 32768;
        sum += v * v;
        c++;
      }
      bars.push(c ? Math.sqrt(sum / c) : 0);
    }
    const max = Math.max(...bars, 1e-4);
    return bars.map((v) => Math.min(1, v / max));
  }
  private setMusic(patch: Partial<Snapshot["music"]>): void {
    this.music = { ...this.music, ...patch };
    this.emit();
  }
  /** A question round's audio, per mic, appended to the phone's archive (audio-archive.ts) every 15 s
   *  and when the mics close. The round and night are taken NOW, before the round can move on. */
  private archived = new Map<Track, { savedUpTo: number; seq: number | null; round: number }>();
  private archiving: Promise<void> = Promise.resolve();
  private flushAudio(): Promise<void> {
    const night = nightOf(Date.now());
    const jobs = this.tracks.map((t) => {
      const a = this.archived.get(t) ?? { savedUpTo: 0, seq: null, round: this.round.n };
      this.archived.set(t, a);
      const fresh = Math.min(t.written - a.savedUpTo, t.ring.length);
      const pcm =
        fresh > 0 ? new Blob([tailOfRing(t.ring, t.written, fresh).buffer as ArrayBuffer]) : null;
      if (t.written - a.savedUpTo > t.ring.length)
        this.note(
          `audio archive: ${t.label} lost ${Math.round((t.written - a.savedUpTo - t.ring.length) / 16000)} s`,
        );
      a.savedUpTo = t.written;
      return { t, a, pcm, round: this.round.n };
    });
    this.archiving = this.archiving.then(async () => {
      for (const { t, a, pcm, round } of jobs) {
        if (!pcm) continue;
        try {
          if (a.seq === null || a.round !== round) {
            a.round = round;
            a.seq = await audioPieceCount(night, round, t.label).catch(() => 0);
          }
          await appendAudio({
            night,
            round,
            mic: t.label,
            seq: a.seq++,
            pcm,
            at: Date.now(),
            sampleRate: 16000,
          });
        } catch (e) {
          this.note(`audio archive: could not save ${t.label}: ${(e as Error).message}`);
        }
      }
      // A closed mic's buffer (7.7 MB) is not kept alive by its bookkeeping.
      for (const t of [...this.archived.keys()])
        if (!this.tracks.includes(t)) this.archived.delete(t);
    });
    return this.archiving;
  }
  /** Appends what the mic has recorded since the last piece to IndexedDB (every 15 s and at the end). */
  private flushMusicChunk(): Promise<void> {
    // The mic and round are taken NOW, so a flush called just before the mic closes still saves its tail.
    const key = this.musicRecKey;
    const t = this.tracks[0];
    this.flushing = this.flushing.then(async () => {
      if (this.mode !== "music" || !key || !t) return;
      // A reopened mic is a new track whose counter starts at 0 (the reopen gap itself is lost).
      if (t !== this.chunkTrack) {
        this.chunkTrack = t;
        this.savedUpTo = 0;
      }
      const fresh = t.written - this.savedUpTo;
      if (fresh <= 0) return;
      if (fresh > t.ring.length)
        this.note(
          `music: ${Math.round((fresh - t.ring.length) / 16000)} s fell out of the buffer before it was saved`,
        );
      const pcm = tailOfRing(t.ring, t.written, fresh);
      this.savedUpTo = t.written;
      try {
        await appendChunk(key, this.chunkSeq++, new Blob([pcm.buffer as ArrayBuffer]));
      } catch (e) {
        this.note(`music: could not save to the phone: ${(e as Error).message}`);
      }
    });
    return this.flushing;
  }
  private async checkRecoverable(): Promise<void> {
    try {
      // A round already recorded and cut on this phone keeps its "Reveal answers" after a reload.
      // Only tonight's: last week's recording stays on the phone but is never offered again.
      const tonight = nightOf(Date.now());
      const last = await latestMusic();
      const done = last?.night === tonight ? last : null;
      if (done?.seg && this.music.phase === "idle")
        this.setMusic({
          phase: "ready",
          text: "",
          round: done.round,
          task: this.liveTask(done.night, done.round),
        });
      const pieces = await unfinishedMusic();
      const u = pieces && parseMusicKey(pieces.key)?.night === tonight ? pieces : null;
      // Pieces saved under a round that already has its finished recording are a stray restart after the
      // round ended (2026-12-07: a reload resumed listening for 15 s) — never offer them: recovering would
      // replace the real recording.
      if (u && u.key !== this.musicRecKey && u.key !== done?.key)
        this.setMusic({ recover: { key: u.key, minutes: Math.round(u.bytes / 32000 / 6) / 10 } });
    } catch {
      /* IndexedDB unavailable: nothing to recover */
    }
  }
  /** The saved pieces of an unfinished round → one finished recording, then the cut. */
  async recover(): Promise<void> {
    const r = this.music.recover;
    const where = r && parseMusicKey(r.key);
    if (!r || !where) return;
    this.setMusic({
      recover: null,
      phase: "saving",
      text: "putting the saved recording together…",
      round: where.round,
    });
    try {
      const stored = await this.finishRecording(r.key, where.night, where.round);
      await this.cutRecording(stored, this.shownPrev ?? this.round);
    } catch (e) {
      this.setMusic({
        phase: "failed",
        text: `could not recover the round: ${(e as Error).message}`,
      });
    }
  }
  private async finishRecording(key: string, night: string, round: number): Promise<StoredMusic> {
    const parts = await loadChunks(key);
    const bytes = parts.reduce((n, p) => n + p.size, 0);
    if (bytes < 16000 * 2 * 10) throw new Error("less than 10 s of audio was saved");
    const stored: StoredMusic = {
      key,
      night,
      round,
      wav: wavFromParts(parts, 16000),
      seg: null,
      savedAt: Date.now(),
    };
    await saveMusic(stored);
    await deleteChunks(key);
    this.note(`music round ${round}: ${Math.round(bytes / 32000)} s of audio saved on this phone`);
    return stored;
  }
  /** Upload (chunked; again if the server forgot it) and run `step` with the upload id. */
  private async withRecording<T>(
    stored: StoredMusic,
    step: (upload: string) => Promise<T>,
  ): Promise<T> {
    const { result, upload } = await withUpload(
      this.uploadIds.get(stored.key) ?? null,
      () =>
        uploadRecording(stored.wav, captureApi, {
          onProgress: (sent, of) =>
            this.setMusic({ text: `uploading the recording · ${sent}/${of}…` }),
        }),
      step,
    );
    this.uploadIds.set(stored.key, upload);
    return result;
  }
  private async cutRecording(stored: StoredMusic, r: Round): Promise<void> {
    this.setMusic({ phase: "cutting", text: "uploading the recording…", round: stored.round });
    try {
      const seg = await this.withRecording(stored, (upload) => {
        this.setMusic({ text: "finding the clips…" });
        return captureApi.segment({ night: stored.night, round: stored.round, n: this.N, upload });
      });
      await saveMusic({ ...stored, seg: seg.seg });
      for (const c of seg.clips) {
        const i = c.n - 1;
        if (i >= 0 && i < this.N)
          r.slots[i] = {
            ...(r.slots[i] ?? { src: "audio", at: Date.now() }),
            text: `Song ${c.n}`,
            src: "audio",
            at: r.slots[i]?.at ?? Date.now(),
            bars: c.bars,
          };
      }
      this.note(
        `music round ${stored.round}: ${seg.clips.length} clips found${seg.notes.length ? ` (${seg.notes.join("; ")})` : ""}`,
      );
      this.setMusic({ phase: "ready", text: "" });
    } catch (e) {
      this.note(`music cut failed: ${(e as Error).message}`);
      this.setMusic({
        phase: "failed",
        text: `could not cut the round: ${(e as Error).message} · the recording is kept on this phone`,
      });
    }
  }
  private async finishMusic(r: Round): Promise<void> {
    const night = nightOf(r.start);
    const key = this.musicRecKey ?? musicKey(night, r.n);
    this.setMusic({ phase: "saving", text: "saving the round on this phone…", round: r.n });
    await this.flushMusicChunk();
    this.musicRecKey = null;
    this.pause("music round over: microphone closed");
    let stored: StoredMusic;
    try {
      stored = await this.finishRecording(key, night, r.n);
    } catch (e) {
      this.note(`music save failed: ${(e as Error).message}`);
      this.setMusic({ phase: "failed", text: `could not save the round: ${(e as Error).message}` });
      return;
    }
    await this.cutRecording(stored, r);
  }
  /** The reveal runs as a job on the server (a few minutes); the phone polls, so a dark screen loses nothing. */
  async reveal(): Promise<void> {
    const latest = await latestMusic();
    const stored = latest?.night === nightOf(Date.now()) ? latest : null;
    if (!stored) {
      this.setMusic({ phase: "failed", text: "no music round recorded on this phone" });
      return;
    }
    this.setMusic({ phase: "revealing", text: "uploading the recording…", round: stored.round });
    try {
      let seg = stored.seg;
      if (!seg) {
        seg = (
          await this.withRecording(stored, (upload) => {
            this.setMusic({ text: "finding the clips…" });
            return captureApi.segment({
              night: stored.night,
              round: stored.round,
              n: this.N,
              upload,
            });
          })
        ).seg;
        await saveMusic({ ...stored, seg });
      }
      const segId = seg;
      const task = this.liveTask(stored.night, stored.round);
      let job = await this.withRecording(stored, (upload) =>
        captureApi.reveal({ seg: segId, upload, task }),
      );
      while (job.status === "running") {
        const p = job.progress;
        this.setMusic({ text: `${p.stage}${p.total ? ` · ${p.done}/${p.total}` : ""}…` });
        await new Promise((res) => setTimeout(res, 3000));
        job = await captureApi.job(job.id).catch((e: { status?: number }) => {
          // The server restarted (a deploy) and forgot the job: say so instead of waiting forever.
          if (e.status === 404) throw new Error("the server restarted during the reveal");
          return job;
        });
      }
      if (job.status !== "done" || !job.answers) throw new Error(job.error ?? job.status);
      const view = this.shownPrev ?? this.round;
      for (const a of job.answers) {
        const i = a.n - 1;
        if (i < 0 || i >= this.N) continue;
        const old = view.slots[i];
        view.slots[i] = {
          ...(old ?? { text: `Song ${a.n}`, src: "audio", at: Date.now() }),
          answer: a,
          ...(a.bars ? { bars: a.bars } : {}),
        };
      }
      if (job.searchOk === false)
        this.note(
          "Google Search was off for part of this reveal: answers marked 'memory' were never checked against a lyrics page",
        );
      this.setMusic({
        phase: "revealed",
        text: "",
        run: job.run,
        round: stored.round,
        unsure: job.answers.filter((a) => a.confidence < 0.6).length,
        memory: job.answers.filter((a) => a.title !== "?" && !a.searchedVotes).length,
        task: job.task ?? this.music.task,
      });
      this.lastMusicNight = stored.night;
    } catch (e) {
      this.setMusic({ phase: "failed", text: `could not identify: ${(e as Error).message}` });
    }
  }
  private lastMusicNight: string | null = null;
  /** What the host asked for in this music round, as heard live (null: not heard). */
  private liveTask(night: string, round: number): string | null {
    try {
      const t = JSON.parse(localStorage.getItem(`${this.key}-task`) ?? "null") as {
        night: string;
        round: number;
        task: string;
      } | null;
      return t && t.night === night && t.round === round ? t.task : null;
    } catch {
      return null;
    }
  }
  async accept(): Promise<void> {
    const { run, round } = this.music;
    if (!run || round == null || !this.lastMusicNight) return;
    try {
      const { kept } = await captureApi.accept({ night: this.lastMusicNight, round, run });
      this.setMusic({
        phase: "saved",
        text: `saved${kept.length ? ` · your corrections kept for ${kept.join(", ")}` : ""}`,
      });
    } catch (e) {
      this.setMusic({ text: `could not save: ${(e as Error).message}` });
    }
  }
  /** Your correction of one song: stored as confirmed, so no later reveal can overwrite it. */
  async correct(i: number, text: string): Promise<void> {
    const view = this.shownPrev ?? this.round;
    const s = view.slots[i];
    const round = this.music.round;
    if (!s?.answer || round == null || !this.lastMusicNight) return;
    await captureApi.confirm({ night: this.lastMusicNight, round, n: i + 1, text });
    const [title = text, ...rest] = text.split(" — ");
    s.answer = {
      ...s.answer,
      title: title.trim(),
      artist: rest.join(" — ").trim(),
      confidence: 1,
      confirmed: true,
    };
    this.emit();
  }

  async history(): Promise<CaptureRound[]> {
    const { rounds } = await captureApi.rounds(nightOf(Date.now()));
    return rounds;
  }

  // ── Picture rounds ──
  private setPictures(patch: Partial<Snapshot["pictures"]>): void {
    this.pictures = { ...this.pictures, ...patch };
    this.emit();
  }
  /** The photo of an answered picture-round sheet: shrunk here (≤ 2400 px JPEG), analysed on the server. */
  async analysePictures(file: File): Promise<void> {
    this.setPictures({ phase: "working", text: "preparing the photo…", result: null });
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob(
          (b) => (b ? res(b) : rej(new Error("could not encode the photo"))),
          "image/jpeg",
          0.85,
        ),
      );
      this.setPictures({ text: "uploading the photo…" });
      const afterRound = this.pictureAfter;
      let job = await captureApi.pictures({
        night: nightOf(Date.now()),
        afterRound,
        image: await blobToBase64(blob),
      });
      this.note(`picture round: photo sent (${Math.round(blob.size / 1024)} KB)`);
      while (job.status === "running") {
        const p = job.progress;
        this.setPictures({ text: `${p.stage}${p.total ? ` · ${p.done}/${p.total}` : ""}…` });
        await new Promise((res) => setTimeout(res, 2500));
        job = await captureApi.pictureJob(job.id).catch(() => job);
      }
      if (job.status !== "done" || !job.result) throw new Error(job.error ?? job.status);
      this.setPictures({ phase: "done", text: "", result: job.result });
    } catch (e) {
      this.note(`picture round failed: ${(e as Error).message}`);
      this.setPictures({
        phase: "failed",
        text: `could not analyse the sheet: ${(e as Error).message}`,
      });
    }
  }
  private skipKey = () => `${this.key}-pictures-skipped-${nightOf(Date.now())}`;
  private async checkPicturesTonight(): Promise<void> {
    let done = false;
    try {
      done = Boolean(localStorage.getItem(this.skipKey()));
    } catch {
      /* storage blocked */
    }
    if (!done)
      done =
        (await captureApi.pictureRounds(nightOf(Date.now())).catch(() => ({ pictures: [] })))
          .pictures.length > 0;
    if (done) this.setPictures({ doneTonight: true });
  }
  private picturesDue(): boolean {
    return (
      !this.pictures.doneTonight &&
      this.round.n === this.pictureAfter + 1 &&
      !this.round.slots.some(Boolean)
    );
  }
  /** "▶ Picture round" under the finished round 3: round 3 leaves, the picture round's screen opens. */
  openPictures(): void {
    this.shownPrev = null;
    this.emit();
  }
  /** "Continue to round N": the picture round is over for tonight. */
  closePictures(): void {
    // Round 3 doesn't come back after the picture grid: the screen waits empty for round 4.
    this.shownPrev = null;
    this.setPictures({ phase: "idle", text: "", result: null, doneTonight: true });
  }
  /** No picture round tonight (or it was handed in unanswered): don't offer it again. */
  skipPictures(): void {
    try {
      localStorage.setItem(this.skipKey(), "1");
    } catch {
      /* storage blocked */
    }
    this.note("picture round skipped");
    this.setPictures({ phase: "idle", text: "", result: null, doneTonight: true });
  }

  dispose(): void {
    this.disposed = true;
    for (const t of this.timers) clearInterval(t);
    if (this.detectTimer) clearTimeout(this.detectTimer);
    document.removeEventListener("visibilitychange", this.onVisibility);
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.onDeviceChange);
    this.closeTracks();
    void this.wakeLock?.release().catch(() => {});
  }
}
