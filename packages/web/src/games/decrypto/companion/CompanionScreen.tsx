import { type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import {
  ChevronDownIcon,
  ClockIcon,
  EyeIcon,
  MinusIcon,
  PlusIcon,
  RedoIcon,
  UndoIcon,
} from "../../../components/icons";
import {
  Badge,
  Button,
  Eyebrow,
  Field,
  IconButton,
  Input,
  MicroLabel,
  PageMain,
  ProgressBar,
  SegmentedControl,
  Surface,
  useConfirm,
} from "../../../components/ui";
import { cn } from "../../../lib/cn";
import { type ArtName, artUrl } from "../logic/art";
import {
  CLUE_MAX,
  cluesByKeyword,
  DEFAULT_NAMES,
  drawCode,
  formatCode,
  type Game,
  type GameAction,
  interceptorTokens,
  MAX_ROUNDS,
  type Mode,
  NAME_MAX,
  points,
  type TeamIndex,
  type TokenKind,
  type Transmission,
  tokenAllowed,
  verdictReason,
  verdictTitle,
} from "./companion-state";
import { useCompanionGame } from "./useCompanionGame";
import { useSandTimer } from "./useSandTimer";

// The Decrypto Companion: one phone beside the physical game. It deals each
// Encryptor's code card (held down to peek, so the phone can be passed
// round), runs the 30-second sand timer, keeps the tokens and the round, and
// calls the game by the rulebook's win / lose / tiebreak rules. Everything
// stays in this phone's storage — no server, no account data.

type Dispatch = (action: GameAction) => void;

export default function CompanionScreen() {
  const [game, dispatch] = useCompanionGame();
  const { confirm, confirmDialog } = useConfirm();

  const reset = async () => {
    const ok = await confirm({
      title: "Start a new game?",
      description: "This game — its round, tokens, codes and clues — is cleared from this phone.",
      confirmLabel: "New game",
      variant: "danger",
    });
    if (ok) dispatch({ type: "reset" });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface-950">
      {game === null ? (
        <NewGame dispatch={dispatch} />
      ) : (
        <Table game={game} dispatch={dispatch} onReset={reset} />
      )}
      {confirmDialog}
    </div>
  );
}

// ── New game ─────────────────────────────────────────────────────────────

const MODE_OPTIONS = [
  { value: "standard" as const, label: "Two teams" },
  { value: "interceptor" as const, label: "3 players" },
];

function NewGame({ dispatch }: { dispatch: Dispatch }) {
  const [mode, setMode] = useState<Mode>("standard");
  const [names, setNames] = useState<[string, string]>(["", ""]);
  const labels: [string, string] =
    mode === "standard" ? ["White team", "Black team"] : ["Encryptor team", "Interceptor"];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <PageMain width="md" padding="comfortable" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <Eyebrow tone="accent">Decrypto · Companion</Eyebrow>
          <p className="text-2xl font-bold text-fg-strong">A game at the table</p>
          <p className="text-sm text-fg-secondary">
            Draws the code cards, runs the sand timer, keeps the tokens and calls the winner. It all
            stays on this phone.
          </p>
        </div>
        <SegmentedControl
          options={MODE_OPTIONS}
          value={mode}
          onChange={setMode}
          size="md"
          shape="rounded"
          selectionMode="toggle"
          aria-label="Game"
        />
        <p className="-mt-3 text-xs text-fg-muted">
          {mode === "standard"
            ? "Two teams of 2–4. Up to 8 rounds: 2 interceptions win, 2 miscommunications lose."
            : "The Interceptor variant: 2 Encryptors against one Interceptor, who needs 2 tokens in 5 rounds."}
        </p>
        {([0, 1] as const).map((i) => (
          <Field key={i} label={labels[i]} htmlFor={`dc-companion-name-${i}`}>
            <Input
              id={`dc-companion-name-${i}`}
              value={names[i]}
              maxLength={NAME_MAX}
              placeholder={DEFAULT_NAMES[mode][i]}
              onChange={(e) => {
                const next: [string, string] = [...names];
                next[i] = e.target.value;
                setNames(next);
              }}
            />
          </Field>
        ))}
        <Button
          variant="primary"
          size="lg"
          block
          onClick={() => dispatch({ type: "new", mode, names })}
        >
          Start the game
        </Button>
      </PageMain>
    </div>
  );
}

// ── The table ────────────────────────────────────────────────────────────

