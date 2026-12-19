import type {
  ResistanceClientAction,
  ResistancePlayerView,
} from "@boardgames/core/games/the-resistance/types";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button, Input } from "../../../../components/ui";
import { cn } from "../../../../lib/cn";
import { artBg, artUrl } from "../../art";
import { buildFeed, type FeedItem } from "../../logic/feed";

// The right rail: one feed of what was said and what happened, in order,
// with "Hear Vera" (the next AI operative's line, said only when you ask)
// and a box to say something yourself.

export function Line({
  item,
  names,
  pictures,
  me,
}: {
  item: FeedItem;
  names: readonly string[];
  pictures: readonly (string | undefined)[];
  me: number;
}) {
  const n = (s: number) => names[s] ?? `Player ${s + 1}`;
  switch (item.kind) {
    case "round":
      return (
        <li className="mt-2 border-t border-line pt-2 text-2xs font-semibold tracking-label text-fg-muted uppercase">
          Round {item.round + 1}
        </li>
      );
    case "talk":
      return (
        <li
          className={cn(
            "flex gap-2 text-sm",
            item.seat === me ? "text-accent-100" : "text-fg-primary",
          )}
        >
          {pictures[item.seat] && (
            <img
              src={pictures[item.seat]}
              alt=""
              className="mt-0.5 size-7 shrink-0 rounded-full object-cover"
            />
          )}
          <span className="min-w-0">
            <span className="font-semibold">{n(item.seat)}:</span> {item.text}
          </span>
        </li>
      );
    case "proposal":
      return (
        <li className="text-xs text-fg-secondary">
          <span className="font-semibold text-fg-primary">{n(item.proposal.leader)}</span> proposed{" "}
          {item.proposal.team.map(n).join(", ")} for mission {item.proposal.mission + 1}
        </li>
      );
    case "votes": {
      const votes = item.proposal.votes ?? [];
      return (
        <li className="text-xs text-fg-secondary">
          <span className={item.approved ? "text-emerald-300" : "text-rose-300"}>
            {item.proposal.overturnedBy !== undefined
              ? "Approved, then overturned"
              : item.approved
                ? "Approved"
                : "Rejected"}
          </span>{" "}
          — ✓ {votes.flatMap((v, s) => (v ? [n(s)] : [])).join(", ") || "nobody"} · ✗{" "}
          {votes.flatMap((v, s) => (v ? [] : [n(s)])).join(", ") || "nobody"}
        </li>
      );
    }
    case "result":
      return (
        <li
          className={cn(
            "flex items-center gap-2 text-sm font-semibold",
            item.success ? "text-teal-200" : "text-rose-200",
          )}
        >
          {artUrl(item.success ? "result-success" : "result-fail") && (
            <img
              src={artUrl(item.success ? "result-success" : "result-fail")}
              alt=""
              className="size-6 shrink-0"
            />
          )}
          <span>
            Mission {item.result.mission + 1} {item.success ? "succeeded" : "failed"} ·{" "}
            {item.result.fails} Fail
            {item.result.fails === 1 ? "" : "s"}
          </span>
        </li>
      );
    case "event":
      return <li className="text-xs text-amber-200/90">{item.text}</li>;
  }
}

export function FloorButton({
  view,
  names,
  onAction,
}: {
  view: ResistancePlayerView;
  names: readonly string[];
  onAction: (a: ResistanceClientAction) => void;
}) {
  const floor = view.floor;
  if (!floor || view.phase === "game-over" || view.seat < 0) return null;
  const writing = floor.writing !== null;
  const who = writing ? floor.writing : floor.speaker;
  if (who === null) return null;
  const name = names[who] ?? "";
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={!floor.available}
      onClick={() => onAction({ type: "hear-next" })}
      title={writing ? `${name} is speaking…` : `Ask ${name} to speak`}
    >
      {artUrl("icon-hear") ? (
        <img src={artUrl("icon-hear")} alt="" className="size-5" />
      ) : (
        <span>💬</span>
      )}
      {writing ? `${name} is speaking…` : `Hear ${name}`}
    </Button>
  );
}

export function Feed({
  view,
  names,
  pictures = [],
  onAction,
}: {
  view: ResistancePlayerView;
  names: readonly string[];
  pictures?: readonly (string | undefined)[];
  onAction: (a: ResistanceClientAction) => void;
}) {
  const items = useMemo(() => buildFeed(view), [view]);
  const writing = view.phase === "game-over" ? null : view.floor?.writing;
  const [text, setText] = useState("");
  const end = useRef<HTMLLIElement>(null);
  // Keep the newest line in sight as the feed grows.
  useEffect(() => {
    if (items.length > 0) end.current?.scrollIntoView({ block: "end" });
  }, [items.length]);
  const canTalk = view.seat >= 0 && view.phase !== "game-over";
  const send = (e: FormEvent) => {
    e.preventDefault();
    const line = text.trim();
    if (!line) return;
    onAction({ type: "say", text: line.slice(0, 300) });
    setText("");
  };
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <ul
        className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto rounded-card-md p-2"
        style={{
          backgroundImage: `linear-gradient(rgba(14,11,8,0.6), rgba(14,11,8,0.6)), ${artBg("tex-corkboard")}`,
          backgroundSize: "cover",
        }}
      >
        {items.length === 0 && <li className="text-xs text-fg-muted">The table is quiet.</li>}
        {items.map((item) => (
          <Line key={item.key} item={item} names={names} pictures={pictures} me={view.seat} />
        ))}
        {writing != null && (
          <li className="flex animate-pulse items-center gap-2 text-xs text-fg-secondary">
            {artUrl("marker-speaking") && (
              <img src={artUrl("marker-speaking")} alt="" className="size-7" />
            )}
            {names[writing]} is speaking…
          </li>
        )}
        <li ref={end} aria-hidden />
      </ul>
      {canTalk && (
        <div className="flex shrink-0 flex-col gap-2 border-t border-line pt-2">
          <FloorButton view={view} names={names} onAction={onAction} />
          <form onSubmit={send} className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              placeholder="Say something to the table…"
              aria-label="Say something to the table"
              className="min-w-0 flex-1"
            />
            <Button size="sm" type="submit" disabled={!text.trim()}>
              Say
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
