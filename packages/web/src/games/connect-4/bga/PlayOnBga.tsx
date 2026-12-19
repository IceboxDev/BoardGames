import {
  applyConnect4Event,
  type BgaConnect4Fold,
  type BgaConnect4View,
  clockLeft,
  initConnect4Fold,
  toConnect4Record,
  ungradedMoves,
} from "@boardgames/core/games/connect-4/bga/adapter";
import { BGA_BOARD_IDS, BGA_BOARDS, bgaElo } from "@boardgames/core/games/connect-4/bga/options";
import { OPENING_DISCS, seatOf } from "@boardgames/core/games/connect-4/rules";
import type { Seat } from "@boardgames/core/games/connect-4/types";
import {
  BGA_PLAY_BOARDS,
  type BgaAccountStatus,
  type BgaPlayState,
  type BgaPreferences,
} from "@boardgames/core/protocol";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BgaBriefing } from "../../../components/bga/BgaBriefing";
import { useBgaStream } from "../../../components/bga/useBgaStream";
import { GameScreen, PromptRow } from "../../../components/game-layout";
import { SetupSection } from "../../../components/setup";
import {
  Button,
  ErrorAlert,
  Field,
  FieldGroup,
  Input,
  SegmentedControl,
  Surface,
} from "../../../components/ui";
import { useGameShell } from "../../../hooks/useGameShell";
import {
  bgaAnswerMatch,
  bgaCancelQueue,
  bgaMove,
  bgaQueue,
  bgaRematch,
  bgaResign,
  bgaResume,
  bgaSignIn,
  bgaSignOut,
  fetchBgaAccount,
  fetchBgaPlayState,
  fetchBgaPreferences,
  saveBgaPreferences,
} from "../../../lib/bga";
import { cn } from "../../../lib/cn";
import { qk } from "../../../lib/query-keys";
import { AnalysisBoard } from "../components/analysis/AnalysisBoard";
import Connect4Board from "../components/board/Connect4Board";
import { colourInk } from "../components/board/palette";
import { colourName, endWords, openingName } from "../logic/text";

const TABLE_KEY = "bga-play-table";
const BOARD_LABEL: Record<(typeof BGA_PLAY_BOARDS)[number], string> = {
  "7x6": "Classic 7×6",
  "9x8": "9×8",
  "8x9": "8×9",
  "9x9": "9×9",
  "10x10": "10×10",
};

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

/**
 * Play on Board Game Arena from our board: sign in to BGA once (our server
 * keeps only BGA's session), queue for a real-time game, play it here.
 */
export default function PlayOnBga() {
  const navigate = useNavigate();
  const { def } = useGameShell();
  const onBridge = () => navigate(`/play/${def.slug}/mp/bga/mirror`);
  const account = useQuery({ queryKey: qk.bgaAccount(), queryFn: fetchBgaAccount });
  if (account.isPending || account.error) {
    return (
      <BgaBriefing eyebrow="play" blurb={PLAY_BLURB}>
        {account.error ? (
          <ErrorAlert message={message(account.error)} />
        ) : (
          <SetupSection label="Your BGA account" aside="Checking your BGA sign-in…">
            <Surface
              aria-busy="true"
              variant="raised"
              radius="xl"
              padding="none"
              className="h-24 motion-safe:animate-pulse"
            >
              {null}
            </Surface>
          </SetupSection>
        )}
      </BgaBriefing>
    );
  }
  const status = account.data;
  if (!status.available) {
    return (
      <BgaBriefing
        eyebrow="play"
        blurb="Playing BGA games from here isn't set up on this server yet."
      >
        <SetupSection label="Meanwhile">
          <div className="flex">
            <Button variant="secondary" onClick={onBridge}>
              Mirror a BGA table instead
            </Button>
          </div>
        </SetupSection>
      </BgaBriefing>
    );
  }
  if (!status.linked || status.expired)
    return <SignIn expired={status.expired} onBridge={onBridge} />;
  return <Lobby account={status} onBridge={onBridge} />;
}

const PLAY_BLURB = "Real-time Board Game Arena games, played on this board.";

