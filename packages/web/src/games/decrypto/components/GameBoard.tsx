import type {
  DecryptoAction,
  DecryptoPlayerView,
  Digit,
  GuessPurpose,
  Team,
} from "@boardgames/core/games/decrypto/types";
import { DecryptoRecordSchema } from "@boardgames/core/protocol";
import { useQuery } from "@tanstack/react-query";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { GameScreen } from "../../../components/game-layout";
import { jsonQuery } from "../../../lib/typed-query";
import { artUrl, artVars } from "../logic/art";
import { COACH_LINES, type CoachTip, coachShows, markCoachSeen, readCoach } from "../logic/coach";
import {
  aiWait,
  draftComplete,
  firstBlankRound,
  fmtClock,
  fmtCode,
  idleViewer,
  lastReveal,
  operatorName,
  teamName,
  teamNames,
} from "../logic/desk";
import {
  AUTO_CONTINUE_MS,
  PACE_LABELS,
  type RevealPace,
  readRevealPace,
  writeRevealPace,
} from "../logic/reveal-pace";
import { revealedOf, type Tone, verdictFor } from "../logic/verdict";
import { CodeScreen } from "./desk/CodeScreen";
import { Lamp, Nixie, RoundCounter, TokenTray } from "./desk/Instruments";
import { HandOver, History, Operators } from "./desk/Rails";
import {
  AdviceCard,
  CoachCard,
  CodeCard,
  DialRow,
  InfoCard,
  type LampRow,
  LastCard,
  StatusLamps,
  Strip,
  TiebreakAdviceCard,
  TiebreakSheet,
  TypingSheet,
} from "./desk/Slot";
import { VerdictBoard, VerdictLines, VerdictStamp } from "./desk/Verdict";
import "./desk/desk.css";

// The Wireless Room: the board is the cipher desk. Token trays and the round
// nixie across the top, the two code screens with their tapes in the middle,
// and the transmission slot along the front, whose fixed box every phase
// fills — the typing sheet, the incoming strip and dials, the reveal. All
// phases run at activePlayer === -1, so every affordance keys off the view's
// `myPending` flags, never `isMyTurn`.

interface GameBoardProps {
  view: DecryptoPlayerView;
  playerNames: (string | null)[];
  images: (string | null)[];
  onAction: (action: DecryptoAction) => void;
  /** Last rule-rejection message from the server, if any. */
  error: string | null;
  /** Forget `error` (the table moved on, so a refusal about the last step is stale). */
  onClearError: () => void;
}

const ORDINALS = ["1st", "2nd", "3rd"];
/** Matches desk.css's `@container dc-desk (max-width: 560px)`. */
const NARROW_DESK_PX = 560;

/** Whether the desk is as narrow as desk.css's container query, measured the same way. */
function useNarrowDesk(): [RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const pad = Number.parseFloat(getComputedStyle(el).paddingLeft) || 0;
      setNarrow(el.clientWidth - 2 * pad <= NARROW_DESK_PX);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, narrow];
}

/** A touch screen with no fine pointer: dials are tapped, not keyed. */
function useCoarsePointer(): boolean {
  const query = "(pointer: coarse)";
  const [coarse, setCoarse] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.(query).matches === true,
  );
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return;
    const on = () => setCoarse(mql.matches);
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);
  return coarse;
}

/** Seconds since `key` last changed — how long the table has waited on this step. */
function useElapsed(key: string): number {
  const since = useRef({ key, at: Date.now() });
  if (since.current.key !== key) since.current = { key, at: Date.now() };
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return Math.max(0, (now - since.current.at) / 1000);
}

function useCountdown(deadlineTs: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadlineTs === null) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [deadlineTs]);
  return deadlineTs === null ? null : Math.max(0, Math.ceil((deadlineTs - now) / 1000));
}

