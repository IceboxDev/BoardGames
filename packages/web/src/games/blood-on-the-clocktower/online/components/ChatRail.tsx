import type { TimelineEntry } from "@boardgames/core/games/blood-on-the-clocktower/online/state";
import type { BotcView } from "@boardgames/core/games/blood-on-the-clocktower/online/view";
import { type FormEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Input, SegmentedControl, Select } from "../../../../components/ui";
import { cn } from "../../../../lib/cn";
import { useBotc } from "../context";
import { type FeedItem, type Recipient, townFeed } from "../feed";
import { seatPicture } from "../helpers";
import { ArtImg, SeatFace } from "./Art";
import { FloorButton } from "./FloorButton";

// The right rail: the town — the square and the whispers in one stream (your
// own whispers inline and marked private; for anyone else's, only that one
// happened; the Storyteller reads them all) — and the story so far.

type Tab = "town" | "story";

const STORYTELLER = 0;
/** Within this many pixels of the bottom, the reader is "at the bottom" and the feed follows. */
const FOLLOW_PX = 48;

function nameOf(names: readonly string[], seat: number): string {
  if (seat === STORYTELLER) return "Storyteller";
  return names[seat] ?? `Player ${seat}`;
}

function time(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/**
 * Follows a growing list to its newest line — but only while the reader is
 * at the bottom: someone scrolled up to read back is left where they are.
 */
function useFollow(size: number) {
  const ref = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when the list grows
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [size]);
  const onScroll = () => {
    const el = ref.current;
    if (el) atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_PX;
  };
  return { ref, onScroll };
}

/** Why this reader can't write to `to` right now, or null. */
function blocked(view: BotcView, to: Recipient): string | null {
  if (view.role === "storyteller" || view.stage === "over") return null;
  const night = view.phase.kind === "night";
  if (to === "town") {
    if (!view.chatSettings.publicOpen) return "The Storyteller has closed the square";
    if (night && !view.config.publicChatAtNight) return "The town is asleep";
    return null;
  }
  if (to === STORYTELLER) return null;
  if (!view.config.whispers) return "Whispers are off in this game";
  if (!view.chatSettings.whispersOpen) return "The Storyteller has closed whispers";
  if (night) return "The town is asleep";
  return null;
}

function Composer() {
  const { view, act, review } = useBotc();
  const [to, setTo] = useState<Recipient>("town");
  const [text, setText] = useState("");
  if (review) return null;
  const people = view.names.map((_, i) => i).filter((i) => i !== view.you);
  // Whisper targets: everyone when whispers are allowed, else (a player) the Storyteller only.
  const canWhisper = view.role === "storyteller" || view.config.whispers;
  const targets = canWhisper ? people : people.filter((p) => p === STORYTELLER);
  const why = blocked(view, to);
  const placeholder =
    to === "town" ? "Say something to the town" : `Whisper to ${nameOf(view.names, to)}`;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || why) return;
    act(to === "town" ? { kind: "chat", text: t } : { kind: "whisper", to, text: t });
    setText("");
  };
  return (
    <form onSubmit={submit} className="flex shrink-0 flex-col gap-2 border-t border-line pt-2">
      <FloorButton />
      {/* Who it's to, on its own row: the rail is narrow and the line needs the room. */}
      <Select
        size="sm"
        value={String(to)}
        onChange={(e) => setTo(e.target.value === "town" ? "town" : Number(e.target.value))}
        aria-label="Say to"
      >
        <option value="town">To the town square</option>
        {targets.map((p) => (
          <option key={p} value={p}>
            🔒 Whisper to {nameOf(view.names, p)}
          </option>
        ))}
      </Select>
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={why ?? placeholder}
          disabled={Boolean(why)}
          maxLength={500}
          aria-label={placeholder}
        />
        <Button type="submit" size="sm" disabled={Boolean(why) || !text.trim()}>
          Send
        </Button>
      </div>
    </form>
  );
}

