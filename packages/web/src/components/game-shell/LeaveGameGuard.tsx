import { type ReactNode, useEffect, useRef, useState } from "react";
import { useBlocker, useLocation } from "react-router-dom";
import { useGameShell } from "../../hooks/useGameShell";
import { useGoBackTo } from "../../lib/history-trail";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { type LeaveKind, leaveKind, leavesToSetup, SOLO_KEPT_MINUTES } from "./leave-guard";

/**
 * The one guard on leaving a game, mounted once in the game shell (a router
 * supports a single `useBlocker`). Rules in `leave-guard.ts`: a solo game in
 * progress asks Keep playing / Leave for now / End game; a room seat asks
 * before it is given up; a finished game just goes.
 */
export function LeaveGameGuard() {
  const { def, session, game, mp } = useGameShell();
  const goBackTo = useGoBackTo();
  const location = useLocation();

  const soloLive = game.view !== null && game.result === null;
  const roomHeld = mp.roomCode !== null;
  const roomFinished = session.result != null || session.outcome != null;
  const facts = { slug: def.slug, soloLive, roomHeld, roomFinished };

  // A navigation this guard makes itself ("Leave for now" from the setup entry).
  const bypass = useRef(false);
  const here = location.key;
  useEffect(() => {
    if (here) bypass.current = false;
  }, [here]);

  const [asking, setAsking] = useState<{ kind: LeaveKind; toSetup: boolean } | null>(null);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (bypass.current) return false;
    return leaveKind(facts, currentLocation, nextLocation) !== null;
  });

  // Decide once per blocked navigation (the blocker object changes per state).
  const latest = useRef({ facts, location });
  latest.current = { facts, location };
  useEffect(() => {
    if (blocker.state !== "blocked") {
      setAsking(null);
      return;
    }
    const { facts: now, location: from } = latest.current;
    const kind = leaveKind(now, from, blocker.location);
    if (!kind) {
      blocker.proceed();
      return;
    }
    setAsking({ kind, toSetup: leavesToSetup(from, blocker.location) });
  }, [blocker]);

  // A seat or a game in progress also asks before the tab closes or reloads —
  // a room only: a solo game is kept on the server for the player to reopen.
  const roomLive = roomHeld && !roomFinished;
  useEffect(() => {
    if (!roomLive) return;
    function handler(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [roomLive]);

  if (!asking || blocker.state !== "blocked") return null;

  const stay = () => blocker.reset();
  if (asking.kind === "room") {
    return (
      <LeaveDialog
        title="Leave the room?"
        body="Your seat is given up. You can come back with the room code while the room is open."
        onStay={stay}
        stayLabel="Stay"
        actions={
          <Button
            variant="danger"
            onClick={() => {
              session.leaveRoom();
              session.leaveSession();
              blocker.proceed();
            }}
          >
            Leave room
          </Button>
        }
      />
    );
  }
  return (
    <LeaveDialog
      title="Leave this game?"
      body={`It stays open for ${SOLO_KEPT_MINUTES} minutes after you close the page, and as long as the game's menu is open. Singleplayer picks it up where you left off.`}
      onStay={stay}
      stayLabel="Keep playing"
      actions={
        <>
          <Button
            variant="danger"
            onClick={() => {
              game.reset();
              blocker.proceed();
            }}
          >
            End game
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              if (!asking.toSetup) {
                blocker.proceed();
                return;
              }
              // Back from the game lands on its setup screen, which would
              // read as a new game: go on to the menu instead.
              blocker.reset();
              bypass.current = true;
              goBackTo(`/play/${def.slug}`);
            }}
          >
            Leave for now
          </Button>
        </>
      }
    />
  );
}

function LeaveDialog({
  title,
  body,
  onStay,
  stayLabel,
  actions,
}: {
  title: string;
  body: string;
  onStay: () => void;
  stayLabel: string;
  actions: ReactNode;
}) {
  return (
    <Modal size="xs" title={title} onClose={onStay}>
      <p className="text-sm leading-relaxed text-fg-secondary">{body}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>*]:max-sm:w-full">
        {actions}
        <Button variant="primary" onClick={onStay} autoFocus>
          {stayLabel}
        </Button>
      </div>
    </Modal>
  );
}
