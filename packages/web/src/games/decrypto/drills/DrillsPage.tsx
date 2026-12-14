import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  Eyebrow,
  Kbd,
  MicroLabel,
  PageHeader,
  PageMain,
  ProgressBar,
  SegmentedControl,
  StatTile,
  Surface,
} from "../../../components/ui";
import { cn } from "../../../lib/cn";
import { DRILLS } from "./drills.generated";
import "./drills.css";
import { EncryptDrills } from "./EncryptDrills";
import {
  aiLines,
  aiLineText,
  type Drill,
  type DrillDigit,
  type DrillProgress,
  type DrillResult,
  drillOrder,
  EMPTY_GUESS,
  eraseDigit,
  type Guess,
  isCompleteGuess,
  loadProgress,
  pickDigit,
  recordDrill,
  recordSession,
  saveProgress,
  scoreDrill,
  startSession,
  summarize,
  tierLabel,
  typeDigit,
} from "./model";
import { TapeColumn } from "./TapeColumn";

// `/play/decrypto/solo/drills` — Intercept drills. Ten real rival
// transmissions from AI-vs-AI games: read their tape, name the code, see the
// keywords and how the AI interceptors did on the same one.
// `?kind=encrypt` — Encrypt drills (`EncryptDrills.tsx`): the same positions
// from the sender's side.

const DIGITS: readonly DrillDigit[] = [1, 2, 3, 4];
const CLUE_NAMES = ["First", "Second", "Third"] as const;

function ClueRow({
  index,
  clue,
  picked,
  truth,
  revealed,
  onPick,
}: {
  index: number;
  clue: string;
  picked: DrillDigit | null;
  truth: number;
  revealed: boolean;
  onPick: (d: DrillDigit) => void;
}) {
  const right = revealed && picked === truth;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <MicroLabel className="shrink-0">{CLUE_NAMES[index]}</MicroLabel>
        <span className="drill-type min-w-0 font-bold text-base text-fg-strong">{clue}</span>
      </div>
      <div className="flex items-center gap-1.5 sm:shrink-0">
        {DIGITS.map((d) => {
          const isPick = picked === d;
          const isTruth = revealed && d === truth;
          return (
            <Button
              key={d}
              size="md"
              shape="square"
              variant={isTruth || (isPick && !revealed) ? "solid" : isPick ? "tinted" : "secondary"}
              tone={isTruth ? "emerald" : isPick ? (revealed ? "rose" : "accent") : undefined}
              aria-pressed={isPick}
              aria-label={`Clue ${index + 1} means keyword ${d}`}
              disabled={revealed}
              className="h-11 flex-1 justify-center tabular-nums disabled:opacity-100 sm:w-11 sm:flex-none"
              onClick={() => onPick(d)}
            >
              {d}
            </Button>
          );
        })}
        <span
          className={cn(
            "w-5 text-center font-semibold text-lg",
            right ? "text-emerald-300" : "text-rose-300",
          )}
          aria-hidden={!revealed}
        >
          {revealed ? (right ? "✓" : "✗") : ""}
        </span>
      </div>
    </div>
  );
}

function Reveal({ drill, result }: { drill: Drill; result: DrillResult }) {
  const lines = aiLines(drill);
  // On a phone the answer lands below the fold: bring it (and Next) into view.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, []);
  const verdict = result.exact
    ? "Intercepted — the exact code."
    : result.digits === 0
      ? "No digit right."
      : `${result.digits} of 3 digits right.`;
  return (
    <div ref={ref} className="scroll-mb-24">
      <Surface variant="panel" padding="md" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p
            className={cn(
              "font-semibold text-base",
              result.exact ? "text-emerald-300" : "text-fg-strong",
            )}
          >
            {verdict}
          </p>
          <p className="text-fg-secondary text-sm">
            The code was{" "}
            <span className="drill-type font-bold text-fg-strong text-lg">
              {drill.code.join("-")}
            </span>
          </p>
        </div>
        <ul className="flex flex-col gap-0.5 text-fg-secondary text-sm">
          {lines.map((l) => (
            <li key={l.id}>{aiLineText(l)}.</li>
          ))}
        </ul>
      </Surface>
    </div>
  );
}

