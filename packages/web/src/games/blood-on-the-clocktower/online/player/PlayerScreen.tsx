import { CHARACTERS } from "@boardgames/core/games/blood-on-the-clocktower/characters";
import type { PlayerView } from "@boardgames/core/games/blood-on-the-clocktower/online/view";
import { useState } from "react";
import { GameActionBar, type GameMenuItem, GameScreen } from "../../../../components/game-layout";
import { Button, ErrorAlert } from "../../../../components/ui";
import { cn } from "../../../../lib/cn";
import { boardBackdrop } from "../../art";
import { CharacterToken, Emblem } from "../components/Art";
import { ChatRail } from "../components/ChatRail";
import { FloorButton } from "../components/FloorButton";
import { PhaseBanner } from "../components/PhaseBanner";
import { PhaseTrack } from "../components/PhaseTrack";
import { type SquareSeat, TownSquare } from "../components/TownSquare";
import { usePlayer } from "../context";
import {
  clockReachesAt,
  clockWaitsFor,
  dayPartOf,
  executionNews,
  formatCountdown,
  morningNews,
  readyLabelOf,
} from "../day-parts";
import { clockChair, handOf, phaseTitle, seatPicture } from "../helpers";
import { useServerClockSync, useServerNow } from "../server-clock";
import { ClaimDialog, InfoDialog, NominateDialog, WakeDialog } from "./dialogs";
import { YouPanel } from "./YouPanel";

/** The square as this player may see it: the town's knowledge, their own token, and (at the end) the truth. */
function useTownSeats(): SquareSeat[] {
  const { view, pictures } = usePlayer();
  const truth = view.reveal?.grimoire;
  const vote = view.day.vote;
  return view.town.map((t) => {
    const real = truth?.players.find((p) => p.roomSeat === t.seat);
    const character =
      real?.character ??
      t.traveller ??
      (t.seat === view.you ? view.me.shown?.character : undefined);
    return {
      seat: t.seat,
      name: view.names[t.seat] ?? `Player ${t.seat}`,
      alive: t.alive,
      ghostVote: t.ghostVote,
      left: t.left,
      connected: view.connected[t.seat] ?? false,
      ...(character ? { character } : {}),
      notes: t.seat === view.you ? ["you"] : [],
      tone:
        vote?.nominee === t.seat
          ? "nominee"
          : vote?.nominator === t.seat
            ? "nominator"
            : t.seat === view.you
              ? "selected"
              : null,
      hand: handOf(view, t.seat),
      typing: view.floor?.speaker === t.seat,
      picture: seatPicture(pictures, view.names, t.seat),
    };
  });
}

const name = (view: PlayerView, seat: number) => view.names[seat] ?? `Player ${seat}`;

function Eyebrow({ children }: { children: string }) {
  return (
    <span className="text-xs font-bold uppercase tracking-eyebrow text-fg-muted">{children}</span>
  );
}

/** The middle of the square during a nomination: who, the count, and when the clock reaches you. */
function VoteCenter({ view }: { view: PlayerView }) {
  const now = useServerNow();
  const vote = view.day.vote;
  if (!vote) return null;
  const hands = vote.hands.filter(Boolean).length;
  const mine = handOf(view, view.you);
  const reaches = clockReachesAt(view, view.you);
  const part = dayPartOf(view);
  let yours: string;
  if (vote.nominee === view.you) yours = "You're on the block — make your case in the chat.";
  else if (!mine) yours = "You aren't voting on this one.";
  else if (mine.locked || vote.status === "done")
    yours = mine.up ? "Your hand was up. It counts." : "Your hand stayed down.";
  else if (clockWaitsFor(view, view.you)) yours = "The clock waits for you: vote, or pass.";
  else if (vote.waitFor?.includes(view.you)) yours = "The clock stops at you — take your time.";
  else if (reaches !== null)
    yours = `${mine.up ? "Your hand is up" : "Raise your hand to vote"} — the clock reaches you in ${formatCountdown(reaches - now)}.`;
  else yours = mine.up ? "Your hand is up." : "Raise your hand to vote.";
  return (
    <>
      <Eyebrow>
        {part === "defence"
          ? "Accusation and defence"
          : part === "counting"
            ? "Counting"
            : vote.kind === "exile"
              ? "Exile vote"
              : "The vote"}
      </Eyebrow>
      <span className="text-2xl font-black text-fg-strong">
        {name(view, vote.nominator)} → {name(view, vote.nominee)}
      </span>
      <span className="flex items-center gap-2 text-4xl font-black tabular-nums text-amber-200">
        <Emblem emoji="✋" className="h-12 w-auto" />
        {hands}
      </span>
      <span
        className={cn(
          "text-sm",
          mine && !mine.locked && !mine.up && reaches !== null && reaches - now < 4000
            ? "font-semibold text-amber-200"
            : "text-fg-secondary",
        )}
      >
        {yours}
      </span>
    </>
  );
}

/**
 * The reveal on the square: your character and the one button the game waits
 * for. It stays until pressed — the Storyteller begins the night only once
 * everyone has said they've seen theirs.
 */