function SignIn({ expired, onBridge }: { expired: boolean; onBridge: () => void }) {
  const client = useQueryClient();
  const userId = useId();
  const passId = useId();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const signIn = useMutation({
    mutationFn: () => bgaSignIn({ username, password }),
    onSuccess: (status) => {
      setPassword("");
      client.setQueryData(qk.bgaAccount(), status);
    },
  });
  return (
    <BgaBriefing
      eyebrow="play"
      blurb={
        expired
          ? "BGA signed you out. Sign in again to keep playing from here."
          : "Sign in to Board Game Arena once, then find games and play them on this board."
      }
    >
      <SetupSection label="Sign in to Board Game Arena">
        <Surface variant="raised" radius="xl" padding="lg">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              signIn.mutate();
            }}
          >
            {signIn.error && <ErrorAlert message={message(signIn.error)} />}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="BGA username or email" htmlFor={userId}>
                <Input
                  id={userId}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field>
              <Field label="BGA password" htmlFor={passId}>
                <Input
                  id={passId}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            </div>
            <p className="text-xs text-fg-muted">
              We send this to BGA once and keep only the session BGA gives back (encrypted), never
              your password. Sign out here any time.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={signIn.isPending || !username.trim() || !password}
                className="max-sm:w-full sm:min-w-64"
              >
                {signIn.isPending ? "Signing in…" : "Sign in to BGA"}
              </Button>
              <Button variant="link" onClick={onBridge}>
                Mirror a BGA table instead
              </Button>
            </div>
          </form>
        </Surface>
      </SetupSection>
    </BgaBriefing>
  );
}

const DEFAULT_PREFS: BgaPreferences = {
  board: "7x6",
  boardFlexible: true,
  opening: "none",
  openingFlexible: true,
};

const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