function Summary({
  results,
  progress,
  onAgain,
  onBack,
}: {
  results: readonly DrillResult[];
  progress: DrillProgress;
  onAgain: () => void;
  onBack: () => void;
}) {
  const s = summarize(results);
  const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
  const ahead = s.exact - s.aiExact;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Decrypto · Intercept drills"
        title={`${s.exact} of ${s.drills} codes cracked`}
        subtitle={
          ahead >= 0.5
            ? `The AIs averaged ${fmt(s.aiExact)} on the same drills — you beat them.`
            : ahead <= -0.5
              ? `The AIs averaged ${fmt(s.aiExact)} on the same drills.`
              : `Level with the AIs, who averaged ${fmt(s.aiExact)} on the same drills.`
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Exact codes" value={`${s.exact}/${s.drills}`} tone="accent" />
        <StatTile label="Digits right" value={`${s.digits}/${s.drills * 3}`} />
        <StatTile label="AIs' exact" value={fmt(s.aiExact)} sub="average, same drills" />
        <StatTile label="AIs' digits" value={fmt(s.aiDigits)} sub="average, same drills" />
      </div>
      <p className="text-fg-muted text-sm">
        Best session {progress.best}/10 · {progress.played} drills played · {progress.seen.length}{" "}
        of {DRILLS.length} seen this pass
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={onAgain}>
          Another 10 <Kbd className="ml-1">Enter</Kbd>
        </Button>
        <Button variant="secondary" onClick={onBack}>
          Back to Decrypto
        </Button>
      </div>
    </div>
  );
}

export type DrillKind = "intercept" | "encrypt";

/** The two kinds of drill, one switch at the head of either page. */
function KindSwitch({ kind, onKind }: { kind: DrillKind; onKind: (k: DrillKind) => void }) {
  return (
    <SegmentedControl<DrillKind>
      aria-label="Kind of drill"
      size="sm"
      selectionMode="tabs"
      value={kind}
      onChange={onKind}
      options={[
        { value: "intercept", label: "Intercept", title: "Crack a rival's code from their tape" },
        {
          value: "encrypt",
          label: "Encrypt",
          title: "Write clues your teammate reads and the interceptor can't",
        },
      ]}
    />
  );
}

export default function DrillsPage() {
  const [params, setParams] = useSearchParams();
  const kind: DrillKind = params.get("kind") === "encrypt" ? "encrypt" : "intercept";
  const switcher = (
    <KindSwitch
      kind={kind}
      onKind={(k) => setParams(k === "encrypt" ? { kind: "encrypt" } : {}, { replace: true })}
    />
  );
  return kind === "encrypt" ? (
    <EncryptDrills switcher={switcher} />
  ) : (
    <InterceptDrills switcher={switcher} />
  );
}

