// The phone screen at a pub quiz: N fixed slots (live = italic, confirmed by the audio = solid), a footer
// that is the Listen / Pause switch, past rounds behind the round label. Music: a waveform per song, the
// answers only after "Reveal answers", then "Save answers" and tap-to-correct.
import type { CaptureRound } from "@boardgames/core/protocol";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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

/** One fixed slot. Tap: expand a question / correct a revealed song. Hold: remove it. */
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
  const [open, setOpen] = useState(false);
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
    <li className="flex min-h-0 flex-1 border-b border-line-soft last:border-b-0">
      <Button
        variant="plain"
        align="start"
        block
        className="items-start gap-3 py-2 text-left"
        onPointerDown={slot ? start : undefined}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onClick={() => {
          if (longPressed.current) return;
          if (mode === "music" && slot?.answer) onCorrect();
          else setOpen((o) => !o);
        }}
      >
        <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-sm text-fg-muted tabular-nums">
          {i + 1}
        </span>
        {mode === "music" ? (
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <Waveform bars={slot?.bars ?? slot?.liveBars ?? []} />
            {slot?.answer && (
              <span className="truncate text-sm text-accent-300">
                {slot.answer.title} <span className="text-fg-muted">· {slot.answer.artist}</span>
                <span className="text-fg-muted">{answerFlags(slot.answer)}</span>
              </span>
            )}
          </span>
        ) : (
          <span
            className={cn(
              "min-w-0 flex-1 text-base leading-snug font-normal sm:text-lg",
              tone,
              !open && "line-clamp-3",
            )}
          >
            {slot ? slot.text : "·"}
          </span>
        )}
      </Button>
    </li>
  );
}

function History({
  rounds,
  live,
  onClose,
}: {
  rounds: CaptureRound[];
  live: { n: number; slots: (Slot | null)[] } | null;
  onClose: () => void;
}) {
  const all = [
    ...rounds.map((r) => ({
      key: `${r.kind}-${r.round}`,
      title: `Round ${r.round}${r.kind === "music" ? " · music" : ""}`,
      slots: r.slots,
    })),
    ...(live ? [{ key: "now", title: `Round ${live.n} · now`, slots: live.slots }] : []),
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
                  <span className="w-5 text-right text-fg-muted">{i + 1}</span>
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

export function CaptureScreen({ mode, slots }: { mode: CaptureMode; slots: number }) {
  const engine = useMemo(() => new CaptureEngine(mode, slots), [mode, slots]);
  const s = useSyncExternalStore(engine.subscribe, engine.snapshot);
  const [history, setHistory] = useState<CaptureRound[] | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void engine.resumeIfRunning().catch((e: Error) => setError(e.message));
    return () => engine.dispose();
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
      if (s.paused || !s.listening) await engine.listen();
      else engine.pause();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const footer = (() => {
    if (s.starting) return "opening the microphones…";
    if (s.mode === "music" && s.music.phase !== "idle" && !s.listening) return null;
    if (s.paused || !s.listening) return `▶ Listen · round ${s.roundNo}`;
    if (s.finishedShown) return `Round ${view.n} complete · listening for round ${s.roundNo}`;
    return `${filled} of ${s.slotsPerRound} · listening · keep in front · tap to pause`;
  })();

  return (
    <div className="flex h-dvh flex-col bg-surface-950 px-4 pt-3 pb-2 select-none">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line pb-2">
        <Button
          variant="plain"
          className="text-lg font-semibold text-fg-strong"
          onClick={async () => setHistory(await engine.history().catch(() => []))}
        >
          Round {view.n}
          {s.mode === "music" ? " · music" : ""}
        </Button>
        <span className="flex min-w-0 items-center gap-2 text-xs text-fg-muted">
          <span
            className={cn(
              "size-2 shrink-0 rounded-full",
              s.level ? "bg-accent-300" : "bg-fill-strong",
            )}
          />
          {s.warn ? (
            <span className="text-amber-400">{s.warn}</span>
          ) : s.missing.length && s.listening ? (
            <Button variant="link" size="xs" onClick={() => void engine.retryMissing()}>
              {s.mics} ·{" "}
              <span className="text-amber-400">{s.missing.join(" + ")} mic off · tap to retry</span>
            </Button>
          ) : (
            <span className="truncate">{s.listening ? s.mics : "paused"}</span>
          )}
          {s.listening && view.slots.some(Boolean) && !view.done && (
            <Button
              variant="link"
              size="xs"
              onClick={() => {
                if (window.confirm(`End round ${view.n} now?`)) engine.finishRound(true);
              }}
            >
              end round
            </Button>
          )}
        </span>
      </header>

      <ol className="flex min-h-0 flex-1 flex-col">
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

      <footer className="flex shrink-0 flex-col gap-1 border-t border-line pt-2">
        {(error || s.music.text) && (
          <p className="text-center text-sm text-fg-secondary">{error ?? s.music.text}</p>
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
            href={`?mode=${s.mode === "music" ? "quiz" : "music"}`}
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

      {history && (
        <History
          rounds={history}
          live={view.slots.some(Boolean) ? { n: view.n, slots: view.slots } : null}
          onClose={() => setHistory(null)}
        />
      )}
    </div>
  );
}
