// The phone screen at a pub quiz: N fixed slots (live = italic, confirmed by the audio = solid), a footer
// that is the Listen / Pause switch, past rounds behind the round label. Music: a waveform per song, the
// answers only after "Reveal answers", then "Save answers" and tap-to-correct.
import type { CaptureRound, PictureRound } from "@boardgames/core/protocol";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { GlassesIcon, PhoneIcon } from "../../../components/icons";
import { Button } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import { CaptureEngine, type CaptureMode, type Slot } from "./engine";

function Waveform({ bars }: { bars: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 300;
    const h = cv.clientHeight || 24;
    cv.width = w * dpr;
    cv.height = h * dpr;
    const g = cv.getContext("2d");
    if (!g) return;
    g.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement);
    g.fillStyle =
      css.getPropertyValue(bars.length ? "--color-accent-300" : "--color-surface-600").trim() ||
      "#c89b5e";
    const n = bars.length || 48;
    const gap = 2;
    const bw = Math.max(1.5, (w - gap * (n - 1)) / n);
    for (let i = 0; i < n; i++) {
      const bh = Math.max(2, (bars.length ? (bars[i] ?? 0) : 0.15) * h);
      g.beginPath();
      g.roundRect(i * (bw + gap), (h - bh) / 2, bw, bh, bw / 2);
      g.fill();
    }
  }, [bars]);
  return <canvas ref={ref} className="h-6 w-full" />;
}

function answerFlags(a: NonNullable<Slot["answer"]>): string {
  if (a.confirmed) return " · ✓";
  return `${a.confidence < 0.6 ? " · unsure" : ""}${a.title !== "?" && !a.searchedVotes ? " · memory" : ""}`;
}

/** One fixed slot, its question always shown whole. Tap a revealed song to correct it; hold to remove. */
function SlotRow({
  i,
  slot,
  mode,
  onRemove,
  onCorrect,
}: {
  i: number;
  slot: Slot | null;
  mode: CaptureMode;
  onRemove: () => void;
  onCorrect: () => void;
}) {
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const start = () => {
    longPressed.current = false;
    press.current = setTimeout(() => {
      longPressed.current = true;
      onRemove();
    }, 650);
  };
  const stop = () => {
    if (press.current) clearTimeout(press.current);
    press.current = null;
  };
  const tone = !slot
    ? "text-fg-disabled"
    : slot.src === "live"
      ? "italic text-fg-secondary"
      : "text-fg-strong";
  return (
    <li className="flex flex-auto border-b border-line-soft last:border-b-0">
      <Button
        variant="plain"
        align="start"
        block
        className={cn("items-start gap-3 text-left", mode === "music" ? "py-1" : "py-2")}
        onPointerDown={slot ? start : undefined}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onClick={() => {
          if (longPressed.current) return;
          if (mode === "music" && slot?.answer) onCorrect();
        }}
      >
        <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-sm text-fg-muted tabular-nums">
          {i + 1}
        </span>
        {mode === "music" ? (
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            {/* Twelve songs must fit: once revealed, the answer takes the waveform's place. */}
            {!slot?.answer && <Waveform bars={slot?.bars ?? slot?.liveBars ?? []} />}
            {slot?.answer && (
              <>
                {/* The round's own question (e.g. the film) leads; the song is its evidence. */}
                {slot.answer.answer ? (
                  <span className="leading-tight font-semibold break-words text-fg-strong">
                    {slot.answer.answer}
                  </span>
                ) : null}
                <span
                  className={cn(
                    "text-[0.8em] leading-tight break-words",
                    slot.answer.answer ? "text-fg-muted" : "text-accent-300",
                  )}
                >
                  {slot.answer.title} <span className="text-fg-muted">· {slot.answer.artist}</span>
                  <span className="text-fg-muted">{answerFlags(slot.answer)}</span>
                </span>
              </>
            )}
          </span>
        ) : (
          // Never clamped: a question is always shown whole; the list shrinks its font to fit instead.
          <span className={cn("min-w-0 flex-1 leading-snug font-normal break-words", tone)}>
            {slot ? slot.text : "·"}
          </span>
        )}
      </Button>
    </li>
  );
}