function Table({
  game,
  dispatch,
  onReset,
}: {
  game: Game;
  dispatch: Dispatch;
  onReset: () => void;
}) {
  const timer = useSandTimer();
  const [showLog, setShowLog] = useState(false);
  const lastUndo = game.undo.at(-1);
  const maxRounds = MAX_ROUNDS[game.mode];

  // A new round puts the timer away.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on a new round only
  useEffect(() => timer.stop(), [game.round]);

  return (
    <>
      <div className="shrink-0 border-b border-line-soft px-3 py-2 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-2">
          <header className="flex items-center gap-3">
            <div className="flex min-w-0 flex-1 flex-col">
              <MicroLabel>Round</MicroLabel>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black tabular-nums text-fg-strong">
                  {game.round}
                </span>
                <span className="text-sm text-fg-muted">of {maxRounds}</span>
                <RoundPips round={game.round} max={maxRounds} over={game.phase !== "playing"} />
              </div>
            </div>
            <Button
              variant={timer.running ? "tinted" : "secondary"}
              tone="amber"
              size="md"
              disabled={game.phase !== "playing"}
              onClick={timer.running ? timer.stop : timer.start}
              title="Once one Encryptor has written their clues, the other has 30 seconds"
            >
              <ClockIcon className="h-4 w-4" />
              {timer.running ? "Stop" : "30 s"}
            </Button>
            <IconButton
              size="lg"
              variant="bordered"
              icon={<RedoIcon />}
              aria-label="New game"
              title="New game"
              onClick={onReset}
            />
          </header>
          {timer.running && <SandTimer remainingMs={timer.remainingMs} onRestart={timer.start} />}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PageMain width="6xl" padding="tight" className="flex flex-col gap-3 py-3">
          {game.phase === "keywords" && <KeywordTiebreak game={game} dispatch={dispatch} />}
          {game.phase === "over" && game.verdict && <VerdictPanel game={game} />}

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {game.mode === "standard" ? (
              ([0, 1] as const).map((team) => (
                <TeamPanel key={team} game={game} team={team} dispatch={dispatch} />
              ))
            ) : (
              <>
                <TeamPanel game={game} team={0} dispatch={dispatch} />
                <InterceptorPanel game={game} dispatch={dispatch} />
              </>
            )}
          </div>

          {game.log.length > 0 && (
            <div className="flex flex-col gap-3">
              <Button variant="ghost" size="md" align="start" onClick={() => setShowLog((v) => !v)}>
                <ChevronDownIcon
                  className={cn("h-4 w-4 transition-transform", !showLog && "-rotate-90")}
                />
                Past rounds and clues
              </Button>
              {showLog && <RoundLog game={game} />}
            </div>
          )}
        </PageMain>
      </div>

      <footer className="shrink-0 border-t border-line bg-surface-900 px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <Button
            variant="secondary"
            size="lg"
            disabled={!lastUndo}
            onClick={() => dispatch({ type: "undo" })}
            title={lastUndo ? `Undo ${lastUndo.label}` : "Nothing to undo"}
            className="min-w-0"
          >
            <UndoIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">{lastUndo ? `Undo ${lastUndo.label}` : "Undo"}</span>
          </Button>
          <div className="flex-1" />
          {game.phase === "playing" && (
            <Button
              variant="primary"
              size="lg"
              className="shrink-0"
              onClick={() => dispatch({ type: "endRound" })}
            >
              {game.round === maxRounds ? "End the game" : "End round"}
            </Button>
          )}
        </div>
      </footer>
    </>
  );
}

function RoundPips({ round, max, over }: { round: number; max: number; over: boolean }) {
  return (
    <span className="ml-1 flex items-center gap-1" aria-hidden>
      {Array.from({ length: max }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length pip row
          key={i}
          className={cn(
            "h-1.5 w-3 rounded-full",
            i + 1 < round || (over && i + 1 === round)
              ? "bg-accent-500"
              : i + 1 === round
                ? "bg-accent-300"
                : "bg-fill-strong",
          )}
        />
      ))}
    </span>
  );
}

// ── Sand timer ───────────────────────────────────────────────────────────