export default function GameBoard({
  view,
  playerNames,
  images,
  onAction,
  error,
  onClearError,
}: GameBoardProps) {
  const formId = useId();
  const [deskRef, narrow] = useNarrowDesk();
  const [side, setSide] = useState<Team>(view.team);
  const [active, setActive] = useState(0);
  const [focusLine, setFocusLine] = useState<number | null>(null);
  const secs = useCountdown(view.clueTimerDeadlineTs);
  const guessSecs = useCountdown(view.guessDeadlineTs);
  const tieSecs = useCountdown(view.tiebreak?.deadlineTs ?? null);
  const touch = useCoarsePointer();
  const [pace, setPace] = useState<RevealPace>(readRevealPace);
  // The tiebreak's four names, once the player edits them (else the team's pencilled notes).
  const [tieWords, setTieWords] = useState<string[] | null>(null);
  const [coach, setCoach] = useState(readCoach);
  // The same query as the debrief's record line: coaching is for an account
  // with no finished game (unknown while it loads, or for a guest: no lines).
  const { data: record } = useQuery({
    queryKey: ["decrypto", "record"],
    queryFn: jsonQuery("/api/games/decrypto/record", DecryptoRecordSchema),
    staleTime: 30_000,
  });
  const waitingOn = aiWait(view);
  const elapsed = useElapsed(`${view.round}-${view.phase}-${view.txIdx}`);
  const idle = idleViewer(view);
  const vars = useMemo(() => artVars() as CSSProperties, []);

  const tx = view.transmissions[view.txIdx] ?? null;
  const myTx =
    view.transmissions.find((t) => t.encryptor === view.seat && !t.resolved && !t.skipped) ?? null;
  const encrypting = view.phase === "clueWriting" && myTx !== null && myTx.code !== null;
  const guessing = view.phase === "guessing" && tx !== null;
  const revealing = view.phase === "reveal" && tx?.resolved != null;
  const purpose: GuessPurpose | null = view.myPending.decode
    ? "decode"
    : view.myPending.intercept
      ? "intercept"
      : null;
  const draft = guessing ? tx.myDraft : null;
  const editable = purpose !== null && draft !== null && guessing;
  const complete = draftComplete(draft);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new transmission or phase starts on the first dial
  useEffect(() => setActive(0), [view.txIdx, view.round, view.phase]);
  // A refusal is about the step it answered: once the table moves on it's stale.
  // biome-ignore lint/correctness/useExhaustiveDependencies: cleared per step, not per render
  useEffect(() => {
    onClearError();
    if (view.phase !== "tiebreak") setTieWords(null);
  }, [view.txIdx, view.round, view.phase]);

  // A narrow desk shows one screen: follow the transmission being worked on.
  useEffect(() => {
    if (view.phase === "guessing" && tx) setSide(tx.team);
    else if (view.phase === "clueWriting") setSide(view.team);
  }, [view.phase, tx, view.team]);

  const pick = (slot: 0 | 1 | 2, digit: Digit) => {
    if (!purpose || !draft) return;
    const elsewhere = draft.findIndex((d, i) => d === digit && i !== slot);
    if (elsewhere >= 0)
      onAction({ kind: "set-draft", purpose, slot: elsewhere as 0 | 1 | 2, digit: null });
    onAction({ kind: "set-draft", purpose, slot, digit });
    setActive(Math.min(2, slot + 1));
  };
  const submitGuess = () => {
    if (purpose && draftComplete(draft)) {
      onAction({ kind: "submit-guess", purpose, code: [...draft] });
    }
  };

  // The reveal stays up until everyone has read it: Continue (or Enter) moves on —
  // or, unless the player asked to stop on it, by itself after the reading beat.
  const continueReveal = () => onAction({ kind: "continue" });
  const tokenReveal =
    revealing && tx?.resolved != null && (tx.resolved.intercepted || tx.resolved.miscommunicated);
  const autoContinue = pace === "never" || (pace === "tokens" && !tokenReveal);
  const choosePace = (next: RevealPace) => {
    setPace(next);
    writeRevealPace(next);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: one timer per reveal on screen
  useEffect(() => {
    if (!autoContinue || !view.myPending.continue) return;
    const id = setTimeout(() => onAction({ kind: "continue" }), AUTO_CONTINUE_MS);
    return () => clearTimeout(id);
  }, [autoContinue, view.myPending.continue, view.round, view.txIdx]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: onAction is stable for the board's life
  useEffect(() => {
    if (!view.myPending.continue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Enter") {
        e.preventDefault();
        onAction({ kind: "continue" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view.myPending.continue]);

  // Keys 1–4 set the active dial, Backspace clears the last, Enter transmits.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pick/submitGuess read the same draft
  useEffect(() => {
    if (!editable || !draft) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[1-4]$/.test(e.key)) {
        e.preventDefault();
        const free = draft.indexOf(null);
        const slot = (draft[active] === null ? active : free >= 0 ? free : active) as 0 | 1 | 2;
        pick(slot, Number(e.key) as Digit);
      } else if (e.key === "Backspace") {
        const last = ([2, 1, 0] as const).find((i) => draft[i] !== null);
        if (last !== undefined && purpose) {
          onAction({ kind: "set-draft", purpose, slot: last, digit: null });
          setActive(last);
        }
      } else if (e.key === "ArrowLeft") setActive((a) => Math.max(0, a - 1));
      else if (e.key === "ArrowRight") setActive((a) => Math.min(2, a + 1));
      else if (e.key === "Enter" && complete) submitGuess();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editable, draft?.join(","), active, complete, purpose]);

  // ── What lights up on the screens
  const lit: [boolean[], boolean[]] = [
    [false, false, false, false],
    [false, false, false, false],
  ];
  let badges: (string | null)[] | null = null;
  if (encrypting && myTx?.code) {
    badges = [null, null, null, null];
    myTx.code.forEach((d, i) => {
      if (badges) badges[d - 1] = ORDINALS[i] ?? null;
    });
    const focused = focusLine === null ? null : myTx.code[focusLine];
    if (focused) lit[view.team][focused - 1] = true;
  }
  if (guessing && tx) {
    const values = draft ?? (tx.team === view.team ? tx.code : null);
    for (const d of values ?? []) if (d) lit[tx.team][d - 1] = true;
  }
  if (revealing && tx?.resolved) for (const d of tx.resolved.code) lit[tx.team][d - 1] = true;

  const interceptorOnly = view.variant === "interceptor";
  // Notes are team talk: a teamed encryptor is locked out until its code is revealed.
  const teamSize = view.seats.filter((s) => s.team === view.team).length;
  const notesLocked =
    teamSize >= 2 && view.seats.find((s) => s.seat === view.seat)?.isEncryptor
      ? "Your team's notes open again once your code is revealed"
      : null;
  const screen = (team: Team) => (
    <CodeScreen
      key={team}
      team={team}
      label={
        team === view.team
          ? `${teamName(view, team)} · your screen`
          : `${teamName(view, team)} · their screen`
      }
      words={team === view.team ? view.myKeywords : null}
      tapes={view.noteSheet[team]}
      lit={lit[team]}
      badges={team === view.team ? badges : null}
      fromRound={firstBlankRound(view)}
      maxRounds={view.maxRounds}
      hidden={narrow && !interceptorOnly && side !== team}
      notes={team === view.team ? undefined : view.rivalNotes}
      onNote={
        team === view.team ? undefined : (digit, text) => onAction({ kind: "note", digit, text })
      }
      notesLocked={notesLocked}
      invite={idle}
      language={view.language}
    />
  );
  const screenTeams: Team[] = interceptorOnly ? [0] : view.team === 0 ? [0, 1] : [1, 0];

  // ── The slot
  const roundTag = `Round ${Math.max(view.round, 1)}`;
  const last = lastReveal(view, revealing ? tx : null);
  let left: ReactNode;
  let mid: ReactNode;
  let right: ReactNode;

  if (view.phase === "clueWriting") {
    const rows: LampRow[] = view.transmissions.map((t) => ({
      label: `${teamName(view, t.team)} clues`,
      state: t.clues || t.skipped ? "done" : "work",
      text: t.clues
        ? t.encryptor === view.seat
          ? "Sent — the line is closed"
          : "Transmitted"
        : t.encryptor === view.seat
          ? "Waiting for your three lines"
          : `${operatorName(view, t.encryptor, playerNames)} is writing…`,
    }));
    // No code card: the typing sheet's lines (digit + keyword, in code order)
    // and the 1st/2nd/3rd badges on the windows already show the code.
    left = <InfoCard eyebrow={roundTag} title={encrypting ? "Your clues" : "Clue writing"} />;
    mid =
      encrypting && myTx ? (
        <TypingSheet
          formId={formId}
          view={view}
          tx={myTx}
          error={error}
          onSubmit={(clues) => onAction({ kind: "submit-clues", clues })}
          onFocusLine={setFocusLine}
        />
      ) : (
        <Strip
          clues={null}
          printKey="idle"
          placeholder={
            waitingOn
              ? `${waitingOn.name} is writing · ${fmtClock(elapsed)} (usually about ${waitingOn.seconds} s). Meanwhile, pencil your guesses at their keywords into the sealed windows.`
              : "The line is quiet — the encryptors are writing"
          }
        />
      );
    const otherTx = view.transmissions.find((t) => t.encryptor !== view.seat && !t.clues);
    right = (
      <>
        <StatusLamps rows={rows} />
        {secs !== null && (
          <div className="dc-timer">
            {artUrl("icon-timer") && <img src={artUrl("icon-timer")} alt="" />}
            <Nixie value={secs} label="Seconds" hot={secs <= 10} />
          </div>
        )}
        {encrypting && myTx && !myTx.clues ? (
          // biome-ignore lint/correctness/noRestrictedElements: the desk's painted transmit key, a game piece
          <button type="submit" form={formId} className="dc-key">
            Transmit clues <kbd>↵</kbd>
          </button>
        ) : (
          <div className="dc-keyplate">
            {encrypting && otherTx ? `Waiting for ${teamName(view, otherTx.team)}` : "Key locked"}
          </div>
        )}
      </>
    );
  } else if ((guessing || revealing) && tx) {
    const t = tx.team;
    const other: Team = t === 0 ? 1 : 0;
    const mine = t === view.team;
    left =
      revealing && tx.resolved ? (
        <CodeCard code={tx.resolved.code} label={`${teamName(view, t)} · ${roundTag}`} flip />
      ) : (
        <InfoCard
          eyebrow={`Incoming ${view.txIdx + 1}/${view.transmissions.length}`}
          icon={artUrl("icon-transmission")}
          title={
            <>
              <span className={`dc-tdot t${t}`} />
              {teamName(view, t)}'s code
            </>
          }
        />
      );
    mid = revealing ? (
      <VerdictBoard view={view} tx={tx} names={(seat) => operatorName(view, seat, playerNames)} />
    ) : (
      <>
        <Strip
          clues={tx.skipped ? null : tx.clues}
          printKey={`${view.round}-${view.txIdx}`}
          placeholder={
            tx.skipped ? "No clues came — the transmission is lost" : "Awaiting transmission…"
          }
        />
        <DialRow
          view={view}
          tx={tx}
          draft={draft}
          active={active}
          editable={editable}
          setActive={setActive}
          onPick={pick}
          touch={touch}
        />
      </>
    );
    let rows: LampRow[];
    if (revealing && tx.resolved) {
      const revealed = revealedOf(view, tx);
      const lamp: Record<Tone, LampRow["state"]> = { good: "done", bad: "bad", neutral: "off" };
      rows = revealed
        ? verdictFor(view, revealed).lines.map((line) => ({
            label: line.title,
            state: lamp[line.tone],
            // The board beside it spells out the numbers.
            text: "",
          }))
        : [];
    } else {
      rows = [
        {
          label: `${teamName(view, t)} decode`,
          state: tx.decodeCommitted ? "done" : "work",
          text: tx.decodeCommitted
            ? "Locked in"
            : mine && view.myPending.decode
              ? "Your call — set the three dials"
              : `${teamNames(view, t, playerNames, tx.encryptor)} decoding…${waitingOn && elapsed >= 3 ? ` ${fmtClock(elapsed)}` : ""}`,
        },
        tx.interceptRequired
          ? {
              label: `${teamName(view, other)} intercept`,
              state: tx.interceptCommitted ? "done" : "work",
              text: tx.interceptCommitted
                ? "Locked in"
                : !mine && view.myPending.intercept
                  ? "Your call — read their tapes"
                  : `${teamNames(view, other, playerNames)} intercepting…${waitingOn && elapsed >= 3 ? ` ${fmtClock(elapsed)}` : ""}`,
            }
          : {
              label: `${teamName(view, other)} intercept`,
              state: "off",
              text: "No interceptions in round 1",
            },
      ];
    }
    let key: ReactNode;
    const proposal = tx.myProposal;
    const others = proposal
      ? proposal.needed.filter((s) => s !== view.seat && !proposal.agreed.includes(s))
      : [];
    if (editable && proposal?.agreed.includes(view.seat) && others.length > 0) {
      key = (
        <div className="dc-keyplate">
          {fmtCode(proposal.code)} — waiting for{" "}
          {others.map((s) => operatorName(view, s, playerNames)).join(", ")} to agree
        </div>
      );
    } else if (editable) {
      // Read the code back on the key itself: what Enter is about to send.
      const verb = !proposal ? "Transmit" : "Agree on";
      const teamOfPeople =
        proposal !== null ||
        view.seats.filter(
          (s) =>
            !s.isAi &&
            !s.away &&
            (purpose === "decode"
              ? s.team === tx.team && s.seat !== tx.encryptor
              : s.team !== tx.team),
        ).length > 1;
      key = (
        // biome-ignore lint/correctness/noRestrictedElements: the desk's painted transmit key, a game piece
        <button
          type="button"
          className="dc-key"
          disabled={!complete}
          onClick={submitGuess}
          title={teamOfPeople ? "Your teammates must agree on the same code" : undefined}
        >
          {complete
            ? `${teamOfPeople && !proposal ? "Propose" : verb} ${fmtCode(draft)}`
            : "Transmit answer"}{" "}
          <kbd>↵</kbd>
        </button>
      );
    } else if (revealing) {
      const next =
        view.txIdx + 1 < view.transmissions.length
          ? `${teamName(view, other)}'s code next`
          : "Round closes next";
      const waiting = view.revealWaiting.map((s) => operatorName(view, s, playerNames));
      key = view.myPending.continue ? (
        <div className="dc-key-stack">
          {/* biome-ignore lint/correctness/noRestrictedElements: the desk's painted transmit key, a game piece */}
          <button type="button" className="dc-key" onClick={continueReveal} title={next}>
            Continue <kbd>↵</kbd>
          </button>
          <label
            className="dc-auto"
            title={`A code you don't stop on moves on by itself after ${AUTO_CONTINUE_MS / 1000} s`}
          >
            Stop on
            {/* biome-ignore lint/correctness/noRestrictedElements: a tiny selector engraved under the key */}
            <select value={pace} onChange={(e) => choosePace(e.target.value as RevealPace)}>
              {(Object.keys(PACE_LABELS) as RevealPace[]).map((p) => (
                <option key={p} value={p}>
                  {PACE_LABELS[p]}
                </option>
              ))}
            </select>
            {autoContinue && <span className="dc-auto-note">· moving on</span>}
          </label>
        </div>
      ) : (
        <div className="dc-keyplate">
          {waiting.length > 0 ? `Waiting for ${waiting.join(", ")}` : next}
        </div>
      );
    } else if (
      purpose === null &&
      (tx.myDraft || (mine && tx.decodeCommitted) || (!mine && tx.interceptCommitted))
    ) {
      key = <div className="dc-keyplate">Locked in — waiting</div>;
    } else {
      key = (
        <div className="dc-keyplate">
          {tx.encryptor === view.seat ? "Your code — you listen" : "Key locked"}
        </div>
      );
    }
    // Ask the AI teammate how it reads the clues (the person still decides).
    const adviser = tx.myAdvice
      ? operatorName(view, tx.myAdvice.by, playerNames)
      : (() => {
          const ai = view.seats.find(
            (s) =>
              s.isAi &&
              (purpose === "decode"
                ? s.team === tx.team && s.seat !== tx.encryptor
                : s.team !== tx.team && s.team === view.team),
          );
          return ai ? operatorName(view, ai.seat, playerNames) : "your AI teammate";
        })();
    right = (
      <>
        <StatusLamps rows={rows} />
        {guessSecs !== null && !revealing && (
          <div className="dc-timer">
            {artUrl("icon-timer") && <img src={artUrl("icon-timer")} alt="" />}
            <Nixie value={guessSecs} label="Seconds" hot={guessSecs <= 15} />
          </div>
        )}
        {editable && tx.canAskTeammate && (
          // biome-ignore lint/correctness/noRestrictedElements: a small brass key beside the transmit key, a game piece
          <button
            type="button"
            className="dc-ask"
            onClick={() => purpose && onAction({ kind: "ask-teammate", purpose })}
          >
            Ask {adviser} for its read
          </button>
        )}
        {key}
      </>
    );
    if (editable && tx.myAdvice) {
      const advice = tx.myAdvice;
      const code = advice.code;
      left = (
        <AdviceCard
          name={adviser}
          advice={advice}
          clues={tx.clues}
          onUse={
            code && purpose
              ? () => {
                  code.forEach((d, i) => {
                    onAction({ kind: "set-draft", purpose, slot: i as 0 | 1 | 2, digit: d });
                  });
                }
              : null
          }
        />
      );
    }
  } else if (view.phase === "tiebreak" && view.tiebreak) {
    const tb = view.tiebreak;
    const rival: Team = view.team === 0 ? 1 : 0;
    const words = tieWords ?? [0, 1, 2, 3].map((i) => view.rivalNotes[i] ?? "");
    const tieAdviser = tb.advice
      ? operatorName(view, tb.advice.by, playerNames)
      : (() => {
          const ai = view.seats.find((x) => x.isAi && x.team === view.team);
          return ai ? operatorName(view, ai.seat, playerNames) : "your AI teammate";
        })();
    const advised = tb.advice?.words ?? null;
    left = tb.advice ? (
      <TiebreakAdviceCard
        name={tieAdviser}
        words={advised}
        onUse={
          advised && view.myPending.nameKeywords
            ? () => setTieWords(words.map((w, i) => advised[i]?.trim() || w))
            : null
        }
      />
    ) : (
      <InfoCard eyebrow="Tiebreak" title="Points are level" text="Name their keywords" />
    );
    mid = (
      <TiebreakSheet
        formId={formId}
        language={view.language}
        words={words}
        onWords={setTieWords}
        columns={(view.noteSheet[rival] ?? []).map((col) => col.map((e) => e.clue))}
        sent={tb.mine}
        error={error}
        onSubmit={(named) => onAction({ kind: "name-keywords", words: named })}
      />
    );
    right = (
      <>
        <StatusLamps
          rows={([0, 1] as Team[]).map((t) => ({
            label: `${teamName(view, t)} answer`,
            state: tb.answered[t] ? "done" : "work",
            text: tb.answered[t] ? "Named" : t === view.team ? "Your team's call" : "Thinking…",
          }))}
        />
        {tieSecs !== null && (
          <div className="dc-timer">
            <Nixie value={tieSecs} label="Seconds" hot={tieSecs <= 15} />
          </div>
        )}
        {tb.canAsk && view.myPending.nameKeywords && (
          // biome-ignore lint/correctness/noRestrictedElements: a small brass key beside the transmit key, a game piece
          <button
            type="button"
            className="dc-ask"
            onClick={() => onAction({ kind: "ask-tiebreak" })}
          >
            Ask {tieAdviser} to name them
          </button>
        )}
        {view.myPending.nameKeywords ? (
          // biome-ignore lint/correctness/noRestrictedElements: the desk's painted transmit key, a game piece
          <button type="submit" form={formId} className="dc-key">
            Name them <kbd>↵</kbd>
          </button>
        ) : (
          <div className="dc-keyplate">Waiting for the other team</div>
        )}
      </>
    );
  } else {
    const summary = view.roundSummaries.find((r) => r.round === view.round);
    left = <InfoCard eyebrow={roundTag} title="Line closed" text="Checking the trays…" />;
    mid = (
      <div className="dc-closing">
        {(summary?.transmissions ?? []).map((t) => {
          const verdict = verdictFor(view, { round: view.round, ...t });
          return (
            <div key={t.team} className="dc-closing-row">
              <span className="who">
                <span className={`dc-tdot t${t.team}`} />
                {teamName(view, t.team)} {fmtCode(t.code)}
              </span>
              <VerdictStamp verdict={verdict} />
              <VerdictLines verdict={verdict} details={false} compact />
            </div>
          );
        })}
      </div>
    );
    right = (
      <>
        <StatusLamps
          rows={[{ label: "Round end", state: "work", text: "Next round in a moment" }]}
        />
        <div className="dc-keyplate">Key locked</div>
      </>
    );
  }

  const litOther = (team: Team) => lit[team].some(Boolean) && side !== team;
  const adviceOnTable =
    (editable && tx?.myAdvice != null) ||
    (view.phase === "tiebreak" && view.tiebreak?.advice != null);
  // One line of coaching the first time the player writes, decodes, intercepts.
  const tip: CoachTip | null =
    encrypting && myTx && !myTx.clues ? "encrypt" : editable ? purpose : null;
  const shownTip =
    !adviceOnTable && coachShows(tip, coach, record ? record.games : null) ? tip : null;
  // A tip is spent once shown: written down at once, gone from the desk when
  // its step ends (or "Got it").
  useEffect(() => {
    if (!shownTip) return;
    markCoachSeen(shownTip);
    return () => setCoach(readCoach());
  }, [shownTip]);

  // The typing and tiebreak sheets show a refusal in their own foot.
  const refusal =
    error && view.phase !== "tiebreak" && !(view.phase === "clueWriting" && encrypting)
      ? error
      : null;

  return (
    <GameScreen
      background="bg-surface-950"
      leftSidebarTitle="Operators"
      leftSidebar={
        <div className="dc-room h-full" style={vars}>
          <Operators
            view={view}
            playerNames={playerNames}
            images={images}
            onChat={(text) => onAction({ kind: "chat", text })}
            onHandOver={(seat) => onAction({ kind: "hand-over", seat })}
          />
        </div>
      }
      sidebar={
        <div className="dc-room" style={vars}>
          <History view={view} />
        </div>
      }
    >
      <div ref={deskRef} className="dc-room dc-desk" style={vars}>
        <div className="dc-felt">
          <span className="dc-screw tl" aria-hidden />
          <span className="dc-screw tr" aria-hidden />
          <div className="dc-instr">
            <TokenTray view={view} team={0} />
            <RoundCounter view={view} />
            <TokenTray view={view} team={1} />
          </div>
          {!interceptorOnly && (
            <div className="dc-side-toggle" role="tablist" aria-label="Code screens">
              {screenTeams.map((team) => (
                // biome-ignore lint/correctness/noRestrictedElements: brass screen selector tabs painted on the desk
                <button
                  key={team}
                  type="button"
                  role="tab"
                  aria-selected={side === team}
                  onClick={() => setSide(team)}
                >
                  <span className={`dc-tdot t${team}`} />
                  {team === view.team ? "Our screen" : `${teamName(view, team)}'s screen`}
                  {litOther(team) && <Lamp state="work" />}
                </button>
              ))}
            </div>
          )}
          <div
            className="dc-screens"
            style={interceptorOnly ? { gridTemplateColumns: "1fr" } : undefined}
          >
            {screenTeams.map(screen)}
          </div>
          {view.seats.some((x) => x.away && !x.standIn && x.seat !== view.seat) && (
            // A dropped person stalls the table: offer the hand-over on the desk
            // itself (on a phone the operators rail is behind a button).
            <div className="dc-presence" role="status">
              {view.seats
                .filter((x) => x.away && !x.standIn && x.seat !== view.seat)
                .map((x) => (
                  <HandOver
                    key={x.seat}
                    view={view}
                    seat={x.seat}
                    name={operatorName(view, x.seat, playerNames)}
                    onHandOver={(seat) => onAction({ kind: "hand-over", seat })}
                  />
                ))}
            </div>
          )}
          <div className="dc-slot">
            <div className="dc-slot-col left">
              {left}
              {/* The teammate's read takes the whole column while it's on the table. */}
              {shownTip ? (
                <CoachCard text={COACH_LINES[shownTip]} onDismiss={() => setCoach(readCoach())} />
              ) : (
                !revealing && !adviceOnTable && <LastCard view={view} last={last} />
              )}
            </div>
            <div className="dc-slot-col mid">
              {mid}
              {refusal && (
                // The server refused the last move: say why where it was made,
                // over the dials, until the next move or step.
                <div className="dc-refusal" role="alert">
                  <span className="dc-stamp red" title={refusal}>
                    ✕ {refusal}
                  </span>
                </div>
              )}
            </div>
            <div className="dc-slot-col right">{right}</div>
          </div>
        </div>
        <div className="dc-edge" aria-hidden />
      </div>
    </GameScreen>
  );
}