function Lobby({ account, onBridge }: { account: BgaAccountStatus; onBridge: () => void }) {
  const client = useQueryClient();
  const play = useQuery({
    queryKey: qk.bgaPlayState(),
    queryFn: fetchBgaPlayState,
    refetchInterval: (q) => {
      const s = q.state.data?.state;
      if (s === "accepting" || s === "starting") return 1000;
      return s === "queued" ? 1500 : s === "playing" ? 5000 : false;
    },
  });
  // The member's saved BGA preferences (BGA's lobby keeps them per game).
  const saved = useQuery({ queryKey: qk.bgaPreferences(), queryFn: fetchBgaPreferences });
  const [prefs, setPrefs] = useState<BgaPreferences | null>(null);
  const [estimate, setEstimate] = useState<number | null>(null);
  useEffect(() => {
    if (saved.data && prefs === null) {
      setPrefs(saved.data.preferences);
      setEstimate(saved.data.estimatedSeconds);
    }
  }, [saved.data, prefs]);
  const request = prefs ?? DEFAULT_PREFS;

  const set = (state: BgaPlayState) => client.setQueryData(qk.bgaPlayState(), state);
  const onError = (e: unknown) => {
    if (e instanceof Error && /sign in again|signed you out/i.test(e.message)) {
      void client.invalidateQueries({ queryKey: qk.bgaAccount() });
    }
  };
  // Every change is saved at BGA at once, as its lobby does, so the estimate follows it.
  const save = useMutation({
    mutationFn: saveBgaPreferences,
    onSuccess: (answer) => setEstimate(answer.estimatedSeconds),
    onError,
  });
  const change = (patch: Partial<BgaPreferences>) => {
    const next = { ...request, ...patch };
    setPrefs(next);
    save.mutate(next);
  };
  const queue = useMutation({ mutationFn: () => bgaQueue(request), onSuccess: set, onError });
  const cancel = useMutation({ mutationFn: bgaCancelQueue, onSuccess: set, onError });
  const answer = useMutation({ mutationFn: bgaAnswerMatch, onSuccess: set, onError });
  const resume = useMutation({ mutationFn: bgaResume, onSuccess: set, onError });
  const signOut = useMutation({
    mutationFn: bgaSignOut,
    onSuccess: (status) => client.setQueryData(qk.bgaAccount(), status),
  });
  const state = play.data;

  // Remember the table, so a server restart mid-game picks it back up.
  useEffect(() => {
    if (state?.tableId && (state.state === "playing" || state.state === "starting")) {
      localStorage.setItem(TABLE_KEY, state.tableId);
    }
  }, [state?.tableId, state?.state]);
  const remembered = typeof localStorage !== "undefined" ? localStorage.getItem(TABLE_KEY) : null;

  // A found game waits for an answer: say so in the tab title too (you may be elsewhere).
  const matchWaiting = state?.state === "accepting" && !state.match?.accepted;
  useEffect(() => {
    if (!matchWaiting) return;
    const before = document.title;
    document.title = "Game found! Accept? · Connect 4";
    return () => {
      document.title = before;
    };
  }, [matchWaiting]);

  if (
    state &&
    (state.state === "playing" || state.state === "finished" || state.state === "rematch") &&
    state.sessionId &&
    state.tableId
  ) {
    return (
      <LiveTable
        sessionId={state.sessionId}
        tableId={state.tableId}
        me={account.bgaUserId}
        play={state}
        onState={set}
        onAgain={() => {
          localStorage.removeItem(TABLE_KEY);
          queue.mutate();
        }}
      />
    );
  }

  const busy = queue.isPending || cancel.isPending;
  const waiting =
    state?.state === "queued" || state?.state === "accepting" || state?.state === "starting";
  const error =
    queue.error ??
    cancel.error ??
    answer.error ??
    resume.error ??
    (state?.error ? new Error(state.error) : null);
  const locked = !request.boardFlexible || !request.openingFlexible;
  const choosing = !(state?.state === "accepting" || state?.state === "starting" || waiting);
  return (
    <BgaBriefing
      eyebrow="play"
      blurb={PLAY_BLURB}
      footer={
        choosing ? (
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
            {remembered && (
              <Button
                variant="secondary"
                size="lg"
                onClick={() => resume.mutate(remembered)}
                disabled={resume.isPending}
                className="max-sm:w-full"
              >
                Back to my game in progress
              </Button>
            )}
            <Button
              variant="primary"
              size="lg"
              disabled={busy}
              onClick={() => queue.mutate()}
              className="w-full max-w-sm sm:w-auto sm:min-w-64"
            >
              {queue.isPending ? "Joining the queue…" : "Find a game"}
            </Button>
          </div>
        ) : undefined
      }
    >
      {error && <ErrorAlert message={message(error)} />}
      <SetupSection
        label={choosing ? "Find a game" : "Matchmaking"}
        aside={`Signed in as ${account.bgaUsername ?? "you"}`}
      >
        {state?.state === "accepting" || state?.state === "starting" ? (
          <MatchFound
            state={state}
            busy={answer.isPending}
            onAnswer={(accept) =>
              state.tableId && answer.mutate({ tableId: state.tableId, accept })
            }
          />
        ) : waiting ? (
          <Searching state={state} onCancel={() => cancel.mutate()} busy={busy} />
        ) : (
          <Surface variant="raised" radius="xl" padding="lg" className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <PreferenceRow
                label="Board"
                flexible={request.boardFlexible}
                onFlexible={(boardFlexible) => change({ boardFlexible })}
              >
                <SegmentedControl
                  options={BGA_PLAY_BOARDS.map((b) => ({ value: b, label: BOARD_LABEL[b] }))}
                  value={request.board}
                  onChange={(board) => change({ board })}
                  fullWidth
                  size="sm"
                />
              </PreferenceRow>
              <PreferenceRow
                label="Opening rule"
                flexible={request.openingFlexible}
                onFlexible={(openingFlexible) => change({ openingFlexible })}
              >
                <SegmentedControl
                  options={(["none", "pie", "swap"] as const).map((o) => ({
                    value: o,
                    label: openingName(o),
                  }))}
                  value={request.opening}
                  onChange={(opening) => change({ opening })}
                  fullWidth
                  size="sm"
                />
              </PreferenceRow>
            </div>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-sm text-fg-secondary">
              <span>
                {estimate !== null
                  ? `BGA expects a game in about ${clock(estimate)}`
                  : saved.isPending
                    ? "Reading your BGA preferences…"
                    : ""}
                {save.isPending ? " · saving…" : ""}
              </span>
              {locked && (
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => change({ boardFlexible: true, openingFlexible: true })}
                >
                  Make everything flexible (faster)
                </Button>
              )}
            </div>
          </Surface>
        )}
        <div className="flex justify-between text-sm">
          <Button variant="link" onClick={onBridge}>
            Mirror a BGA table instead
          </Button>
          <Button
            variant="link"
            onClick={() => signOut.mutate()}
            disabled={signOut.isPending || waiting}
          >
            Sign out of BGA
          </Button>
        </div>
      </SetupSection>
    </BgaBriefing>
  );
}

