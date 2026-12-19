import {
  defaultStrategyFor,
  type GameManifest,
  type StrategyInfo,
  strategiesFor,
  type TeamColor,
} from "@boardgames/core/machines/manifest";
import { type RoomSlot, type RoomState, roomSeating } from "@boardgames/core/protocol";
import { type ReactNode, useState } from "react";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useOptionalGameShell } from "../../hooks/useGameShell";
import { cn } from "../../lib/cn";
import { BotIcon, MoreIcon, PlusIcon, ShuffleIcon } from "../icons";
import { SetupBriefing, SetupSection } from "../setup";
import {
  Avatar,
  Badge,
  Button,
  ErrorAlert,
  IconButton,
  MicroLabel,
  Modal,
  ModalBody,
  Surface,
} from "../ui";
import { RoomCodePanel } from "./RoomCodePanel";
import { ROOM_CODE_TEXT } from "./room-code";

// ── The room lobby ──────────────────────────────────────────────────────
//
// Every game's multiplayer lobby, laid out like its solo setup (the Briefing:
// the game's art as a hero, sections, a pinned footer). Three things must read
// at a glance, on a phone first:
//
//   1. the room code, and a one-tap way to send it;
//   2. who sits where — in team games (`manifest.teams`) the seats are grouped
//      into one column per team, each seat saying its job ("Spymaster"), so
//      nobody has to decode alternating seat names;
//   3. what the room is waiting for, right above the one button that matters
//      (Start for the host, Ready for everyone else).
//
// Seat actions (swap, remove an AI, kick) live in a seat sheet behind each
// row's ⋯, so a row is never a strip of crowded controls. The one guest action
// worth a tap — taking a bot's seat — is a button on the bot's row.

interface LobbyProps {
  roomCode: string;
  roomState: RoomState;
  mySlot: number;
  isHost: boolean;
  /** Seat range, role names, teams and the AIs on offer. */
  manifest: GameManifest;
  onStart: () => void;
  onLeave: () => void;
  onKick: (slotIndex: number) => void;
  onToggleReady: () => void;
  onConfigureSlot?: (slotIndex: number, slot: RoomSlot) => void;
  /**
   * Seat swap (see the manifest's `seatNames` / `RoomState.seatOrder`): the
   * host moves anyone; a guest may swap their own slot with an AI-held one.
   */
  onSwapSeats?: (a: number, b: number) => void;
  /** Host-only: deal the filled seats out at random. */
  onShuffleSeats?: () => void;
  error?: string | null;
  /** The game's own lobby options (`lobbyConfigComponent`). */
  children?: ReactNode;
  /** `"wide"`: the game's options take the screen's leftover height (Sky Team's gallery). */
  layout?: "default" | "wide";
  /** Game title for the hero. */
  title?: string;
}

/** One seat row's facts, worked out once for the whole table. */
interface SeatModel {
  slotIndex: number;
  slot: RoomSlot;
  /** In-game seat, or null for an open slot. */
  seat: number | null;
  team: number | null;
  /** The seat's job: its role inside the team, else the manifest's seat name. */
  role?: string;
  isMe: boolean;
}

interface SwapTarget {
  slot: number;
  label: string;
}

