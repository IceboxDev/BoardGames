import { useState } from "react";
import { GameActionBar, type GameMenuItem, GameScreen } from "../../../../components/game-layout";
import {
  Button,
  ErrorAlert,
  Input,
  Modal,
  ModalBody,
  ModalFooter,
  SegmentedControl,
} from "../../../../components/ui";
import { boardBackdrop } from "../../art";
import { ChatRail } from "../components/ChatRail";
import { PhaseBanner } from "../components/PhaseBanner";
import { PhaseTrack } from "../components/PhaseTrack";
import { type Reminder, type SquareSeat, TownSquare } from "../components/TownSquare";
import { useStoryteller } from "../context";
import { type DayPartId, dayPartOf } from "../day-parts";
import { clockChair, handOf, phaseTitle, seatPicture } from "../helpers";
import { useServerClockSync } from "../server-clock";
import { DayScript } from "./DayScript";
import { NightScript } from "./NightScript";
import { SeatSheet } from "./SeatSheet";
import { SetupScript } from "./SetupScript";

/** The Grimoire laid on the town square: every token's truth and reminders. */
function useGrimoireSeats(): SquareSeat[] {
  const { view, pictures } = useStoryteller();
  const state = view.companion;
  if (!state) {
    return (view.setup?.order ?? []).map((seat) => ({
      seat,
      name: view.names[seat] ?? `Player ${seat}`,
      alive: true,
      ghostVote: true,
      connected: view.connected[seat] ?? false,
      picture: seatPicture(pictures, view.names, seat),
    }));
  }
  const awake = new Set(view.wake?.seats ?? []);
  return state.players.flatMap((p) => {
    if (p.roomSeat === undefined) return [];
    const notes: string[] = [];
    const reminders: Reminder[] = [];
    if (p.believedCharacter)
      reminders.push({
        character: p.believedCharacter,
        label: p.character === "lunatic" ? "Thinks Demon" : "Thinks",
      });
    if (p.poisoned) reminders.push({ character: "poisoner", label: "Poisoned" });
    if ((p.drunkNights ?? 0) > 0) reminders.push({ character: "innkeeper", label: "Drunk" });
    if (p.protectedTonight) reminders.push({ character: "monk", label: "Safe" });
    if (p.redHerring) reminders.push({ character: "fortune-teller", label: "Red herring" });
    if (state.players.some((o) => o.butlerMaster === p.seat))
      reminders.push({ character: "butler", label: "Master" });
    if (p.usedAbility) reminders.push({ character: p.character, label: "No ability" });
    if (p.registersDead) reminders.push({ character: "zombuul", label: "Seems dead" });
    const shown = view.shown[p.roomSeat];
    if (view.stage === "reveal" && shown)
      notes.push(shown.acknowledged ? "✓ seen" : "not seen yet");
    const vote = view.day.vote;
    return [
      {
        seat: p.roomSeat,
        name: p.name,
        alive: p.alive,
        ghostVote: p.ghostVote,
        left: p.left ?? false,
        connected: view.connected[p.roomSeat] ?? false,
        character: p.character,
        notes,
        reminders: reminders.slice(0, 3),
        picture: seatPicture(pictures, view.names, p.roomSeat),
        tone: awake.has(p.roomSeat)
          ? "awake"
          : vote?.nominee === p.roomSeat
            ? "nominee"
            : vote?.nominator === p.roomSeat
              ? "nominator"
              : null,
        hand: handOf(view, p.roomSeat),
      },
    ];
  });
}

