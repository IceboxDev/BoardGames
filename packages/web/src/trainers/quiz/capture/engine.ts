// Quiz Capture's phone engine: microphones → Gemini Live transcripts → question detection (server) →
// slots, confirmed from the audio itself; the music round's recording, cut and reveal. Ported from the
// pub-tested spike (2026-11-23/30); every watchdog below exists because of something that went wrong at
// the pub (see the comments). Plain TypeScript: React only renders `snapshot()`.
import type {
  CaptureRound,
  CaptureSlot,
  MusicAnswer,
  QuizQuestionsResponse,
} from "@boardgames/core/protocol";
import { captureApi } from "./api";
import { latestMusic, musicKey, saveMusic } from "./music-store";
import { blobToBase64, halve, tailOfRing, wavBlob } from "./wav";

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
  finishedShown: boolean;
  music: {
    phase: MusicPhase;
    text: string;
    unsure: number;
    memory: number;
    round: number | null;
    run: string | null;
  };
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
    round: null,
    run: null,
  };
  private disposed = false;
  private readonly onVisibility = () => this.visibilityChanged();
  private readonly onDeviceChange = () => {
    if (!this.paused) void this.addGlassesIfNew();
  };

  constructor(
    readonly mode: CaptureMode,
    slotsPerRound: number,
  ) {
    this.N = slotsPerRound;
    this.key = `quiz-capture-${mode}`;
    this.round = { n: 1, start: Date.now(), slots: Array(this.N).fill(null), done: false };
    try {
      const saved = JSON.parse(localStorage.getItem(`${this.key}-round`) ?? "null") as Round | null;
      const lastAt =
        saved?.slots?.length === this.N
          ? Math.max(0, ...saved.slots.filter(Boolean).map((x) => (x as Slot).at))
          : 0;
      // Resume a round touched in the last 10 minutes (a reload keeps what is on screen).
      if (saved && lastAt && Date.now() - lastAt < 10 * 60_000)
        this.round = { ...saved, done: false };
      else if (saved) this.round.n = saved.done ? saved.n + 1 : saved.n;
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
      finishedShown: Boolean(this.shownPrev),
      music: { ...this.music },
      log: [...this.logLines],
    };
  }
  private emit(): void {
    if (this.disposed) return;
    if (this.shownPrev && (this.round.slots.some(Boolean) || Date.now() - this.round.start > 60000))
      this.shownPrev = null;
    try {
      localStorage.setItem(`${this.key}-round`, JSON.stringify(this.round));
    } catch {
      /* storage full or blocked */
    }
    this.snap = this.build();
    for (const fn of this.listeners) fn();
  }
  note(m: string): void {
    this.logLines.push(`${new Date().toTimeString().slice(0, 8)} ${m}`);
    if (this.logLines.length > 200) this.logLines.shift();
    captureApi.note(m).catch(() => {});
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
    if (document.hidden)
      this.note("screen left the foreground — Android silences the mics until it is back");
    else {
      this.note("screen back in front");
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
    // Auto-end: the last song was announced 75 s ago.
    const last = this.round.slots[this.N - 1];
    if (last && Date.now() - last.at > 75000) this.finishRound();
  }

  pause(): void {
    this.paused = true;
    localStorage.setItem(`${this.key}-paused`, "1");
    localStorage.removeItem(`${this.key}-running`);
    this.closeTracks();
    this.missing = [];
    void this.wakeLock?.release().catch(() => {});
    this.note("paused by hand");
    this.emit();
  }
  async listen(): Promise<void> {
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
      this.music = { phase: "idle", text: "", unsure: 0, memory: 0, round: null, run: null };
    }
    // A fresh round's clock starts now, so talk from before the round never counts.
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
      const r = await captureApi.audioPass({
        round: forRound.n,
        n: this.N,
        known: this.known(),
        tracks,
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
    if (!round.done && round.slots.every(Boolean) && round.slots.some((x) => x?.src !== "audio")) {
      // Every slot filled but not every one confirmed: close once the last has had 60 s and an audio check after it.
      const lastFilled = Math.max(...round.slots.map((x) => x?.at ?? 0));
      if (Date.now() - lastFilled > 60000 && this.lastPassAt > lastFilled) {
        this.note("closing the round with live wording for the unconfirmed");
        this.finishRound();
      } else setTimeout(() => void this.audioPass("recheck"), 8000);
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
        setTimeout(() => void this.audioPass("all filled"), 8000);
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
        const { questions, rejected } = await captureApi.polish(
          finished.slots.map((x) => x?.text ?? ""),
        );
        finished.slots.forEach((x, i) => {
          const q = questions[i];
          if (x && q && q !== x.text) {
            x.heard = x.text;
            x.text = q;
          }
        });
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
        })
        .catch((e) => this.note(`save failed: ${(e as Error).message}`));
      this.emit();
    })();
    this.shownPrev = finished;
    this.round = {
      n: finished.n + 1,
      start: Date.now(),
      slots: Array(this.N).fill(null),
      done: false,
    };
    this.emit();
    setTimeout(() => this.emit(), 61000);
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
  private async finishMusic(r: Round): Promise<void> {
    const t = this.tracks[0];
    const night = nightOf(r.start);
    this.setMusic({ phase: "saving", text: "saving the round on this phone…", round: r.n });
    try {
      if (!t) throw new Error("no microphone was recording");
      const blob = wavBlob(
        tailOfRing(t.ring, t.written, (Date.now() - r.start + 2000) * 16),
        16000,
      );
      const key = musicKey(night, r.n);
      await saveMusic({ key, night, round: r.n, wav: blob, seg: null, savedAt: Date.now() });
      this.setMusic({ phase: "cutting", text: "finding the clips…" });
      const seg = await captureApi.segment({
        night,
        round: r.n,
        n: this.N,
        wav: await blobToBase64(blob),
      });
      await saveMusic({ key, night, round: r.n, wav: blob, seg: seg.seg, savedAt: Date.now() });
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
        `music round ${r.n}: ${seg.clips.length} clips found${seg.notes.length ? ` (${seg.notes.join("; ")})` : ""}`,
      );
      this.setMusic({ phase: "ready", text: "" });
    } catch (e) {
      this.note(`music save failed: ${(e as Error).message}`);
      this.setMusic({
        phase: "failed",
        text: `could not cut the round: ${(e as Error).message} · the recording is kept on this phone`,
      });
    }
    this.pause();
  }
  /** The reveal runs as a job on the server (a few minutes); the phone polls, so a dark screen loses nothing. */
  async reveal(): Promise<void> {
    const stored = await latestMusic();
    if (!stored) {
      this.setMusic({ phase: "failed", text: "no music round recorded on this phone" });
      return;
    }
    this.setMusic({ phase: "revealing", text: "uploading the recording…", round: stored.round });
    try {
      let seg = stored.seg;
      const wav = await blobToBase64(stored.wav);
      if (!seg) {
        this.setMusic({ text: "finding the clips…" });
        seg = (
          await captureApi.segment({ night: stored.night, round: stored.round, n: this.N, wav })
        ).seg;
        await saveMusic({ ...stored, seg });
      }
      let job = await captureApi.reveal({ seg, wav });
      while (job.status === "running") {
        const p = job.progress;
        this.setMusic({ text: `${p.stage}${p.total ? ` · ${p.done}/${p.total}` : ""}…` });
        await new Promise((r) => setTimeout(r, 3000));
        job = await captureApi.job(job.id).catch(() => job);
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
      });
      this.lastMusicNight = stored.night;
    } catch (e) {
      this.setMusic({ phase: "failed", text: `could not identify: ${(e as Error).message}` });
    }
  }
  private lastMusicNight: string | null = null;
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