export function Lobby({
  roomCode,
  roomState,
  mySlot,
  isHost,
  manifest,
  onStart,
  onLeave,
  onKick,
  onToggleReady,
  onConfigureSlot,
  onSwapSeats,
  onShuffleSeats,
  error,
  children,
  layout = "default",
  title,
}: LobbyProps) {
  const [sheetSlot, setSheetSlot] = useState<number | null>(null);
  const slots = roomState.slots;
  const seating = roomSeating(slots, roomState.seatOrder);
  const filled = seating.length;
  const { min: minSeats, max: maxSeats } = manifest.seats;
  const notReady = slots.filter((s) => s.kind === "human" && !s.ready);
  const allHumansReady = notReady.length === 0;
  const canStart = isHost && allHumansReady && filled >= minSeats;
  const aiOffered = strategiesFor(manifest, filled);
  const hasAi = manifest.strategies.length > 0;
  const teams = manifest.teams;

  const seats: SeatModel[] = slots.map((slot, slotIndex) => {
    const at = seating.indexOf(slotIndex);
    const seat = at < 0 ? null : at;
    const team = seat !== null && teams ? teams.of(seat, filled) : null;
    const role =
      seat === null ? undefined : teams ? teams.role?.(seat, filled) : manifest.seatNames?.[seat];
    return { slotIndex, slot, seat, team, role, isMe: slotIndex === mySlot };
  });
  const seated = seats.filter((s) => s.seat !== null).sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0));
  const open = seats.filter((s) => s.seat === null);

  const nameOfSeat = (s: SeatModel) =>
    s.slot.kind === "human" ? (s.slot.playerName ?? "Player") : "AI";
  const seatTitle = (s: SeatModel) => {
    if (s.seat === null) return "Open seat";
    const team = teams && s.team !== null ? teams.names[s.team] : undefined;
    return [team, s.role].filter(Boolean).join(" ") || `Seat ${s.seat + 1}`;
  };

  // Seat picking for games whose seats are roles at tables of three or more
  // (Codenames: team and spymaster). Two-seat games keep one "Swap roles".
  const seatPicking = Boolean(onSwapSeats && manifest.seatNames && slots.length > 2);
  const swapTargets = (s: SeatModel): SwapTarget[] => {
    if (!seatPicking || s.seat === null) return [];
    if (!isHost && !s.isMe) return [];
    return seated
      .filter((o) => o.slotIndex !== s.slotIndex && (isHost || o.slot.kind === "ai"))
      .map((o) => ({ slot: o.slotIndex, label: `${seatTitle(o)} — ${nameOfSeat(o)}` }));
  };
  const myModel = seats[mySlot];
  /** A guest takes a bot's seat in one tap (their slot swaps with the bot's). */
  const canTakeSeat = (s: SeatModel) =>
    !isHost &&
    seatPicking &&
    s.slot.kind === "ai" &&
    myModel?.seat !== null &&
    myModel?.seat !== undefined;

  const addAi = (slotIndex: number) => {
    const strategy = defaultStrategyFor(manifest, filled + 1);
    onConfigureSlot?.(slotIndex, {
      kind: "ai",
      ...(strategy ? { aiStrategy: strategy } : {}),
      ready: false,
      connected: false,
    });
  };
  const removeAi = (slotIndex: number) =>
    onConfigureSlot?.(slotIndex, { kind: "open", ready: false, connected: false });
  const setStrategy = (s: SeatModel, id: string) => {
    if (s.slot.kind === "ai") onConfigureSlot?.(s.slotIndex, { ...s.slot, aiStrategy: id });
  };

  /** What the host may do to a seat, beyond its row (the seat sheet). */
  const sheetActions = (s: SeatModel) => ({
    swaps: swapTargets(s),
    remove: isHost && s.slotIndex !== 0 && s.slot.kind === "ai" && Boolean(onConfigureSlot),
    kick: isHost && s.slotIndex !== 0 && s.slot.kind === "human",
    levels:
      isHost && s.slotIndex !== 0 && s.slot.kind === "ai" && onConfigureSlot && aiOffered.length > 1
        ? aiOffered
        : [],
  });
  const hasSheet = (s: SeatModel) => {
    const a = sheetActions(s);
    return a.swaps.length > 0 || a.remove || a.kick || a.levels.length > 0;
  };

  const renderSeat = (s: SeatModel) => (
    <SeatRow
      key={`seat-${s.slotIndex}-${s.slot.kind}-${s.slot.playerName ?? ""}`}
      model={s}
      isHostSlot={s.slotIndex === 0}
      strategies={aiOffered}
      onTakeSeat={canTakeSeat(s) ? () => onSwapSeats?.(mySlot, s.slotIndex) : undefined}
      onOpenSheet={hasSheet(s) ? () => setSheetSlot(s.slotIndex) : undefined}
    />
  );

  const twoSeatSwap = isHost && onSwapSeats && manifest.seatNames && slots.length === 2;
  const shuffle = isHost && seatPicking && onShuffleSeats && filled > 1;
  const seatsAside = (
    <span className="tabular-nums">
      {filled} of {minSeats === maxSeats ? maxSeats : `${minSeats}–${maxSeats}`} seats
      {notReady.length > 0 && ` · ${notReady.length} not ready`}
    </span>
  );

  const status = isHost
    ? filled < minSeats
      ? `Need ${minSeats - filled} more ${minSeats - filled === 1 ? "seat" : "seats"}${hasAi ? " — add an AI or wait for friends" : ""}`
      : !allHumansReady
        ? `Waiting for ${listNames(notReady.map((s) => s.playerName ?? "a player"))} to ready up`
        : "Everyone's ready"
    : slots[mySlot]?.ready
      ? "You're ready — the host starts the game"
      : "Ready up when you're set";

  const footer = (
    <LobbyFooter status={status} statusTone={canStart ? "go" : "muted"} onLeave={onLeave}>
      {isHost ? (
        <Button variant="primary" size="lg" block disabled={!canStart} onClick={onStart}>
          Start game
        </Button>
      ) : (
        <Button
          variant={slots[mySlot]?.ready ? "secondary" : "primary"}
          size="lg"
          block
          onClick={onToggleReady}
        >
          {slots[mySlot]?.ready ? "Not ready" : "I'm ready"}
        </Button>
      )}
    </LobbyFooter>
  );

  const sheetModel = sheetSlot === null ? undefined : seats[sheetSlot];

  return (
    <SetupBriefing title={title ?? "Multiplayer"} eyebrow={LOBBY_EYEBROW} footer={footer}>
      <InviteCard roomCode={roomCode} />

      {error && <ErrorAlert message={error} />}

      <SetupSection label="Seats" aside={seatsAside}>
        {teams ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {teams.names.map((name, t) => {
              const members = seated.filter((s) => s.team === t);
              return (
                <TeamColumn
                  key={name}
                  name={name}
                  color={teams.colors[t] ?? "light"}
                  count={members.length}
                >
                  {members.length > 0 ? (
                    members.map(renderSeat)
                  ) : (
                    <li className="px-3 py-4 text-center text-xs text-fg-muted">No one yet</li>
                  )}
                </TeamColumn>
              );
            })}
          </div>
        ) : (
          seated.length > 0 && (
            <ul className="grid gap-2 lg:grid-cols-2">{seated.map(renderSeat)}</ul>
          )
        )}

        {open.length > 0 && (
          <OpenSeats
            count={open.length}
            onAddAi={
              isHost && hasAi && onConfigureSlot && open[0]
                ? () => addAi(open[0]?.slotIndex ?? 0)
                : undefined
            }
          />
        )}

        {(twoSeatSwap || shuffle) && (
          <div className="flex flex-wrap justify-center gap-2">
            {twoSeatSwap && (
              <Button variant="secondary" size="sm" shape="pill" onClick={() => onSwapSeats(0, 1)}>
                ⇅ Swap {manifest.seatNames?.[0]} and {manifest.seatNames?.[1]}
              </Button>
            )}
            {shuffle && (
              <Button variant="secondary" size="sm" shape="pill" onClick={onShuffleSeats}>
                <ShuffleIcon className="h-3.5 w-3.5" />
                {teams ? "Shuffle teams" : "Shuffle seats"}
              </Button>
            )}
          </div>
        )}
      </SetupSection>

      {/* The game's own options. Hidden when the game has none (its config
          component renders nothing). */}
      <div
        className={cn(
          "[&:has([data-lobby-options]:empty)]:hidden",
          layout === "wide" && "flex min-h-0 flex-1 flex-col",
        )}
      >
        <SetupSection
          label={isHost ? "Game options" : "Game options · set by the host"}
          grow={layout === "wide"}
        >
          <div
            data-lobby-options
            className={cn(layout === "wide" && "flex min-h-0 flex-1 flex-col")}
          >
            {children}
          </div>
        </SetupSection>
      </div>

      {sheetModel && (
        <SeatSheet
          title={sheetModel.slot.kind === "human" ? nameOfSeat(sheetModel) : seatTitle(sheetModel)}
          subtitle={sheetModel.slot.kind === "human" ? seatTitle(sheetModel) : "AI player"}
          swaps={sheetActions(sheetModel).swaps}
          canRemove={sheetActions(sheetModel).remove}
          canKick={sheetActions(sheetModel).kick}
          levels={sheetActions(sheetModel).levels}
          level={sheetModel.slot.aiStrategy}
          onLevel={(id) => {
            setStrategy(sheetModel, id);
            setSheetSlot(null);
          }}
          onSwap={(target) => {
            onSwapSeats?.(sheetModel.slotIndex, target);
            setSheetSlot(null);
          }}
          onRemove={() => {
            removeAi(sheetModel.slotIndex);
            setSheetSlot(null);
          }}
          onKick={() => {
            onKick(sheetModel.slotIndex);
            setSheetSlot(null);
          }}
          onClose={() => setSheetSlot(null)}
        />
      )}
    </SetupBriefing>
  );
}