function EndGameModal({ onClose }: { onClose: () => void }) {
  const { st } = useStoryteller();
  const [winner, setWinner] = useState<"good" | "evil">("good");
  const [reason, setReason] = useState("");
  return (
    <Modal onClose={onClose} size="sm" title="End the game">
      <ModalBody>
        <SegmentedControl
          options={[
            { value: "good", label: "Good wins", tone: "sky" },
            { value: "evil", label: "Evil wins", tone: "rose" },
          ]}
          value={winner}
          onChange={setWinner}
          shape="rounded"
        />
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Why (the town will see this)"
          maxLength={200}
        />
      </ModalBody>
      <ModalFooter>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!reason.trim()}
          onClick={() => {
            st({ kind: "end-game", winner, reason: reason.trim() });
            onClose();
          }}
        >
          End the game
        </Button>
      </ModalFooter>
    </Modal>
  );
}

function RevealScript() {
  const { view } = useStoryteller();
  const state = view.companion;
  if (!state) return null;
  const shown = view.shown.some(Boolean);
  return (
    <div className="flex flex-col gap-2 text-sm text-fg-secondary">
      <p>
        The Grimoire is dealt. Check it on the square — swap any character from a seat's sheet —
        then show everyone their character.
      </p>
      {shown && (
        <p>
          {view.shown.filter((s) => s?.acknowledged).length} of {state.players.length} have looked.
          Begin the first night when everyone has.
        </p>
      )}
    </div>
  );
}

function ActionBar({ onEnd }: { onEnd: () => void }) {
  const { view, st, endActions } = useStoryteller();
  const live = view.stage !== "setup" && view.stage !== "over";
  return (
    <GameActionBar
      end={
        live && (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={!view.undoLabel}
              title={view.undoLabel ?? undefined}
              onClick={() => st({ kind: "undo" })}
            >
              ↶ Undo
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!view.redoLabel}
              title={view.redoLabel ?? undefined}
              onClick={() => st({ kind: "redo" })}
            >
              ↷ Redo
            </Button>
            <Button size="sm" variant="ghost" onClick={onEnd}>
              End game…
            </Button>
          </>
        )
      }
    >
      <PhaseButtons />
      {view.stage === "over" &&
        endActions.map((a) => (
          <Button key={a.label} size="sm" variant={a.variant} onClick={a.onClick}>
            {a.label}
          </Button>
        ))}
    </GameActionBar>
  );
}

/** What moves the game on now (deal, dawn, end the day…): the bar's middle; a phone's notice. */
function PhaseButtons() {
  const { view, st } = useStoryteller();
  const phase = view.phase.kind;
  return (
    <>
      {view.stage === "setup" && (
        <Button
          size="sm"
          variant="solid"
          tone="amber"
          disabled={!view.setup?.bag}
          onClick={() => st({ kind: "deal" })}
        >
          Deal the characters
        </Button>
      )}
      {view.stage === "reveal" && !view.shown.some(Boolean) && (
        <Button
          size="sm"
          variant="solid"
          tone="amber"
          onClick={() => st({ kind: "reveal-characters" })}
        >
          Show everyone their character
        </Button>
      )}
      {view.stage === "reveal" && view.shown.some(Boolean) && (
        <Button size="sm" variant="solid" tone="amber" onClick={() => st({ kind: "begin-night" })}>
          Begin the first night
        </Button>
      )}
      {phase === "night" && (
        <Button size="sm" variant="solid" tone="amber" onClick={() => st({ kind: "dawn" })}>
          Dawn
        </Button>
      )}
      {phase === "day" && (
        <>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => st({ kind: "nominations", open: !view.day.nominationsOpen })}
          >
            {view.day.nominationsOpen ? "Close nominations" : "Open nominations"}
          </Button>
          <Button size="sm" variant="solid" tone="amber" onClick={() => st({ kind: "end-day" })}>
            End the day
          </Button>
        </>
      )}
    </>
  );
}

/** True when `PhaseButtons` has something to show. */
function hasPhaseButtons(view: ReturnType<typeof useStoryteller>["view"]): boolean {
  return (
    view.stage === "setup" ||
    view.stage === "reveal" ||
    view.phase.kind === "night" ||
    view.phase.kind === "day"
  );
}