/** One matchmaking option: its choice, and BGA's Flexible / Locked switch. */
function PreferenceRow({
  label,
  flexible,
  onFlexible,
  children,
}: {
  label: string;
  flexible: boolean;
  onFlexible: (flexible: boolean) => void;
  children: ReactNode;
}) {
  return (
    <FieldGroup label={label}>
      <div className="flex flex-col gap-1.5">
        {children}
        <div className="flex items-center gap-2">
          <SegmentedControl
            size="xs"
            options={[
              {
                value: "flex",
                label: "Flexible",
                title: "You may join games that don't match this choice (finds a game faster)",
              },
              {
                value: "strict",
                label: "Locked",
                title: "You only join games that match this choice exactly",
              },
            ]}
            value={flexible ? "flex" : "strict"}
            onChange={(v) => onFlexible(v === "flex")}
          />
          <span className="text-xs text-fg-muted">
            {flexible ? "Other choices are fine too" : "Only this exact choice"}
          </span>
        </div>
      </div>
    </FieldGroup>
  );
}

function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function Searching({
  state,
  onCancel,
  busy,
}: {
  state: BgaPlayState | undefined;
  onCancel: () => void;
  busy: boolean;
}) {
  const now = useNow();
  const waited = state?.queuedAt ? Math.max(0, Math.round((now - state.queuedAt) / 1000)) : 0;
  return (
    <Surface variant="raised" padding="md" className="flex flex-col items-center gap-3 text-center">
      <p className="text-lg font-semibold text-fg-strong">Looking for an opponent…</p>
      <p className="text-sm text-fg-secondary">
        {clock(waited)}
        {state?.estimatedSeconds ? ` · BGA expects about ${clock(state.estimatedSeconds)}` : ""}
      </p>
      <Button variant="secondary" onClick={onCancel} disabled={busy}>
        Cancel
      </Button>
    </Surface>
  );
}

/** BGA found a table: who, with which options, and Accept / Refuse (both must accept). */
function MatchFound({
  state,
  busy,
  onAnswer,
}: {
  state: BgaPlayState;
  busy: boolean;
  onAnswer: (accept: boolean) => void;
}) {
  const now = useNow();
  const match = state.match;
  const size = match?.board
    ? BGA_BOARD_IDS.find((id) => String(BGA_BOARDS[id]) === match.board)
    : undefined;
  const ago = match ? Math.max(0, Math.round((now - match.foundAt) / 1000)) : 0;
  return (
    <Surface variant="raised" padding="md" className="flex flex-col items-center gap-3 text-center">
      <p className="text-lg font-semibold text-fg-strong">
        {match || state.state !== "starting" ? "Game found!" : "Rematch"}
      </p>
      {match ? (
        <>
          <p className="text-sm text-fg-secondary">
            vs{" "}
            <span className="font-semibold text-fg-primary">
              {match.opponent?.name ?? "an opponent"}
            </span>
            {match.opponent?.rank != null ? ` · ${eloText(match.opponent.rank)}` : ""}
            {" · "}
            {size ? BOARD_LABEL[size] : match.board}
            {match.opening ? ` · ${openingName(match.opening)}` : ""}
          </p>
          <p className="text-xs text-fg-muted">
            {match.accepted ? "You accepted" : "Waiting for you"} ·{" "}
            {match.opponentAccepted ? "opponent accepted" : "waiting for the opponent"} · found{" "}
            {ago}s ago
          </p>
        </>
      ) : (
        <p className="text-sm text-fg-secondary">
          {state.state === "starting" ? "Rematch — the table is starting…" : "Reading the table…"}
        </p>
      )}
      {state.state === "starting" || match?.accepted ? (
        <p className="text-sm text-fg-secondary">
          {state.state === "starting"
            ? "Both accepted — the table is starting…"
            : "Waiting for the opponent to accept…"}
        </p>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" disabled={busy || !match} onClick={() => onAnswer(false)}>
            Refuse
          </Button>
          <Button
            variant="primary"
            size="lg"
            disabled={busy || !match}
            onClick={() => onAnswer(true)}
          >
            ✓ Accept
          </Button>
        </div>
      )}
    </Surface>
  );
}

/** A shallow copy, so React sees each folded event (the fold mutates in place). */
function snapshot(view: BgaConnect4View | null): BgaConnect4View | null {
  return view ? { ...view, moves: [...view.moves], seatColour: [...view.seatColour] } : null;
}