const LOBBY_EYEBROW = "Multiplayer room";

/** The lobby's pinned footer: what the room waits for, then Leave beside the one button that matters. */
function LobbyFooter({
  status,
  statusTone,
  onLeave,
  children,
}: {
  status: ReactNode;
  statusTone: "go" | "muted";
  onLeave: () => void;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-2">
      <p
        className={cn(
          "h-4 truncate text-center text-xs leading-4",
          statusTone === "go" ? "text-emerald-300" : "text-fg-muted",
        )}
        aria-live="polite"
      >
        {status}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" size="lg" onClick={onLeave} className="shrink-0">
          Leave
        </Button>
        {children}
      </div>
    </div>
  );
}

/**
 * The lobby while the room is still being joined (a refresh, or a friend
 * arriving from the invite link): the lobby's own frame — hero, invite strip
 * with the code from the link, the seats section, the footer — so the real
 * lobby fills in without anything moving.
 */
export function LobbyJoining({
  roomCode,
  title,
  onLeave,
}: {
  roomCode: string;
  title?: string;
  onLeave: () => void;
}) {
  return (
    <SetupBriefing
      title={title ?? "Multiplayer"}
      eyebrow={LOBBY_EYEBROW}
      footer={
        <LobbyFooter status={`Joining room ${roomCode}…`} statusTone="muted" onLeave={onLeave}>
          <Button variant="primary" size="lg" block disabled>
            I'm ready
          </Button>
        </LobbyFooter>
      }
    >
      <InviteCard roomCode={roomCode} />
      <SetupSection label="Seats" aside="Joining…">
        <ul className="grid gap-2 lg:grid-cols-2" aria-busy="true" aria-label="Seats loading">
          {[0, 1].map((i) => (
            <Surface
              key={i}
              as="li"
              variant="tile"
              radius="lg"
              padding="none"
              className="min-h-14 motion-safe:animate-pulse"
            >
              {null}
            </Surface>
          ))}
        </ul>
      </SetupSection>
    </SetupBriefing>
  );
}