function RevealCenter({ view }: { view: PlayerView }) {
  const { act } = usePlayer();
  const shown = view.me.shown;
  if (!shown) {
    return (
      <>
        <Emblem emoji="🎭" className="size-16 text-4xl" />
        <span className="text-2xl font-black text-fg-strong">Characters are dealt</span>
        <span className="text-sm text-fg-secondary">The Storyteller is handing them out.</span>
      </>
    );
  }
  const character = CHARACTERS[shown.character];
  return (
    <>
      <Eyebrow>Your character</Eyebrow>
      <CharacterToken character={shown.character} className="size-20" />
      <span className="text-2xl font-black text-fg-strong">{character.name}</span>
      <span className="center-hint max-w-xs text-sm text-fg-secondary">{character.ability}</span>
      {shown.acknowledged ? (
        <span className="text-sm text-fg-muted">Waiting for the others to look at theirs.</span>
      ) : (
        <Button
          size="md"
          variant="solid"
          tone="amber"
          onClick={() => act({ kind: "ack-character" })}
        >
          I've seen my character
        </Button>
      )}
    </>
  );
}

function Center() {
  const { view } = usePlayer();
  const part = dayPartOf(view);
  const vote = view.day.vote;
  switch (part) {
    case "defence":
    case "voting":
    case "counting":
      return <VoteCenter view={view} />;
    case "night":
      return (
        <>
          <Emblem emoji="🌙" className="h-20 w-20 text-4xl" />
          <span className="text-3xl font-black text-fg-strong">{phaseTitle(view)}</span>
          <span className="text-sm text-fg-secondary">
            {view.me.wake
              ? view.me.wake.prompt.kind === "info"
                ? "You are awake. The Storyteller will show you something."
                : "You are awake."
              : "The town sleeps. Close your eyes."}
          </span>
        </>
      );
    case "discussion":
      return (
        <>
          <Eyebrow>{phaseTitle(view)}</Eyebrow>
          <span className="text-3xl font-black text-fg-strong">Discussion</span>
          <span className="text-sm text-fg-secondary">{morningNews(view)}</span>
          <span className="center-hint text-sm text-fg-muted">
            {view.day.timer?.untimed
              ? "Talk in the town square. Nominations open when you're ready."
              : "Talk in the town square. Nominations open when the timer runs out."}
          </span>
        </>
      );
    case "nominations": {
      const nominated = view.day.nominators.includes(view.you);
      return (
        <>
          <Eyebrow>{phaseTitle(view)}</Eyebrow>
          <span className="text-3xl font-black text-fg-strong">Nominations</span>
          {vote?.result && (
            <span className="text-sm text-fg-secondary">
              Last: {vote.result.votes} on {name(view, vote.nominee)} ({vote.result.required}{" "}
              needed) — {vote.result.outcome}.
            </span>
          )}
          <span className="center-hint text-sm text-fg-muted">
            {nominated
              ? "You have nominated today."
              : view.day.timer?.untimed
                ? "Nominate a living player, or end the day when you're ready."
                : "Nominate a living player, or let the timer run out."}
          </span>
        </>
      );
    }
    case "reveal":
      return <RevealCenter view={view} />;
    case "dusk":
      return (
        <>
          <Emblem emoji="🌆" className="h-20 w-20 text-4xl" />
          <span className="text-3xl font-black text-fg-strong">Dusk</span>
          <span className="text-sm text-fg-secondary">
            {executionNews(view) ?? "Nobody is executed today."}
          </span>
        </>
      );
    default:
      return (
        <>
          <span className="text-3xl font-black text-fg-strong">{phaseTitle(view)}</span>
          {view.phase.kind === "ended" && (
            <span className="text-sm text-fg-secondary">{view.phase.reason}</span>
          )}
          {view.stage === "setup" && (
            <span className="text-sm text-fg-secondary">
              The Storyteller is preparing the town.
            </span>
          )}
        </>
      );
  }
}

function ActionBar({ onNominate, onClaim }: { onNominate: () => void; onClaim: () => void }) {
  const { view, endActions } = usePlayer();
  return (
    <GameActionBar
      end={
        view.stage === "play" &&
        view.phase.kind === "day" && (
          <Button size="sm" variant="ghost" onClick={onClaim}>
            Claim an ability…
          </Button>
        )
      }
    >
      <PlayerMoves onNominate={onNominate} />
      {view.stage === "over" &&
        endActions.map((a) => (
          <Button key={a.label} size="sm" variant={a.variant} onClick={a.onClick}>
            {a.label}
          </Button>
        ))}
    </GameActionBar>
  );
}

