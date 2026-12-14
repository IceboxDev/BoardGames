import { checkClueLegality, normalizeClue } from "@boardgames/core/games/decrypto/rules";
import {
  type EncryptDrillRead,
  EncryptDrillRequestSchema,
  type EncryptDrillResponse,
  EncryptDrillResponseSchema,
} from "@boardgames/core/protocol";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  Eyebrow,
  Input,
  Kbd,
  MicroLabel,
  PageHeader,
  PageMain,
  ProgressBar,
  StatTile,
  Surface,
} from "../../../components/ui";
import { ApiError, apiFetch } from "../../../lib/api-fetch";
import { cn } from "../../../lib/cn";
import { DRILLS } from "./drills.generated";
import {
  type EncryptProgress,
  type EncryptResult,
  encryptOrder,
  encryptVerdict,
  loadEncryptProgress,
  nextEncryptSession,
  recordEncrypt,
  saveEncryptProgress,
  scoreEncrypt,
  summarizeEncrypt,
} from "./encrypt-model";
import { aiLines, aiLineText, type Drill, tierLabel } from "./model";
import { TapeColumn } from "./TapeColumn";

// `/play/decrypto/solo/drills?kind=encrypt` — Encrypt drills. Five real
// positions from AI-vs-AI games, seen from the sender's seat: your keywords,
// the tape your team has already given away, this round's code. Write three
// clues; fixed AI readers take them as a game would (`POST
// /api/games/decrypto/encrypt-drill`), and the clues the AI really sent show
// beside the result for comparison.

const ORDINAL = ["First", "Second", "Third"] as const;

const EMPTY_CLUES: readonly string[] = ["", "", ""];

/** The game's own rule check, before anything is sent (the server checks again). */
function clueProblem(drill: Drill, clues: readonly string[]): string | null {
  if (clues.some((c) => !c.trim())) return null;
  const used = drill.tape.flat().map((l) => normalizeClue(l.clue));
  const legality = checkClueLegality(
    drill.keywords,
    used,
    clues.map((c) => c.trim()) as [string, string, string],
    "en",
  );
  return legality.ok ? null : legality.reason;
}