function SandTimer({ remainingMs, onRestart }: { remainingMs: number; onRestart: () => void }) {
  const seconds = Math.ceil(remainingMs / 1000);
  const done = remainingMs <= 0;
  return (
    <Surface
      variant="panel"
      padding="md"
      className={cn("flex items-center gap-4", done && "border-amber-400/60")}
      role="timer"
      aria-live="off"
    >
      <span
        className={cn(
          "w-28 text-center text-7xl font-black tabular-nums",
          done ? "text-amber-300" : "text-fg-strong",
        )}
      >
        {done ? "0" : seconds}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span
          className={cn("text-sm font-semibold", done ? "text-amber-300" : "text-fg-secondary")}
        >
          {done ? "Time! Pens down." : "The other Encryptor finishes their clues"}
        </span>
        <ProgressBar value={remainingMs} extent={30_000} tone="amber" size="md" label="Time left" />
        <Button variant="ghost" size="sm" align="start" onClick={onRestart} className="self-start">
          Restart
        </Button>
      </div>
    </Surface>
  );
}

// ── A team ───────────────────────────────────────────────────────────────

function teamArt(game: Game, team: TeamIndex): string | undefined {
  if (game.mode === "interceptor" && team === 1) return artUrl("crest-analyst");
  return artUrl(team === 0 ? "seal-white" : "seal-black");
}

function TeamHeader({ game, team, aside }: { game: Game; team: TeamIndex; aside?: ReactNode }) {
  const art = teamArt(game, team);
  return (
    <div className="flex items-center gap-3">
      {art && <img src={art} alt="" className="h-10 w-10 shrink-0 object-contain" />}
      <span className="min-w-0 flex-1 truncate text-lg font-bold text-fg-strong">
        {game.teams[team].name}
      </span>
      {aside}
    </div>
  );
}

function TeamPanel({ game, team, dispatch }: { game: Game; team: TeamIndex; dispatch: Dispatch }) {
  const t = game.teams[team];
  const transmission = game.transmissions[team];
  const standard = game.mode === "standard";
  return (
    <Surface variant="panel" padding="md" className="flex min-w-0 flex-col gap-4">
      <TeamHeader
        game={game}
        team={team}
        aside={
          standard ? (
            <Badge
              tone={points(t) > 0 ? "emerald" : points(t) < 0 ? "rose" : "neutral"}
              shape="pill"
              title="Tiebreak points: +1 interception, −1 miscommunication"
            >
              {points(t) > 0 ? `+${points(t)}` : points(t)} pts
            </Badge>
          ) : undefined
        }
      />
      {transmission && game.phase === "playing" && (
        <CodeCard
          transmission={transmission}
          disabled={game.phase !== "playing"}
          onDraw={() => dispatch({ type: "draw", team, code: drawCode() })}
          onReveal={(revealed) => dispatch({ type: "reveal", team, revealed })}
        />
      )}
      <div className="flex flex-col gap-2">
        {standard && (
          <TokenRow
            game={game}
            team={team}
            token="interception"
            caption={game.round === 1 ? "Not in round 1" : "2 win the game"}
            dispatch={dispatch}
          />
        )}
        <TokenRow
          game={game}
          team={team}
          token="miscommunication"
          caption={standard ? "2 lose the game" : "Each is a token for the Interceptor"}
          dispatch={dispatch}
        />
      </div>
      {transmission && game.phase === "playing" && (
        <Clues transmission={transmission} team={team} dispatch={dispatch} />
      )}
    </Surface>
  );
}

function InterceptorPanel({ game, dispatch }: { game: Game; dispatch: Dispatch }) {
  const tokens = interceptorTokens(game);
  return (
    <Surface variant="panel" padding="md" className="flex min-w-0 flex-col gap-4">
      <TeamHeader
        game={game}
        team={1}
        aside={
          <Badge tone={tokens >= 2 ? "emerald" : "neutral"} shape="pill">
            {tokens} / 2 tokens
          </Badge>
        }
      />
      <p className="text-sm text-fg-secondary">
        Every interception — and every miscommunication of the Encryptors — gives the Interceptor a
        token. Two by the end of round {MAX_ROUNDS.interceptor} win.
      </p>
      <TokenRow
        game={game}
        team={1}
        token="interception"
        caption={game.round === 1 ? "Not in round 1" : "Code read right"}
        dispatch={dispatch}
      />
    </Surface>
  );
}

const TOKEN_ART: Record<TokenKind, ArtName> = {
  interception: "token-interception",
  miscommunication: "token-miscommunication",
};
const TOKEN_LABEL: Record<TokenKind, string> = {
  interception: "Interceptions",
  miscommunication: "Miscommunications",
};