/** "Ana", "Ana and Bo", "Ana, Bo and 2 more". */
function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

// ---------------------------------------------------------------------------
// Invite
// ---------------------------------------------------------------------------

function InviteCard({ roomCode }: { roomCode: string }) {
  const shell = useOptionalGameShell();
  const code = useCopyToClipboard();
  const link = useCopyToClipboard();
  const url =
    typeof window !== "undefined" && shell
      ? `${window.location.origin}/play/${shell.def.slug}/mp/lobby/${roomCode}`
      : null;
  const share = async () => {
    if (!url) return;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: shell?.def.title, url });
        return;
      } catch {
        // Dismissed or refused — fall back to copying the link.
      }
    }
    await link.copy(url);
  };
  return (
    <RoomCodePanel
      code={() => <span className={cn(ROOM_CODE_TEXT, "select-all")}>{roomCode}</span>}
      note="Friends join with this code from the game's Multiplayer card, or straight from the link."
      actions={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void code.copy(roomCode)}
            className="min-w-18 justify-center"
          >
            {code.copied ? "Copied" : "Copy"}
          </Button>
          {url && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => void share()}
              className="min-w-18 justify-center"
            >
              {link.copied ? "Copied" : "Invite"}
            </Button>
          )}
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Teams and seats
// ---------------------------------------------------------------------------