function Line({
  item,
  view,
  pictures,
}: {
  item: FeedItem;
  view: BotcView;
  pictures: readonly (string | null)[] | undefined;
}) {
  const name = (seat: number) => nameOf(view.names, seat);
  const face = (seat: number) => (
    <SeatFace
      name={name(seat)}
      picture={seatPicture(pictures, view.names, seat)}
      className="mt-0.5 size-7 text-base"
    />
  );
  const speaker = (seat: number) =>
    cn(
      "font-semibold",
      seat === STORYTELLER
        ? "text-amber-300"
        : seat === view.you
          ? "text-accent-300"
          : "text-fg-strong",
    );
  if (item.kind === "whispered") {
    return (
      <p className="flex items-center gap-1 text-xs text-fg-muted italic">
        <ArtImg name="icon-whisper" className="size-4 shrink-0 opacity-70" />
        {name(item.from)} whispered to {name(item.to)}
      </p>
    );
  }
  if (item.kind === "whisper") {
    const label =
      item.side === "to-you"
        ? `whispered to you`
        : item.side === "from-you"
          ? `you whispered to ${name(item.to)}`
          : `whispered to ${name(item.to)}`;
    return (
      <div
        className={cn(
          "rounded-ui-md border px-2 py-1 text-sm leading-snug",
          item.side === "between"
            ? "border-line bg-fill-soft"
            : "border-accent-500/40 bg-accent-500/10",
        )}
      >
        <p className="flex items-center gap-1 text-xs text-fg-muted">
          <ArtImg name="icon-whisper" fallback="🔒" className="size-4 shrink-0" />
          {item.side === "from-you" ? label : `${name(item.from)} ${label}`} ·{" "}
          <span className="text-fg-disabled">{time(item.at)}</span>
        </p>
        <p className="text-fg-primary">{item.text}</p>
      </div>
    );
  }
  return (
    <div className="flex gap-2">
      {face(item.from)}
      <p className="min-w-0 text-sm leading-snug">
        <span className={speaker(item.from)}>{name(item.from)}</span>{" "}
        <span className="text-xs text-fg-disabled">{time(item.at)}</span>
        <br />
        <span className="text-fg-primary">{item.text}</span>
      </p>
    </div>
  );
}

function Town() {
  const { view, pictures } = useBotc();
  const feed = useMemo(() => townFeed(view), [view]);
  const { ref, onScroll } = useFollow(feed.length);
  return (
    <>
      <div
        ref={ref}
        onScroll={onScroll}
        className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto"
      >
        {feed.length === 0 && <p className="text-sm text-fg-muted">The square is quiet.</p>}
        {feed.map((item) => (
          <Line key={item.key} item={item} view={view} pictures={pictures} />
        ))}
      </div>
      <Composer />
    </>
  );
}

function Story({ timeline }: { timeline: readonly TimelineEntry[] }) {
  const { ref, onScroll } = useFollow(timeline.length);
  return (
    <div
      ref={ref}
      onScroll={onScroll}
      className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto"
    >
      {timeline.length === 0 && <p className="text-sm text-fg-muted">Nothing has happened yet.</p>}
      {timeline.map((e) => (
        <p
          key={e.id}
          className={cn(
            "text-sm leading-snug",
            e.kind === "phase" ? "font-semibold text-amber-200" : "text-fg-primary",
            e.retracted && "text-fg-disabled line-through",
          )}
          title={e.retracted ? "The Storyteller took this back" : undefined}
        >
          {e.text}
        </p>
      ))}
    </div>
  );
}

export function ChatRail() {
  const { view } = useBotc();
  const [tab, setTab] = useState<Tab>("town");
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <SegmentedControl
        options={[
          { value: "town", label: "Town" },
          { value: "story", label: "Story" },
        ]}
        value={tab}
        onChange={setTab}
        size="sm"
        shape="rounded"
      />
      {tab === "town" ? <Town /> : <Story timeline={view.timeline} />}
    </div>
  );
}