function TokenRow({
  game,
  team,
  token,
  caption,
  dispatch,
}: {
  game: Game;
  team: TeamIndex;
  token: TokenKind;
  caption: string;
  dispatch: Dispatch;
}) {
  const count = game.teams[team][token === "interception" ? "interceptions" : "miscommunications"];
  const art = artUrl(TOKEN_ART[token]);
  const change = (delta: 1 | -1) => dispatch({ type: "token", team, token, delta });
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="flex w-11 shrink-0 items-center sm:w-14">
        {art &&
          Array.from({ length: Math.max(count, 1) }, (_, i) => (
            <img
              // biome-ignore lint/suspicious/noArrayIndexKey: identical tokens in a stack
              key={i}
              src={art}
              alt=""
              className={cn(
                "h-8 w-8 object-contain sm:h-9 sm:w-9",
                i > 0 && "-ml-6",
                count === 0 && "opacity-25 grayscale",
              )}
            />
          ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-fg-primary">{TOKEN_LABEL[token]}</span>
        <span className="truncate text-xs text-fg-muted">{caption}</span>
      </div>
      <IconButton
        size="lg"
        variant="bordered"
        icon={<MinusIcon />}
        aria-label={`Remove a ${token} token from ${game.teams[team].name}`}
        disabled={!tokenAllowed(game, team, token, -1)}
        onClick={() => change(-1)}
      />
      <span
        className="w-6 text-center text-2xl font-black tabular-nums text-fg-strong"
        aria-live="polite"
      >
        {count}
      </span>
      <IconButton
        size="lg"
        variant="bordered"
        icon={<PlusIcon />}
        aria-label={`Give ${game.teams[team].name} a ${token} token`}
        disabled={!tokenAllowed(game, team, token, 1)}
        onClick={() => change(1)}
      />
    </div>
  );
}

// ── The code card ────────────────────────────────────────────────────────

function CodeDigits({ code }: { code: readonly number[] }) {
  return (
    <span className="flex items-center justify-center gap-3">
      {code.map((d, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a code's positions
          key={i}
          className="flex h-16 w-14 items-center justify-center rounded-ui-lg bg-fill-strong text-5xl font-black tabular-nums text-fg-strong"
        >
          {d}
        </span>
      ))}
    </span>
  );
}

function CodeCard({
  transmission,
  disabled,
  onDraw,
  onReveal,
}: {
  transmission: Transmission;
  disabled: boolean;
  onDraw: () => void;
  onReveal: (revealed: boolean) => void;
}) {
  const [peeking, setPeeking] = useState(false);
  const { code, revealed } = transmission;

  if (code === null)
    return (
      <Button
        variant="secondary"
        size="lg"
        block
        disabled={disabled}
        onClick={onDraw}
        className="h-24 flex-col gap-1 whitespace-normal"
      >
        <span className="text-base font-bold text-fg-strong">Draw code</span>
        <span className="text-xs text-fg-muted">Encryptor only — then hold to peek</span>
      </Button>
    );

  if (revealed)
    return (
      <div className="flex flex-col items-center gap-2">
        <div className="flex h-24 w-full items-center justify-center">
          <CodeDigits code={code} />
        </div>
        <Button variant="ghost" size="sm" onClick={() => onReveal(false)}>
          Hide the code
        </Button>
      </div>
    );

  const hold = (on: boolean) => setPeeking(on);
  const onKey = (e: KeyboardEvent, on: boolean) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      hold(on);
    }
  };
  return (
    <div className="flex flex-col items-center gap-2">
      <Button
        variant="secondary"
        size="lg"
        block
        aria-label={peeking ? `Code ${formatCode(code)}` : "Hold to see the code"}
        className="h-24 touch-none select-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          hold(true);
        }}
        onPointerUp={() => hold(false)}
        onPointerCancel={() => hold(false)}
        onLostPointerCapture={() => hold(false)}
        onBlur={() => hold(false)}
        onKeyDown={(e) => onKey(e, true)}
        onKeyUp={(e) => onKey(e, false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {peeking ? (
          <CodeDigits code={code} />
        ) : (
          <span className="flex items-center gap-2 text-base font-semibold text-fg-secondary">
            <EyeIcon className="h-5 w-5" />
            Hold to see the code
          </span>
        )}
      </Button>
      <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onReveal(true)}>
        Reveal to the table
      </Button>
    </div>
  );
}

// ── Clues ────────────────────────────────────────────────────────────────