/** Whose disc it is: the opener places the opening, the other seat chooses, then colours alternate. */
function turnOf(view: BgaConnect4View): { seat: Seat; choosing: boolean } {
  const discs = OPENING_DISCS[view.opening];
  if (discs > 0 && !view.decision) {
    if (view.moves.length < discs) return { seat: view.firstPlayer, choosing: false };
    if (view.moves.length === discs)
      return { seat: (1 - view.firstPlayer) as Seat, choosing: true };
  }
  return { seat: seatOf(view.seatColour, view.toMove), choosing: false };
}

function LiveTable({
  sessionId,
  tableId,
  me,
  play,
  onState,
  onAgain,
}: {
  sessionId: string;
  tableId: string;
  me: string | null;
  play: BgaPlayState;
  onState: (state: BgaPlayState) => void;
  onAgain: () => void;
}) {
  const finished = play.state === "finished" || play.state === "rematch";
  const fold = useRef<BgaConnect4Fold>(initConnect4Fold());
  const [view, setView] = useState<BgaConnect4View | null>(null);
  useBgaStream(
    sessionId,
    (event) => {
      applyConnect4Event(fold.current, event);
      setView(snapshot(fold.current.view));
    },
    () => {
      fold.current = initConnect4Fold();
      setView(null);
    },
  );
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const names = useMemo(() => view?.players.map((p) => p.name) ?? [], [view]);
  const mySeat = view ? view.players.findIndex((p) => p.id === me) : -1;
  const [confirmResign, setConfirmResign] = useState(false);
  const rematch = useMutation({
    mutationFn: bgaRematch,
    onSuccess: onState,
    onError: (e) => setError(message(e)),
  });
  const resign = useMutation({
    mutationFn: bgaResign,
    onSuccess: () => setConfirmResign(false),
    onError: (e) => setError(message(e)),
  });

  const send = async (
    body: { tableId: string; column: number } | { tableId: string; switch: boolean },
  ) => {
    setSending(true);
    setError(null);
    try {
      await bgaMove(body);
    } catch (e) {
      setError(message(e));
    } finally {
      setSending(false);
    }
  };

  if (!view || view.tableId !== tableId) {
    return (
      <BgaBriefing eyebrow="play" blurb={PLAY_BLURB}>
        <SetupSection label="Matchmaking" aside="The table is starting…">
          <Surface
            aria-busy="true"
            variant="raised"
            radius="xl"
            padding="none"
            className="h-24 motion-safe:animate-pulse"
          >
            {null}
          </Surface>
        </SetupSection>
      </BgaBriefing>
    );
  }

  if (view.finished || finished) {
    const game = toConnect4Record(view);
    return (
      <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 pt-3 lg:px-10">
          <p className="text-sm text-fg-secondary">
            {endWords(game, names).brief} · saved to Match History
          </p>
          <RematchBar
            play={play}
            opponent={names.find((_, seat) => seat !== mySeat) ?? null}
            busy={rematch.isPending}
            onRematch={(action, id) => rematch.mutate({ action, tableId: id })}
            onAgain={onAgain}
          />
        </div>
        {error && <ErrorAlert message={error} className="mx-4 lg:mx-10" />}
        <AnalysisBoard
          key={`${view.tableId}:done`}
          game={game}
          cols={view.cols}
          rows={view.rows}
          popOut={false}
          names={names}
          practiceSeats={mySeat >= 0 ? [mySeat as Seat] : [0, 1]}
          ungraded={ungradedMoves(view)}
        />
      </div>
    );
  }

  const turn = turnOf(view);
  const mine = mySeat >= 0 && turn.seat === mySeat && !sending;
  const heights = Array.from(
    { length: view.cols },
    (_, c) => view.moves.filter((m) => m.column === c).length,
  );
  const droppable =
    mine && !turn.choosing ? heights.flatMap((h, c) => (h < view.rows ? [c] : [])) : [];
  const nextColour = view.moves.length % 2 === 0 ? 0 : 1;
  const who = (seat: number) => (seat === mySeat ? "You" : (names[seat] ?? "Opponent"));
  const players = view.players.map((p, seat) => (
    <span key={p.id} style={{ color: colourInk(view.seatColour[seat]) }} className="font-semibold">
      {who(seat)} ({colourName(view.seatColour[seat])})
    </span>
  ));

  return (
    <GameScreen noPhoneBar contentClassName="items-center">
      <p className="flex flex-wrap items-center justify-center gap-x-3 text-sm text-fg-secondary">
        {players[0]} <Clock view={view} seat={0} /> <span className="text-fg-muted">vs</span>{" "}
        {players[1]} <Clock view={view} seat={1} />
        <span className="text-fg-muted">
          · BGA table {view.tableId} · {view.cols}×{view.rows} · {openingName(view.opening)}
        </span>
        {mySeat >= 0 &&
          (confirmResign ? (
            <span className="flex items-center gap-1">
              <span className="text-fg-primary">Resign this game?</span>
              <Button
                size="xs"
                variant="danger"
                disabled={resign.isPending}
                onClick={() => resign.mutate({ tableId })}
              >
                Yes, resign
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setConfirmResign(false)}>
                No
              </Button>
            </span>
          ) : (
            <Button size="xs" variant="ghost" onClick={() => setConfirmResign(true)}>
              ⚑ Resign
            </Button>
          ))}
      </p>
      <PromptRow
        title={mine ? "Your move" : `${who(turn.seat)} to move`}
        tone={mine ? "active" : "waiting"}
        message={
          turn.choosing
            ? mine
              ? "Keep your colour (drop a disc next) or switch?"
              : "Choosing whether to switch colours"
            : undefined
        }
        pulse={!mine}
      >
        {turn.choosing && mine && (
          <Button size="xs" variant="primary" onClick={() => void send({ tableId, switch: true })}>
            ⇄ Switch colours
          </Button>
        )}
      </PromptRow>
      {error && <ErrorAlert message={error} />}
      <Connect4Board
        cols={view.cols}
        rows={view.rows}
        popOut={false}
        gameIndex={0}
        moves={view.moves}
        winningCells={view.winningCells}
        toMove={nextColour}
        droppable={
          turn.choosing && mine ? heights.flatMap((h, c) => (h < view.rows ? [c] : [])) : droppable
        }
        poppable={[]}
        onDrop={(column) => void send({ tableId, column })}
        className="w-full max-w-3xl"
      />
    </GameScreen>
  );
}