/** The picture round as the paper had it: the same rows and columns, and in each cell only what the table
 *  wrote ("—" left empty, "?" unreadable). Fills the space between header and footer, never scrolls. */
function AnswersGrid({ result }: { result: PictureRound }) {
  const placed = result.items.every((it) => it.row != null && it.col != null);
  const cols = placed ? Math.max(...result.items.map((it) => (it.col ?? 0) + 1)) : 3;
  const rows = placed
    ? Math.max(...result.items.map((it) => (it.row ?? 0) + 1))
    : Math.ceil(result.items.length / cols);
  return (
    <ol
      className="grid min-h-0 flex-1 gap-1.5 py-2"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
    >
      {result.items.map((it, k) => {
        const text =
          it.ourAnswerStatus === "readable"
            ? it.ourAnswer
            : it.ourAnswerStatus === "empty"
              ? "—"
              : "?";
        return (
          <li
            key={it.n}
            className="flex min-h-0 flex-col overflow-hidden rounded-card-md bg-fill-soft p-1.5"
            style={
              placed
                ? { gridRow: (it.row ?? 0) + 1, gridColumn: (it.col ?? 0) + 1 }
                : { gridRow: Math.floor(k / cols) + 1, gridColumn: (k % cols) + 1 }
            }
          >
            <span className="text-xs text-fg-muted tabular-nums">{it.n}</span>
            <span
              className={cn(
                "flex min-h-0 flex-1 items-center justify-center overflow-hidden text-center text-sm leading-tight break-words",
                it.ourAnswerStatus === "readable" ? "text-fg-strong" : "text-fg-muted",
              )}
            >
              <span className="line-clamp-4">{text}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function History({
  rounds,
  live,
  onClose,
}: {
  rounds: CaptureRound[];
  live: { n: number; kind: CaptureMode; slots: (Slot | null)[] } | null;
  onClose: () => void;
}) {
  const all = [
    ...rounds.map((r) => ({
      key: `${r.kind}-${r.round}`,
      title: `Round ${r.round}${r.kind === "music" ? " · music" : ""}${r.category ? ` · ${r.category}${r.categorySource === "questions" ? " (guessed)" : ""}` : ""}`,
      slots: r.slots,
    })),
    // The round on screen, until it's saved (then the saved copy above stands for it).
    ...(live && !rounds.some((r) => r.kind === live.kind && r.round === live.n)
      ? [{ key: "now", title: `Round ${live.n} · now`, slots: live.slots }]
      : []),
  ].reverse();
  return (
    <div className="fixed inset-0 z-overlay flex flex-col bg-surface-950 p-4">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {all.map((r) => (
          <div key={r.key} className="mb-5">
            <h2 className="mb-1 text-sm font-semibold text-accent-300">{r.title}</h2>
            <ol className="flex flex-col gap-1">
              {r.slots.map((s, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: slots are fixed positions — the index IS the question number
                <li key={`${r.key}-${i}`} className="flex gap-2 text-sm">
                  <span className="w-5 shrink-0 text-right text-fg-muted tabular-nums">
                    {i + 1}
                  </span>
                  <span
                    className={cn(
                      s
                        ? s.src === "live"
                          ? "italic text-fg-secondary"
                          : "text-fg-primary"
                        : "text-fg-disabled",
                    )}
                  >
                    {s ? s.text : "·"}
                    {s?.confirmed ? " ✓" : ""}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
        {!all.length && <p className="text-fg-muted">No rounds saved tonight yet.</p>}
      </div>
      <Button variant="secondary" size="lg" block onClick={onClose}>
        Back
      </Button>
    </div>
  );
}

/** The engine owns microphones and sockets, so exactly one may exist: it is created in an effect (never in
 *  render or useMemo — React's dev StrictMode runs those twice and left a second engine listening unseen,
 *  2026-12-07) and disposed by that effect's cleanup. */
export function CaptureScreen({
  mode,
  slots,
  pictureAfter = 3,
  musicAfter = 6,
}: {
  mode: CaptureMode;
  slots: number;
  pictureAfter?: number;
  musicAfter?: number;
}) {
  const [engine, setEngine] = useState<CaptureEngine | null>(null);
  useEffect(() => {
    const e = new CaptureEngine(mode, slots, pictureAfter, musicAfter);
    setEngine(e);
    return () => {
      e.dispose();
      setEngine(null);
    };
  }, [mode, slots, pictureAfter, musicAfter]);
  return engine ? <CaptureView engine={engine} /> : null;
}

function CaptureView({ engine }: { engine: CaptureEngine }) {
  const s = useSyncExternalStore(engine.subscribe, engine.snapshot);
  const [history, setHistory] = useState<CaptureRound[] | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  // Every question shows in full: when they don't fit at 18 px, the list steps its font down (to 11 px at the
  // smallest) until they do — measured, never clamped (2026-12-07: questions were cut off with "…").
  const slotList = useRef<HTMLOListElement>(null);
  const [fontPx, setFontPx] = useState(18);
  const slotTexts = s.view.slots
    .map((x) => `${x?.text ?? ""}|${x?.answer?.answer ?? ""}|${x?.answer?.title ?? ""}`)
    .join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: refit whenever the questions change
  useLayoutEffect(() => {
    const fitText = () => {
      const el = slotList.current;
      if (!el) return;
      let size = 18;
      el.style.fontSize = `${size}px`;
      while (size > 11 && el.scrollHeight > el.clientHeight + 1) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
      setFontPx(size);
    };
    fitText();
    window.addEventListener("resize", fitText);
    return () => window.removeEventListener("resize", fitText);
  }, [slotTexts]);

  useEffect(() => {
    void engine.resumeIfRunning().catch((e: Error) => setError(e.message));
  }, [engine]);

  // A stray back swipe closed the screen (and its mics) during round 6: while listening, Back stays here.
  useEffect(() => {
    if (!s.listening) return;
    window.history.pushState({ quizCapture: true }, "");
    const onPop = () => {
      window.history.pushState({ quizCapture: true }, "");
      engine.note("back gesture ignored while listening (pause first to leave)");
      try {
        navigator.vibrate?.(15);
      } catch {
        /* no vibration */
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [s.listening, engine]);

  const view = s.view;
  const filled = view.slots.filter(Boolean).length;
  const toggle = async () => {
    setError(null);
    try {
      if (s.pictureNext) {
        engine.openPictures();
        return;
      }
      if (s.pictureNext) return `Round ${view.n} saved · ▶ Picture round`;
      if (s.musicNext) {
        // The music round is its own screen (one mic, a recording kept on the phone): open it as round N.
        window.location.search = `?mode=music&musicAfter=${s.roundNo - 1}`;
        return;
      }
      if (s.paused || !s.listening) await engine.listen();
      else if (s.mode === "music") {
        // A music round is never paused: the footer ends it and saves the recording (2026-11-30 lost a
        // whole round to "tap to pause").
        if (window.confirm(`End music round ${view.n} and save the recording?`))
          engine.finishRound(true);
      } else engine.pause();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const footer = (() => {
    if (s.starting) return "opening the microphones…";
    // The picture round has no microphone: its screen ends with "Continue to round N".
    if (s.pictureScreen) return null;
    if (s.mode === "music" && s.music.phase !== "idle" && !s.listening) return null;
    if (s.pictureNext) return `Round ${view.n} saved · ▶ Picture round`;
    if (s.musicNext)
      return `${s.finishedShown ? `Round ${view.n} saved · ` : ""}▶ Music round ${s.roundNo}`;
    if ((s.paused || !s.listening) && s.finishedShown)
      return `Round ${view.n} saved · mic muted · ▶ Listen for round ${s.roundNo}`;
    if (s.paused || !s.listening) return `▶ Listen · round ${s.roundNo}`;
    if (s.finishedShown) return `Round ${view.n} complete · listening for round ${s.roundNo}`;
    if (s.mode === "music")
      return `recording · ${engine.clipsHeard} clips heard · keep in front · tap to end the round`;
    return `${filled} of ${s.slotsPerRound} · listening · keep in front · tap to pause`;
  })();

  return (
    <div className="flex h-dvh flex-col bg-surface-950 px-4 pt-3 pb-2 select-none">
      {/* One row: "Round 3 · Television" takes what's left (truncated, never wrapped), then the mics as two
          icons (lit = hearing sound, dim = live and quiet, amber = off or reconnecting — tap to retry), then
          End round. Warning texts go to the message line above the footer. */}
      <header className="flex shrink-0 items-center gap-2 border-b border-line pb-2">
        <Button
          variant="plain"
          align="start"
          className="min-w-0 flex-1 justify-start overflow-hidden px-0 whitespace-nowrap text-left text-lg font-semibold text-fg-strong"
          onClick={async () => setHistory(await engine.history().catch(() => []))}
        >
          <span className="truncate">
            {s.pictureScreen ? (
              <>
                Picture round
                {s.pictures.result?.task ? (
                  <span className="font-normal text-accent-300"> · {s.pictures.result.task}</span>
                ) : null}
              </>
            ) : (
              <>
                Round {view.n}
                {s.mode === "music" ? " · Music" : ""}
                {s.mode === "music" && s.music.task ? (
                  <span className="font-normal text-accent-300"> · {s.music.task}</span>
                ) : null}
                {view.category ? (
                  <span
                    className={cn(
                      "font-normal",
                      view.categorySource === "host" ? "text-accent-300" : "text-fg-muted",
                    )}
                  >
                    {" · "}
                    {view.category}
                    {view.categorySource === "questions" ? " (guessed)" : ""}
                  </span>
                ) : null}
              </>
            )}
          </span>
        </Button>
        {s.listening ? (
          <Button
            variant="plain"
            size="xs"
            className="shrink-0 gap-1.5 px-1"
            aria-label={`microphones: ${s.micList.map((m) => `${m.label} ${m.live ? "on" : "off"}`).join(", ")}`}
            onClick={() => {
              if (s.missing.length) void engine.retryMissing();
            }}
          >
            {s.micList.map((m) => {
              const Icon = m.label === "glasses" ? GlassesIcon : PhoneIcon;
              return (
                <Icon
                  key={m.label}
                  className={cn(
                    "h-5 w-5",
                    !m.live ? "text-amber-400" : m.loud ? "text-accent-300" : "text-fg-muted",
                  )}
                />
              );
            })}
          </Button>
        ) : (
          <span className="shrink-0 text-xs text-fg-muted">muted</span>
        )}
        {s.listening && (s.mode === "music" || view.slots.some(Boolean)) && !view.done && (
          <Button
            variant="secondary"
            size="xs"
            className="shrink-0 whitespace-nowrap"
            onClick={() => {
              if (window.confirm(`End round ${view.n} now?`)) engine.finishRound(true);
            }}
          >
            End
          </Button>
        )}
      </header>

      {s.pictureScreen ? (
        s.pictures.result ? (
          <AnswersGrid result={s.pictures.result} />
        ) : (
          // The picture round's own screen: answer it on paper, then upload a photo of the sheet.
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-2 text-center">
            <p className="text-fg-secondary">
              Answer the picture round on paper, then upload a photo of the answered sheet.
            </p>
            {s.pictures.phase !== "working" && (
              <Button variant="primary" size="lg" block onClick={() => photoInput.current?.click()}>
                📷 Upload the answered sheet
              </Button>
            )}
            {s.pictures.phase !== "working" && (
              <Button variant="link" size="xs" onClick={() => engine.skipPictures()}>
                no picture round tonight
              </Button>
            )}
          </div>
        )
      ) : (
        <ol
          ref={slotList}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          style={{ fontSize: `${fontPx}px` }}
        >
          {view.slots.map((slot, i) => (
            <SlotRow
              // biome-ignore lint/suspicious/noArrayIndexKey: slots are fixed positions — the index IS the question number
              key={`${view.n}-${i}`}
              i={i}
              slot={slot}
              mode={s.mode}
              onRemove={() => {
                if (
                  slot &&
                  window.confirm(
                    `Remove ${s.mode === "music" ? "song" : "question"} ${i + 1}?\n\n${slot.text}`,
                  )
                )
                  engine.removeSlot(i);
              }}
              onCorrect={() => {
                if (!slot?.answer) return;
                const current = `${slot.answer.title} — ${slot.answer.artist}`;
                const text = window.prompt(
                  `Song ${i + 1} — the right answer (Title — Artist):`,
                  current,
                );
                if (text && text !== current)
                  void engine.correct(i, text).catch((e: Error) => setError(e.message));
              }}
            />
          ))}
        </ol>
      )}

      <footer className="flex shrink-0 flex-col gap-1 border-t border-line pt-2">
        {s.pictures.phase !== "idle" && s.pictures.text && (
          <p
            className={cn(
              "text-center text-sm",
              s.pictures.phase === "failed" ? "text-amber-400" : "text-fg-secondary",
            )}
          >
            {s.pictures.text}
          </p>
        )}
        {s.pictureScreen && s.pictures.result && (
          <Button variant="primary" size="lg" block onClick={() => engine.closePictures()}>
            Continue to round {s.roundNo}
          </Button>
        )}
        {(error || s.warn || s.music.text) && (
          <p
            className={cn(
              "text-center text-sm",
              s.warn && !error ? "text-amber-400" : "text-fg-secondary",
            )}
          >
            {error ?? s.warn ?? s.music.text}
          </p>
        )}
        {s.mode === "music" && !s.listening && s.music.recover && (
          <Button variant="secondary" size="lg" block onClick={() => void engine.recover()}>
            Recover the unfinished music round ({s.music.recover.minutes} min saved)
          </Button>
        )}
        {s.mode === "music" &&
          !s.listening &&
          (s.music.phase === "ready" || s.music.phase === "failed") && (
            <Button
              variant="primary"
              size="lg"
              block
              onClick={() => {
                if (window.confirm("Reveal the songs now?\n\nOnly after the quiz is over."))
                  void engine.reveal();
              }}
            >
              {s.music.phase === "failed" ? "Try the reveal again" : "Reveal answers"}
            </Button>
          )}
        {s.mode === "music" && s.music.phase === "revealed" && (
          <Button variant="primary" size="lg" block onClick={() => void engine.accept()}>
            Save answers · {s.music.unsure} unsure
            {s.music.memory ? ` · ${s.music.memory} from memory` : ""}
          </Button>
        )}
        {footer && (
          <Button
            variant="ghost"
            size="lg"
            block
            disabled={s.starting}
            onClick={() => void toggle()}
          >
            {footer}
          </Button>
        )}
        <div className="flex items-center justify-between text-xs text-fg-muted">
          <a
            href={s.mode === "music" ? "?mode=quiz" : `?mode=music&musicAfter=${s.roundNo - 1}`}
            className="hover:text-fg-secondary"
          >
            switch to {s.mode === "music" ? "questions" : "music round"}
          </a>
          <Button variant="link" size="xs" onClick={() => setShowLog((v) => !v)}>
            {showLog ? "hide log" : "log"}
          </Button>
        </div>
        {showLog && (
          <pre className="max-h-40 overflow-y-auto rounded-card-md bg-fill p-2 text-xs leading-tight whitespace-pre-wrap text-fg-muted">
            {s.log.slice(-60).join("\n")}
          </pre>
        )}
      </footer>

      {/* biome-ignore lint/correctness/noRestrictedElements: the photo picker (hidden; the Picture round button opens it — gallery, files or camera) — no primitive for a capture input */}
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void engine.analysePictures(f);
        }}
      />
      {history && (
        <History
          rounds={history}
          live={view.slots.some(Boolean) ? { n: view.n, kind: s.mode, slots: view.slots } : null}
          onClose={() => setHistory(null)}
        />
      )}
    </div>
  );
}
