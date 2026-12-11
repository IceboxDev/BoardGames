import type { CharacterId } from "@boardgames/core/games/blood-on-the-clocktower/characters";
import type { ReactNode } from "react";
import { cn } from "../../../../lib/cn";
import { type ArtName, artBg, artUrl } from "../../art";
import { CharacterIcon } from "../../companion/ui";

// The game's painted parts (ART-PROMPTS.md) as <img>s, each with the emoji it
// replaced as its fallback while the image is missing.

/** One painted part; `fallback` shows while the image hasn't been generated. */
export function ArtImg({
  name,
  alt = "",
  fallback,
  className,
}: {
  name: ArtName;
  alt?: string;
  fallback?: string;
  className?: string;
}) {
  const url = artUrl(name);
  if (!url) {
    return fallback ? (
      <span aria-hidden={alt ? undefined : true} className={className}>
        {fallback}
      </span>
    ) : null;
  }
  return (
    <img
      src={url}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      draggable={false}
      className={cn("pointer-events-none select-none object-contain", className)}
    />
  );
}

/** The emoji `day-parts.ts` names a moment by → the painting that stands for it. */
const EMOJI_ART: Readonly<Record<string, ArtName>> = {
  "🌙": "phase-night",
  "☀️": "phase-day",
  "☝️": "phase-nominations",
  "🌆": "phase-dusk",
  "🎭": "phase-reveal",
  "✋": "vote-hand",
  "⚖️": "icon-scales",
  "🕊️": "icon-spared",
  "🪦": "icon-executed",
  "🌅": "end-good",
  "🩸": "end-evil",
};

/** The painting for one of the game's emoji (the emoji itself if there is none). */
export function Emblem({ emoji, className }: { emoji: string; className?: string }) {
  const name = EMOJI_ART[emoji];
  return name ? (
    <ArtImg name={name} fallback={emoji} className={className} />
  ) : (
    <span aria-hidden className={className}>
      {emoji}
    </span>
  );
}

/**
 * A round face for a seat in the feed and on the floor button: an AI
 * resident's portrait, a person's picture, the Storyteller's book — or their
 * initial on the token's back.
 */
export function SeatFace({
  name,
  picture,
  className,
}: {
  name: string;
  picture: string | null | undefined;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-800 ring-1 ring-amber-200/30",
        className,
      )}
    >
      {picture ? (
        <img src={picture} alt="" draggable={false} className="size-full object-cover" />
      ) : (
        <>
          <ArtImg name="token-back" className="absolute inset-0 size-full" />
          <span className="relative text-[0.6em] font-bold text-stone-800">
            {name.slice(0, 1).toUpperCase()}
          </span>
        </>
      )}
    </span>
  );
}

/**
 * Ink for the parchment note: the screen's light text tokens and the
 * character-type colours redefined dark, so whatever is written on the card
 * (an InfoCard) reads as ink without a second set of classes.
 */
const INK: Record<string, string> = {
  "--color-fg-strong": "#2a1a0e",
  "--color-fg-primary": "#3b2715",
  "--color-fg-secondary": "#5a4128",
  "--color-fg-muted": "#7a5d3e",
  "--color-fg-disabled": "#9c8263",
  "--color-sky-300": "#1d4e89",
  "--color-cyan-300": "#0f5f6b",
  "--color-rose-300": "#9b1c2e",
  "--color-red-400": "#8a0f12",
  "--color-purple-300": "#5b2a86",
  "--color-emerald-300": "#1f6b3c",
};

/**
 * What the Storyteller shows you, on a note card: the parchment with its wax
 * seal (the evil team's card for evil news), the content inked on it.
 */
export function NoteCard({
  evil = false,
  children,
  className,
}: {
  evil?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const url = artUrl(evil ? "card-note-evil" : "card-note");
  if (!url) return <div className={className}>{children}</div>;
  return (
    <div
      className={cn(
        "relative mx-auto w-full max-w-xs rounded-card-md px-7 pt-7 pb-14 shadow-[0_10px_30px_rgba(0,0,0,0.55)]",
        className,
      )}
      style={{ ...INK, backgroundImage: `url("${url}")`, backgroundSize: "100% 100%" }}
    >
      {children}
    </div>
  );
}

/** Good or evil as its wax seal and word. */
export function AlignmentSeal({ alignment }: { alignment: "good" | "evil" }) {
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <ArtImg name={alignment === "evil" ? "seal-evil" : "seal-good"} className="size-7" />
      <span
        className={cn(
          "text-sm font-semibold",
          alignment === "evil" ? "text-rose-300" : "text-sky-300",
        )}
      >
        {alignment === "evil" ? "Evil" : "Good"}
      </span>
    </span>
  );
}

/** A character on its token, as it lies in the box: the parchment face, the icon, the brass rim. */
export function CharacterToken({
  character,
  className,
}: {
  character: CharacterId;
  className?: string;
}) {
  const rim = artUrl("token-rim");
  return (
    <span
      className={cn(
        "relative inline-flex aspect-square shrink-0 items-center justify-center rounded-full shadow-[0_8px_18px_rgba(0,0,0,0.55)]",
        className,
      )}
    >
      <span
        className="absolute inset-[9%] rounded-full bg-cover shadow-[inset_0_2px_8px_rgba(0,0,0,0.45)]"
        style={{ backgroundImage: artBg("tex-parchment"), backgroundColor: "#e9dcc0" }}
      />
      <CharacterIcon character={character} size="xl" decorative className="relative size-[74%]" />
      {rim && <img src={rim} alt="" draggable={false} className="absolute inset-0 size-full" />}
    </span>
  );
}