/** A seat's BGA clock: counts down while it runs, red under 20 seconds. */
function Clock({ view, seat }: { view: BgaConnect4View; seat: Seat }) {
  const now = useNow();
  if (!view.clock) return null;
  const left = Math.ceil(clockLeft(view.clock, seat, now));
  const running = view.clock.running === seat;
  return (
    <span
      className={cn(
        "rounded-ui-md px-1.5 font-mono text-xs tabular-nums",
        running ? "bg-fill-strong text-fg-strong" : "text-fg-muted",
        running && left <= 20 && "text-amber-300",
      )}
      title={running ? "Their clock is running" : "Time left"}
    >
      {clock(left)}
    </span>
  );
}

/** After the game: propose a rematch, answer the opponent's, or find another game. */
function RematchBar({
  play,
  opponent,
  busy,
  onRematch,
  onAgain,
}: {
  play: BgaPlayState;
  opponent: string | null;
  busy: boolean;
  onRematch: (action: "propose" | "accept" | "decline" | "cancel", tableId: string) => void;
  onAgain: () => void;
}) {
  const offer = play.rematch;
  const them = offer?.opponent ?? opponent ?? "Your opponent";
  if (offer?.by === "opponent") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-fg-strong">{them} proposes a rematch</span>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => onRematch("decline", offer.tableId)}
        >
          Decline
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={busy}
          onClick={() => onRematch("accept", offer.tableId)}
        >
          ✓ Accept rematch
        </Button>
      </div>
    );
  }
  if (offer?.by === "you") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-fg-secondary">
        <span>
          {offer.opponentJoined
            ? "Rematch accepted — starting…"
            : `Rematch proposed · waiting for ${them} to join`}
        </span>
        {!offer.opponentJoined && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => onRematch("cancel", offer.tableId)}
          >
            Cancel
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {play.tableId && (
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => play.tableId && onRematch("propose", play.tableId)}
        >
          ↻ Propose a rematch
        </Button>
      )}
      <Button variant="primary" size="sm" onClick={onAgain}>
        Find another game
      </Button>
    </div>
  );
}

/** BGA's raw rating as BGA shows it ("Elo 262 · Good"). */
function eloText(raw: number): string {
  const { elo, level } = bgaElo(raw);
  return `Elo ${elo} · ${level}`;
}