/** Each team colour: the column's top bar, header tint and swatch. */
const TEAM_STYLE: Record<TeamColor, { bar: string; head: string; swatch: string }> = {
  red: { bar: "bg-rose-400", head: "bg-rose-500/10 text-rose-200", swatch: "bg-rose-400" },
  blue: { bar: "bg-sky-400", head: "bg-sky-500/10 text-sky-200", swatch: "bg-sky-400" },
  light: {
    bar: "bg-fg-strong",
    head: "bg-fill-strong text-fg-strong",
    swatch: "bg-fg-strong",
  },
  dark: {
    bar: "bg-line-strong",
    head: "bg-surface-950 text-fg-secondary",
    swatch: "bg-surface-950 ring-1 ring-line-strong",
  },
  amber: {
    bar: "bg-amber-400",
    head: "bg-amber-400/10 text-amber-200",
    swatch: "bg-amber-400",
  },
  emerald: {
    bar: "bg-emerald-400",
    head: "bg-emerald-500/10 text-emerald-200",
    swatch: "bg-emerald-400",
  },
};

function TeamColumn({
  name,
  color,
  count,
  children,
}: {
  name: string;
  color: TeamColor;
  count: number;
  children: ReactNode;
}) {
  const style = TEAM_STYLE[color];
  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden rounded-card-xl border border-line bg-surface-900/40",
      )}
      aria-label={`${name} team`}
    >
      {/* A flat bar the rounded frame clips, not a thick border fighting the radius. */}
      <span className={cn("h-0.5 w-full shrink-0", style.bar)} aria-hidden="true" />
      <header className={cn("flex items-center gap-2 px-3 py-2", style.head)}>
        <span
          className={cn("h-2.5 w-2.5 shrink-0 rounded-full", style.swatch)}
          aria-hidden="true"
        />
        <h3 className="text-sm font-bold tracking-tight">{name}</h3>
        <span className="ml-auto text-xs tabular-nums opacity-80">
          {count} {count === 1 ? "player" : "players"}
        </span>
      </header>
      <ul className="flex flex-col gap-1.5 p-2">{children}</ul>
    </section>
  );
}