function ReadColumn({
  title,
  read,
  hits,
  clues,
  keywords,
}: {
  title: string;
  read: EncryptDrillRead;
  hits: readonly boolean[];
  clues: readonly string[];
  keywords: readonly string[];
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <MicroLabel>{title}</MicroLabel>
        <span className="drill-type font-bold text-fg-strong">{read.code.join("-")}</span>
      </div>
      <ul className="flex flex-col gap-1.5">
        {read.code.map((d, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: one line per clue, in code order
          <li key={i} className="flex gap-2 text-sm leading-snug">
            <span
              aria-hidden
              className={cn(
                "w-4 shrink-0 font-semibold",
                hits[i] ? "text-emerald-300" : "text-rose-300",
              )}
            >
              {hits[i] ? "✓" : "✗"}
            </span>
            <span className="sr-only">{hits[i] ? "Right:" : "Wrong:"}</span>
            <span className="min-w-0">
              <span className="drill-type font-bold text-fg-strong">{clues[i]}</span>
              <span className="text-fg-secondary">
                {" "}
                → {d} · {keywords[d - 1]?.toUpperCase()}
              </span>
              {read.reasons[i] ? (
                <span className="block text-fg-muted">{read.reasons[i]}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Reveal({
  drill,
  result,
  read,
}: {
  drill: Drill;
  result: EncryptResult;
  read: EncryptDrillResponse;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, []);
  const verdict = encryptVerdict(result);
  const keywords = drill.keywords ?? [];
  const lines = aiLines(drill);
  return (
    <div ref={ref} className="scroll-mb-24">
      <Surface variant="panel" padding="md" className="flex flex-col gap-4">
        <p
          className={cn(
            "font-semibold text-base",
            verdict.good ? "text-emerald-300" : "text-fg-strong",
          )}
        >
          {verdict.text}.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <ReadColumn
            title={`Your teammate (${read.reader}) read`}
            read={read.decode}
            hits={result.decodeHits}
            clues={result.clues}
            keywords={keywords}
          />
          <ReadColumn
            title={`The interceptor (${read.reader}) read`}
            read={read.intercept}
            hits={result.interceptHits}
            clues={result.clues}
            keywords={keywords}
          />
        </div>
        <div className="flex flex-col gap-1 border-line-soft border-t pt-3 text-sm">
          <MicroLabel>In the real game · for comparison, not the answer</MicroLabel>
          <p className="text-fg-secondary">
            {tierLabel(drill.sender)} sent{" "}
            <span className="drill-type font-bold text-fg-strong">“{drill.clues.join(" / ")}”</span>
            {lines.length > 0 ? `. AI interceptors: ${lines.map(aiLineText).join("; ")}.` : "."}
          </p>
        </div>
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
  results: readonly EncryptResult[];
  progress: EncryptProgress;
  onAgain: () => void;
  onBack: () => void;
}) {
  const s = summarizeEncrypt(results);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Decrypto · Encrypt drills"
        title={`${s.clean} of ${s.drills} transmissions got through clean`}
        subtitle="Clean = your teammate decoded it and the interceptor didn't. Both readers are fixed AIs, so sessions compare."
      />
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Clean" value={`${s.clean}/${s.drills}`} tone="accent" />
        <StatTile label="Decoded" value={`${s.decoded}/${s.drills}`} />
        <StatTile label="Intercepted" value={`${s.intercepted}/${s.drills}`} />
      </div>
      <p className="text-fg-muted text-sm">
        {progress.played} written · {progress.clean} clean in all
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={onAgain}>
          Another {s.drills || 5}
        </Button>
        <Button variant="secondary" onClick={onBack}>
          Back to Decrypto
        </Button>
      </div>
    </div>
  );
}

export function EncryptDrills({ switcher }: { switcher: ReactNode }) {
  const navigate = useNavigate();
  const order = useMemo(() => encryptOrder(DRILLS), []);
  const [initial] = useState(() => {
    const started = nextEncryptSession(order, loadEncryptProgress());
    saveEncryptProgress(started.progress);
    return started;
  });
  const [progress, setProgress] = useState<EncryptProgress>(initial.progress);
  const [session, setSession] = useState<Drill[]>(initial.drills);
  const [index, setIndex] = useState(0);
  const [clues, setClues] = useState<readonly string[]>(EMPTY_CLUES);
  const [tried, setTried] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [reads, setReads] = useState<{ result: EncryptResult; read: EncryptDrillResponse }[]>([]);
  const done = index >= session.length;
  const drill = session[index];
  const current = reads.length > index ? (reads[index] ?? null) : null;
  const inputs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];

  const update = useCallback((p: EncryptProgress) => {
    saveEncryptProgress(p);
    setProgress(p);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: focus the first line of each new drill
  useEffect(() => {
    inputs[0]?.current?.focus({ preventScroll: true });
  }, [index]);

  const problem = drill ? clueProblem(drill, clues) : null;
  const blank = clues.findIndex((c) => !c.trim());

  const submit = async () => {
    if (!drill || current || pending) return;
    setTried(true);
    if (blank >= 0 || problem) return;
    setPending(true);
    setFailure(null);
    const sent = clues.map((c) => c.trim());
    try {
      const read = await apiFetch("/api/games/decrypto/encrypt-drill", {
        method: "POST",
        request: EncryptDrillRequestSchema,
        response: EncryptDrillResponseSchema,
        body: {
          keywords: drill.keywords as [string, string, string, string],
          tape: drill.tape,
          round: drill.round,
          code: drill.code as [1 | 2 | 3 | 4, 1 | 2 | 3 | 4, 1 | 2 | 3 | 4],
          clues: sent as [string, string, string],
        },
      });
      const result = scoreEncrypt(drill, sent, read);
      setReads((rs) => [...rs, { result, read }]);
      update(recordEncrypt(progress, result));
    } catch (err) {
      setFailure(
        err instanceof ApiError ? err.message : "The readers couldn't be reached — try again.",
      );
    } finally {
      setPending(false);
    }
  };

  const next = () => {
    if (!current) return;
    setClues(EMPTY_CLUES);
    setTried(false);
    setFailure(null);
    setIndex((i) => i + 1);
  };

  const again = () => {
    const started = nextEncryptSession(order, progress);
    update(started.progress);
    setSession(started.drills);
    setIndex(0);
    setClues(EMPTY_CLUES);
    setTried(false);
    setReads([]);
  };

  if (done || !drill) {
    return (
      <PageMain width="3xl" className="flex flex-col gap-6 pb-12">
        {switcher}
        <Summary
          results={reads.map((r) => r.result)}
          progress={progress}
          onAgain={again}
          onBack={() => navigate("/play/decrypto")}
        />
      </PageMain>
    );
  }

  const keywords = drill.keywords ?? [];
  const message =
    failure ?? problem ?? (tried && blank >= 0 ? `Line ${blank + 1} needs a clue` : null);

  return (
    <PageMain width="3xl" className="flex flex-col gap-5 pb-12">
      <div className="flex flex-col gap-3">
        {switcher}
        <PageHeader
          size="sm"
          eyebrow="Decrypto · Encrypt drills"
          title="Get it past the interceptor"
          subtitle={`Round ${drill.round} of a real game. Your teammate knows your keywords; the interceptor has only the tape below.`}
        />
        <div className="flex items-center gap-3">
          <ProgressBar
            value={(index + (current ? 1 : 0)) / session.length}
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

      <section aria-label="Your keywords and tape" className="flex flex-col gap-2">
        <Eyebrow size="sm" tone="neutral">
          Your keywords · and every clue the rivals have already seen for each
        </Eyebrow>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {drill.tape.map((lines, i) => (
            <TapeColumn
              // biome-ignore lint/suspicious/noArrayIndexKey: the four keyword columns are positional
              key={i}
              digit={i + 1}
              lines={lines}
              keyword={keywords[i] ?? null}
              hot={drill.code.includes(i + 1)}
            />
          ))}
        </div>
      </section>

      <section aria-label="Your code" className="flex flex-col gap-2">
        <Eyebrow size="sm" tone="neutral">
          Your code {drill.code.join("-")} · one clue per digit, in this order
        </Eyebrow>
        <Surface variant="panel" padding="md" className="flex flex-col gap-3">
          {drill.code.map((d, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: the lines ARE the code's ordered slots
              key={i}
              className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4"
            >
              <span className="flex min-w-0 items-baseline gap-2 sm:w-56 sm:shrink-0">
                <MicroLabel className="shrink-0">{ORDINAL[i]}</MicroLabel>
                <span className="drill-type min-w-0 font-bold text-accent-200 uppercase">
                  {d} · {keywords[d - 1]}
                </span>
              </span>
              {current ? (
                <span className="drill-type font-bold text-fg-strong">
                  {current.result.clues[i]}
                </span>
              ) : (
                <Input
                  ref={inputs[i]}
                  value={clues[i] ?? ""}
                  maxLength={40}
                  autoComplete="off"
                  placeholder="a clue"
                  aria-label={`Clue ${i + 1}, for keyword ${d}`}
                  disabled={pending}
                  onChange={(e) => {
                    const nextClues = [...clues];
                    nextClues[i] = e.target.value;
                    setClues(nextClues);
                    setFailure(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    const empty = [0, 1, 2].find((k) => k > i && !clues[k]?.trim());
                    if (empty !== undefined) inputs[empty]?.current?.focus();
                    else void submit();
                  }}
                />
              )}
            </div>
          ))}
        </Surface>
      </section>

      {current && <Reveal drill={drill} result={current.result} read={current.read} />}

      <div className="flex flex-wrap items-center gap-2">
        {current ? (
          <Button variant="primary" onClick={next} autoFocus>
            {index + 1 < session.length ? "Next drill" : "See the summary"}
          </Button>
        ) : (
          <>
            <Button variant="primary" disabled={pending} onClick={() => void submit()}>
              {pending ? "The readers are reading…" : "Transmit"} <Kbd className="ml-1">Enter</Kbd>
            </Button>
            <span
              className={cn("text-sm", message ? "text-rose-300" : "text-fg-muted")}
              role={message ? "alert" : undefined}
            >
              {message ?? "Enter moves down a line and sends from the last"}
            </span>
          </>
        )}
      </div>
    </PageMain>
  );
}