function InterceptDrills({ switcher }: { switcher: ReactNode }) {
  const navigate = useNavigate();
  const order = useMemo(() => drillOrder(DRILLS), []);
  const [initial] = useState(() => {
    const started = startSession(order, loadProgress());
    saveProgress(started.progress);
    return started;
  });
  const [progress, setProgress] = useState<DrillProgress>(initial.progress);
  const [session, setSession] = useState<Drill[]>(initial.drills);
  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState<Guess>(EMPTY_GUESS);
  const [results, setResults] = useState<DrillResult[]>([]);
  const result = results.length > index ? (results[index] ?? null) : null;
  const done = index >= session.length;
  const drill = session[index];

  const update = useCallback((p: DrillProgress) => {
    saveProgress(p);
    setProgress(p);
  }, []);

  const submit = useCallback(() => {
    if (!drill || result || !isCompleteGuess(guess)) return;
    const r = scoreDrill(drill, guess);
    setResults((rs) => [...rs, r]);
    update(recordDrill(progress, r));
  }, [drill, result, guess, progress, update]);

  const next = useCallback(() => {
    if (!result) return;
    setGuess(EMPTY_GUESS);
    const at = index + 1;
    setIndex(at);
    if (at >= session.length) update(recordSession(progress, summarize(results)));
  }, [result, index, session.length, progress, results, update]);

  const again = useCallback(() => {
    const started = startSession(order, progress);
    update(started.progress);
    setSession(started.drills);
    setIndex(0);
    setGuess(EMPTY_GUESS);
    setResults([]);
  }, [order, progress, update]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (done) {
        if (e.key === "Enter") again();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (result) next();
        else submit();
      } else if (!result && e.key === "Backspace") {
        setGuess(eraseDigit);
      } else if (!result && ["1", "2", "3", "4"].includes(e.key)) {
        const d = Number(e.key) as DrillDigit;
        setGuess((g) => typeDigit(g, d));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done, result, again, next, submit]);

  if (done || !drill) {
    return (
      <PageMain width="3xl" className="flex flex-col gap-6 pb-12">
        {switcher}
        <Summary
          results={results}
          progress={progress}
          onAgain={again}
          onBack={() => navigate("/play/decrypto")}
        />
      </PageMain>
    );
  }

  const revealed = result !== null;
  return (
    <PageMain width="3xl" className="flex flex-col gap-5 pb-12">
      <div className="flex flex-col gap-3">
        {switcher}
        <PageHeader
          size="sm"
          eyebrow="Decrypto · Intercept drills"
          title="Crack their code"
          subtitle={`Round ${drill.round} of a real game · sent by ${tierLabel(drill.sender)}. Their keywords are hidden; their tape is public.`}
        />
        <div className="flex items-center gap-3">
          <ProgressBar
            value={(index + (revealed ? 1 : 0)) / session.length}
            label="Drills done"
            tone="accent"
            animate
            className="flex-1"
          />
          <span className="text-fg-muted text-xs tabular-nums">
            {index + 1} / {session.length}
          </span>
        </div>
      </div>

      <section aria-label="Their tape" className="flex flex-col gap-2">
        <Eyebrow size="sm" tone="neutral">
          Their tape · every earlier clue, by keyword
        </Eyebrow>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {drill.tape.map((lines, i) => (
            <TapeColumn
              // biome-ignore lint/suspicious/noArrayIndexKey: the four keyword columns are positional
              key={i}
              digit={i + 1}
              lines={lines}
              keyword={revealed ? (drill.keywords?.[i] ?? null) : null}
              hot={revealed && drill.code.includes(i + 1)}
            />
          ))}
        </div>
      </section>

      <section aria-label="This transmission" className="flex flex-col gap-2">
        <Eyebrow size="sm" tone="neutral">
          This round's transmission · name each clue's keyword
        </Eyebrow>
        <Surface variant="panel" padding="md" className="flex flex-col gap-4">
          {drill.clues.map((clue, i) => (
            <ClueRow
              key={`${drill.id}-${clue}`}
              index={i}
              clue={clue}
              picked={guess[i] ?? null}
              truth={drill.code[i] ?? 0}
              revealed={revealed}
              onPick={(d) => setGuess((g) => pickDigit(g, i, d))}
            />
          ))}
        </Surface>
      </section>

      {result && <Reveal drill={drill} result={result} />}

      <div className="flex flex-wrap items-center gap-2">
        {revealed ? (
          <Button variant="primary" onClick={next}>
            {index + 1 < session.length ? "Next drill" : "See the summary"}
            <Kbd className="ml-1">Enter</Kbd>
          </Button>
        ) : (
          <>
            <Button variant="primary" disabled={!isCompleteGuess(guess)} onClick={submit}>
              Intercept <Kbd className="ml-1">Enter</Kbd>
            </Button>
            <Button
              variant="ghost"
              disabled={guess.every((g) => g === null)}
              onClick={() => setGuess(EMPTY_GUESS)}
            >
              Clear
            </Button>
            <span className="hidden text-fg-muted text-xs sm:inline">
              Keys <Kbd>1</Kbd>–<Kbd>4</Kbd> fill the clues in order, <Kbd>⌫</Kbd> undoes
            </span>
          </>
        )}
      </div>
    </PageMain>
  );
}