function Clues({
  transmission,
  team,
  dispatch,
}: {
  transmission: Transmission;
  team: TeamIndex;
  dispatch: Dispatch;
}) {
  const filled = transmission.clues.some((c) => c.trim() !== "");
  const [open, setOpen] = useState(filled);
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="ghost"
        size="sm"
        align="start"
        onClick={() => setOpen((v) => !v)}
        className="self-start"
      >
        <ChevronDownIcon className={cn("h-4 w-4 transition-transform", !open && "-rotate-90")} />
        This round's clues {filled ? "" : "(optional)"}
      </Button>
      {open &&
        ([0, 1, 2] as const).map((index) => (
          <Input
            key={index}
            value={transmission.clues[index]}
            maxLength={CLUE_MAX}
            placeholder={`Clue ${index + 1}`}
            aria-label={`Clue ${index + 1}`}
            onChange={(e) => dispatch({ type: "clue", team, index, text: e.target.value })}
          />
        ))}
    </div>
  );
}

// ── Tiebreak and verdict ─────────────────────────────────────────────────

const KEYWORD_OPTIONS = [0, 1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }));

function KeywordTiebreak({ game, dispatch }: { game: Game; dispatch: Dispatch }) {
  return (
    <Surface variant="panel" padding="md" className="flex flex-col gap-3 border-amber-400/40">
      <Eyebrow tone="amber">Tiebreak</Eyebrow>
      <p className="text-sm text-fg-secondary">
        Level on points ({points(game.teams[0])} each). Each team names the 4 words they think are
        the other team's keywords. How many did each get right?
      </p>
      {([0, 1] as const).map((team) => (
        <div key={team} className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-fg-primary">{game.teams[team].name}</span>
          <SegmentedControl
            options={KEYWORD_OPTIONS}
            value={game.keywords[team]}
            onChange={(count) => dispatch({ type: "keywords", team, count })}
            size="md"
            shape="rounded"
            selectionMode="toggle"
            tone="amber"
            aria-label={`Keywords ${game.teams[team].name} named`}
          />
        </div>
      ))}
    </Surface>
  );
}

function VerdictPanel({ game }: { game: Game }) {
  const verdict = game.verdict;
  if (!verdict) return null;
  const art =
    verdict.winner === null
      ? artUrl("debrief-points")
      : game.mode === "interceptor"
        ? artUrl(verdict.winner === 1 ? "debrief-cracked" : "debrief-static")
        : artUrl("debrief-cracked");
  return (
    <Surface variant="raised" padding="none" className="overflow-hidden">
      {art && <img src={art} alt="" className="h-32 w-full object-cover opacity-80 sm:h-44" />}
      <div className="flex flex-col gap-1 p-4">
        <Eyebrow tone="emerald">Game over · round {game.round}</Eyebrow>
        <p className="text-3xl font-black text-fg-strong">{verdictTitle(game, verdict)}</p>
        <p className="text-sm text-fg-secondary">{verdictReason(game, verdict)}</p>
        <p className="text-xs text-fg-muted">Got a token wrong? Undo reopens the round.</p>
      </div>
    </Surface>
  );
}

// ── Past rounds ──────────────────────────────────────────────────────────

function RoundLog({ game }: { game: Game }) {
  const teams: TeamIndex[] = game.mode === "standard" ? [0, 1] : [0];
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {teams.map((team) => {
        const columns = cluesByKeyword(game.log, team);
        return (
          <Surface key={team} variant="tile" padding="md" className="flex flex-col gap-3">
            <span className="font-semibold text-fg-strong">{game.teams[team].name}</span>
            <ol className="flex flex-col gap-1 text-sm">
              {game.log.map((round) => {
                const t = round.transmissions[team];
                return (
                  <li key={round.round} className="flex gap-3">
                    <span className="w-6 shrink-0 tabular-nums text-fg-muted">#{round.round}</span>
                    <span className="w-16 shrink-0 font-bold tabular-nums text-fg-primary">
                      {t?.code ? t.code.join("") : "—"}
                    </span>
                    <span className="min-w-0 truncate text-fg-secondary">
                      {t?.clues.filter((c) => c.trim()).join(" · ") || "no clues noted"}
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="grid grid-cols-4 gap-2">
              {columns.map((clues, k) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: the four keyword slots
                  key={k}
                  className="flex min-w-0 flex-col gap-1 border-t border-line pt-1"
                >
                  <MicroLabel>Keyword {k + 1}</MicroLabel>
                  {clues.map((clue, i) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: clues in play order
                      key={i}
                      className="break-words text-xs text-fg-secondary"
                    >
                      {clue}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </Surface>
        );
      })}
    </div>
  );
}