/** What this player can do right now, and whether there is any of it. */
function usePlayerMoves() {
  const { view } = usePlayer();
  const vote = view.day.vote;
  const me = view.town.find((t) => t.seat === view.you);
  const myHand = handOf(view, view.you);
  const part = dayPartOf(view);
  const open = vote && myHand && !myHand.locked && vote.status !== "done" ? myHand : null;
  // Untimed: no toggling against the clock — the hand stops here and you say it once.
  const untimed = Boolean(vote?.waitFor?.includes(view.you));
  const turn = clockWaitsFor(view, view.you);
  const hand = untimed ? null : open;
  const say = open && turn ? { canRaise: Boolean(me?.alive || me?.ghostVote) } : null;
  const canNominate =
    part === "nominations" && Boolean(me?.alive) && !view.day.nominators.includes(view.you);
  const readyLabel = readyLabelOf(part);
  const ready = (view.day.ready ?? []).includes(view.you);
  return {
    hand,
    say,
    canNominate,
    readyLabel,
    ready,
    any: hand !== null || say !== null || canNominate || Boolean(readyLabel) || Boolean(view.floor),
  };
}

/** The answer-now buttons: the bar's middle; a phone's notice above the phone bar. */
function PlayerMoves({ onNominate }: { onNominate: () => void }) {
  const { act } = usePlayer();
  const { hand, say, canNominate, readyLabel, ready } = usePlayerMoves();
  return (
    <>
      <FloorButton />
      {hand && (
        <Button
          size="md"
          variant="solid"
          tone={hand.up ? "sky" : "amber"}
          onClick={() => act({ kind: "hand", up: !hand.up })}
        >
          {hand.up ? "Lower my hand" : "✋ Raise my hand"}
        </Button>
      )}
      {say && (
        <>
          <Button
            size="md"
            variant="solid"
            tone="amber"
            disabled={!say.canRaise}
            title={say.canRaise ? undefined : "You have used your ghost vote"}
            onClick={() => act({ kind: "hand", up: true, final: true })}
          >
            ✋ Vote
          </Button>
          <Button
            size="md"
            variant="secondary"
            onClick={() => act({ kind: "hand", up: false, final: true })}
          >
            Don't vote
          </Button>
        </>
      )}
      {canNominate && (
        <Button size="sm" variant="solid" tone="rose" onClick={onNominate}>
          Nominate…
        </Button>
      )}
      {readyLabel && (
        <Button
          size="sm"
          variant={ready ? "tinted" : "secondary"}
          tone={ready ? "emerald" : undefined}
          aria-pressed={ready}
          title={
            ready
              ? "Waiting for the others — click to take it back"
              : "Tell the Storyteller you're done with this part of the day"
          }
          onClick={() => act({ kind: "ready", ready: !ready })}
        >
          {ready ? "✓ Ready" : readyLabel}
        </Button>
      )}
    </>
  );
}

/** A player's screen: the town square, who you are, and the town's talk. */
export function PlayerScreen() {
  const { view, error, review } = usePlayer();
  useServerClockSync(view, !review);
  const seats = useTownSeats();
  const [dialog, setDialog] = useState<"nominate" | "claim" | null>(null);
  const [hiddenWake, setHiddenWake] = useState<string | null>(null);
  const unread = view.me.inbox.find((d) => !d.read);
  const wake = view.me.wake;
  const moves = usePlayerMoves();
  // Phones: "Claim an ability…" goes into the ☰ sheet; the answer-now
  // buttons stay in sight above the phone bar.
  const menu: GameMenuItem[] =
    !review && view.stage === "play" && view.phase.kind === "day"
      ? [
          {
            id: "claim",
            label: "Claim an ability…",
            group: "game",
            onSelect: () => setDialog("claim"),
          },
        ]
      : [];

  return (
    <GameScreen
      backdrop={boardBackdrop(view.phase.kind === "night")}
      leftSidebar={
        <div className="flex flex-col gap-3">
          {error && <ErrorAlert message={error} />}
          <YouPanel />
        </div>
      }
      leftSidebarLabel="You"
      sidebar={<ChatRail />}
      sidebarTitle="Town"
      actionBar={
        review ? undefined : (
          <ActionBar onNominate={() => setDialog("nominate")} onClaim={() => setDialog("claim")} />
        )
      }
      menu={menu}
      notice={
        !review && moves.any ? (
          <div className="flex flex-wrap items-center justify-center gap-2 py-1">
            <PlayerMoves onNominate={() => setDialog("nominate")} />
          </div>
        ) : undefined
      }
    >
      <PhaseTrack view={view} />
      <div className="relative flex min-h-0 min-w-0 flex-1">
        <TownSquare
          seats={seats}
          clockAt={clockChair(view)}
          center={<Center />}
          night={view.phase.kind === "night"}
        />
        <PhaseBanner view={view} />
      </div>
      {review ? null : unread ? (
        <InfoDialog key={unread.id} delivery={unread} />
      ) : wake && wake.prompt.kind !== "info" && hiddenWake !== wake.stepId ? (
        // Woken only to be shown something: no dialog of its own — the
        // Storyteller's info opens headed "You are awake" when it comes.
        <WakeDialog key={wake.stepId} onHide={() => setHiddenWake(wake.stepId)} />
      ) : null}
      {dialog === "nominate" && <NominateDialog onClose={() => setDialog(null)} />}
      {dialog === "claim" && <ClaimDialog onClose={() => setDialog(null)} />}
    </GameScreen>
  );
}