/** What the Storyteller is doing in each part, under the title in the middle of the square. */
const PART_HINT: Record<DayPartId, string> = {
  setup: "Shape the bag, then deal.",
  reveal: "Show everyone their character, then begin the night.",
  night: "Wake each step from the script on the left.",
  discussion: "Discussion — open nominations when the town is ready.",
  nominations: "Nominations are open.",
  defence: "Accusation and defence — then start the clock.",
  voting: "The clock is going round.",
  counting: "Count the hands.",
  dusk: "Dusk — end the day when ready.",
  over: "",
};

/** The Storyteller's desk: the Grimoire on the square, the script, the town's talk. */
export function StorytellerScreen() {
  const { view, error, st, review } = useStoryteller();
  useServerClockSync(view, !review);
  const seats = useGrimoireSeats();
  const [sheet, setSheet] = useState<number | null>(null);
  const [ending, setEnding] = useState(false);
  const phase = view.phase.kind;
  const live = !review && view.stage !== "setup" && view.stage !== "over";
  // Phones: the bar's Undo / Redo / End game go into the ☰ sheet; what moves
  // the game on now stays in sight above the phone bar.
  const menu: GameMenuItem[] = live
    ? [
        {
          id: "undo",
          label: "Undo",
          group: "game",
          disabled: !view.undoLabel,
          hint: view.undoLabel ?? undefined,
          onSelect: () => st({ kind: "undo" }),
        },
        {
          id: "redo",
          label: "Redo",
          group: "game",
          disabled: !view.redoLabel,
          hint: view.redoLabel ?? undefined,
          onSelect: () => st({ kind: "redo" }),
        },
        {
          id: "end-game",
          label: "End game…",
          group: "game",
          tone: "danger",
          onSelect: () => setEnding(true),
        },
      ]
    : [];

  return (
    <GameScreen
      backdrop={boardBackdrop(view.phase.kind === "night")}
      leftSidebar={
        <div className="flex flex-col gap-3">
          {error && <ErrorAlert message={error} />}
          {view.stage === "setup" ? (
            <SetupScript />
          ) : view.stage === "reveal" ? (
            <RevealScript />
          ) : phase === "night" ? (
            <NightScript />
          ) : phase === "day" ? (
            <DayScript />
          ) : (
            <p className="text-sm text-fg-secondary">
              The game is over. The town sees the whole Grimoire now.
            </p>
          )}
        </div>
      }
      leftSidebarTitle={phaseTitle(view)}
      sidebar={<ChatRail />}
      sidebarTitle="Town"
      actionBar={review ? undefined : <ActionBar onEnd={() => setEnding(true)} />}
      menu={menu}
      notice={
        !review && hasPhaseButtons(view) ? (
          <div className="flex flex-wrap items-center justify-center gap-2 py-1">
            <PhaseButtons />
          </div>
        ) : undefined
      }
    >
      <PhaseTrack view={view} />
      <div className="relative flex min-h-0 min-w-0 flex-1">
        <TownSquare
          seats={seats}
          clockAt={clockChair(view)}
          onSeatClick={view.companion && !review ? setSheet : undefined}
          ariaLabel="The Grimoire"
          night={phase === "night"}
          center={
            <>
              <span className="text-xs font-bold uppercase tracking-eyebrow text-fg-muted">
                Storyteller
              </span>
              <span className="text-3xl font-black text-fg-strong">{phaseTitle(view)}</span>
              <span className="center-hint text-sm text-fg-secondary">
                {PART_HINT[dayPartOf(view)]}
              </span>
              {view.phase.kind === "ended" && (
                <span className="text-sm text-fg-secondary">{view.phase.reason}</span>
              )}
            </>
          }
        />
        <PhaseBanner view={view} />
      </div>
      {sheet !== null && <SeatSheet roomSeat={sheet} onClose={() => setSheet(null)} />}
      {ending && <EndGameModal onClose={() => setEnding(false)} />}
    </GameScreen>
  );
}
