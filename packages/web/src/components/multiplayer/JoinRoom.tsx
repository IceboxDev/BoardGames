import { ROOM_CODE_LENGTH } from "@boardgames/core/protocol/ws/room";
import { useCallback, useState } from "react";
import { cn } from "../../lib/cn";
import { CompanionIcon, PlusIcon } from "../icons";
import { BriefingCard, BriefingCardRow, SetupBriefing, SetupSection } from "../setup";
import { Button, ErrorAlert, Input, TONE_COLOR, TONE_TEXT } from "../ui";
import { RoomCodePanel } from "./RoomCodePanel";
import { ROOM_CODE_TEXT } from "./room-code";

interface JoinRoomProps {
  title: string;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  /**
   * Board Game Arena, for a game BGA hosts (`null` = it doesn't): the entries
   * built so far. A listed game with neither gets a "Coming soon" card.
   */
  bga: { onPlay?: () => void; onMirror?: () => void } | null;
  error?: string | null;
}

/**
 * The step between the game's main screen and a room's lobby, laid out as the
 * Briefing both of them are: the game's art as the hero, then the ways to
 * play people — open a room, and for a game Board Game Arena hosts, play it
 * there or mirror a BGA tab (or a "Coming soon" BGA card until either is
 * built) — and the code strip a friend types the host's code into, the same
 * strip the lobby shows the code on. Every visitor is signed in, so there is
 * no name prompt; the top bar's back arrow leaves, as on every briefing.
 */
export function JoinRoom({ title, onCreateRoom, onJoinRoom, bga, error }: JoinRoomProps) {
  const [roomCode, setRoomCode] = useState("");
  const code = roomCode.trim().toUpperCase();
  const canJoin = code.length === ROOM_CODE_LENGTH;

  const join = useCallback(() => {
    if (canJoin) onJoinRoom(code);
  }, [canJoin, code, onJoinRoom]);

  return (
    <SetupBriefing title={title} eyebrow="Multiplayer · online room">
      {error && <ErrorAlert message={error} />}

      <SetupSection label="Play with people">
        <BriefingCardRow>
          <BriefingCard
            kind="mode"
            index={0}
            name="Create a room"
            description="Host a table and invite friends with its code or link"
            meta={
              <span className={cn("flex items-center gap-1.5", TONE_TEXT.emerald)}>
                <PlusIcon className="h-3.5 w-3.5" />
                You host
              </span>
            }
            accentColor={TONE_COLOR.emerald}
            onClick={onCreateRoom}
          />
          {bga?.onPlay && (
            <BgaCard
              index={1}
              name="Play on BGA"
              description="Find a Board Game Arena game and play it on this board"
              line="Board Game Arena"
              onClick={bga.onPlay}
            />
          )}
          {bga?.onMirror && (
            <BgaCard
              index={bga.onPlay ? 2 : 1}
              name="Mirror a BGA table"
              description="Follow the table you play in a BGA tab, live on this board"
              line="Your BGA tab"
              onClick={bga.onMirror}
            />
          )}
          {bga && !bga.onPlay && !bga.onMirror && (
            <BgaCard
              index={1}
              name="Play on Board Game Arena"
              description="Board Game Arena hosts this game: playing it from here is on the way"
              line="Board Game Arena"
            />
          )}
        </BriefingCardRow>
      </SetupSection>

      <SetupSection label="Join a friend's room">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            join();
          }}
        >
          <RoomCodePanel
            code={(labelId) => (
              <Input
                aria-labelledby={labelId}
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={roomCode}
                onChange={(e) =>
                  setRoomCode(e.target.value.toUpperCase().slice(0, ROOM_CODE_LENGTH))
                }
                placeholder="ABCDEF"
                maxLength={ROOM_CODE_LENGTH}
                width="auto"
                className={cn(
                  ROOM_CODE_TEXT,
                  "mt-0.5 w-56 max-w-full bg-surface-800/60 px-2 py-1 placeholder:text-fg-disabled",
                )}
              />
            )}
            note="Ask the host for the code, or open the invite link they sent you."
            actions={
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={!canJoin}
                className="min-w-18 justify-center"
              >
                Join
              </Button>
            }
          />
        </form>
      </SetupSection>
    </SetupBriefing>
  );
}

/** A Board Game Arena card: rose, like everything BGA. Without `onClick` it isn't built yet. */
function BgaCard({
  index,
  name,
  description,
  line,
  onClick,
}: {
  index: number;
  name: string;
  description: string;
  line: string;
  onClick?: () => void;
}) {
  return (
    <BriefingCard
      kind="mode"
      index={index}
      name={name}
      description={description}
      meta={
        <span className={cn("flex items-center gap-1.5", TONE_TEXT.rose)}>
          <CompanionIcon className="h-3.5 w-3.5" />
          {line}
        </span>
      }
      accentColor={TONE_COLOR.rose}
      onClick={onClick}
      unavailable={!onClick}
    />
  );
}