function SeatRow({
  model,
  isHostSlot,
  strategies,
  onTakeSeat,
  onOpenSheet,
}: {
  model: SeatModel;
  isHostSlot: boolean;
  strategies: readonly StrategyInfo[];
  onTakeSeat?: () => void;
  onOpenSheet?: () => void;
}) {
  const { slot, role, isMe } = model;
  const isAi = slot.kind === "ai";
  const strategy = strategies.find((s) => s.id === slot.aiStrategy);
  const status = isAi ? null : !slot.connected ? "offline" : slot.ready ? "ready" : "waiting";

  return (
    <li
      className={cn(
        "flex min-h-14 items-center gap-3 rounded-card-lg border px-3 py-2",
        isMe ? "border-accent-400/40 bg-accent-500/10" : "border-line-soft bg-surface-900/70",
      )}
    >
      <div className="relative shrink-0">
        {isAi ? (
          <span
            className="flex h-9 w-9 items-center justify-center rounded-full bg-fill-strong text-fg-secondary"
            aria-hidden="true"
          >
            <BotIcon className="h-5 w-5" />
          </span>
        ) : (
          <Avatar name={slot.playerName ?? "Player"} image={slot.avatarUrl} size="sm" />
        )}
        {status && (
          <span
            className={cn(
              "absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full ring-2 ring-surface-900",
              status === "ready"
                ? "bg-emerald-400"
                : status === "waiting"
                  ? "bg-amber-400"
                  : "bg-fg-disabled",
            )}
            aria-hidden="true"
          />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-fg-strong">
            {isAi ? (strategy?.label ?? "AI") : (slot.playerName ?? "Player")}
          </span>
          {isMe && <Badge tone="accent">You</Badge>}
          {isHostSlot && !isAi && <Badge tone="amber">Host</Badge>}
        </div>
        <div className="flex min-w-0 items-center gap-1 text-xs text-fg-muted">
          {role && <span className="truncate font-medium text-fg-secondary">{role}</span>}
          {role && <span aria-hidden="true">·</span>}
          {isAi ? (
            <span className="truncate">AI{strategy ? ` · ${strategy.difficulty}` : ""}</span>
          ) : (
            <span
              className={cn(
                "truncate",
                status === "ready" && "text-emerald-300",
                status === "waiting" && "text-amber-200",
              )}
            >
              {status === "ready" ? "Ready" : status === "waiting" ? "Not ready" : "Offline"}
            </span>
          )}
        </div>
      </div>

      {onTakeSeat && (
        <Button
          variant="secondary"
          size="xs"
          shape="pill"
          onClick={onTakeSeat}
          className="shrink-0"
        >
          Take seat
        </Button>
      )}
      {onOpenSheet && (
        <IconButton
          aria-label="Seat options"
          icon={<MoreIcon className="h-5 w-5" />}
          variant="ghost"
          size="sm"
          onClick={onOpenSheet}
          className="shrink-0"
        />
      )}
    </li>
  );
}

/** The table's empty seats, as one line: how many, and (for the host) Add AI. */
function OpenSeats({ count, onAddAi }: { count: number; onAddAi?: () => void }) {
  return (
    <div className="flex min-h-14 items-center gap-3 rounded-card-lg border border-dashed border-line px-3 py-2">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-sm font-semibold text-fg-muted tabular-nums">
        {count}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-fg-secondary">
          {count === 1 ? "1 open seat" : `${count} open seats`}
        </span>
        <span className="block truncate text-xs text-fg-muted">
          {onAddAi ? "Waiting for friends" : "Waiting for players"}
        </span>
      </span>
      {onAddAi && (
        <Button variant="secondary" size="sm" shape="pill" onClick={onAddAi} className="shrink-0">
          <PlusIcon className="h-3.5 w-3.5" />
          Add AI
        </Button>
      )}
    </div>
  );
}

function SeatSheet({
  title,
  subtitle,
  swaps,
  canRemove,
  canKick,
  levels,
  level,
  onLevel,
  onSwap,
  onRemove,
  onKick,
  onClose,
}: {
  title: string;
  subtitle: string;
  swaps: readonly SwapTarget[];
  canRemove: boolean;
  canKick: boolean;
  /** AI levels the host may switch this seat to. */
  levels: readonly StrategyInfo[];
  level?: string;
  onLevel: (id: string) => void;
  onSwap: (targetSlot: number) => void;
  onRemove: () => void;
  onKick: () => void;
  onClose: () => void;
}) {
  return (
    <Modal onClose={onClose} size="xs" density="compact" title={title} subheader={subtitle}>
      <ModalBody>
        {levels.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <MicroLabel className="text-fg-muted">AI level</MicroLabel>
            {levels.map((l) => (
              <Button
                key={l.id}
                variant={l.id === level ? "primary" : "secondary"}
                align="start"
                block
                aria-pressed={l.id === level}
                onClick={() => onLevel(l.id)}
              >
                <span className="flex-1 truncate text-left">{l.label}</span>
                <span className="text-xs opacity-80">{l.difficulty}</span>
              </Button>
            ))}
          </div>
        )}
        {swaps.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <MicroLabel className="text-fg-muted">Swap seats with</MicroLabel>
            {swaps.map((t) => (
              <Button
                key={t.slot}
                variant="secondary"
                align="start"
                block
                onClick={() => onSwap(t.slot)}
              >
                <span className="truncate">{t.label}</span>
              </Button>
            ))}
          </div>
        )}
        {(canRemove || canKick) && (
          <div className="flex flex-col gap-1.5 border-t border-line-soft pt-3">
            {canRemove && (
              <Button variant="secondary" block onClick={onRemove}>
                Remove this AI
              </Button>
            )}
            {canKick && (
              <Button variant="danger" block onClick={onKick}>
                Remove from the room
              </Button>
            )}
          </div>
        )}
      </ModalBody>
    </Modal>
  );
}
