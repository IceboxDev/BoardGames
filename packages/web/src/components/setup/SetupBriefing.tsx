import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useOptionalGameShell } from "../../hooks/useGameShell";
import { cn } from "../../lib/cn";
import { BookIcon } from "../icons";
import { Button } from "../ui/Button";
import { Eyebrow } from "../ui/Label";
import { PageHeader } from "../ui/PageHeader";

// ── The Briefing ────────────────────────────────────────────────────────
//
// Every solo setup screen: the game's own 16:9 art as a hero with the title
// over it, then the screen's sections (`SetupChoiceCards`, `SetupOptions`)
// and a footer with the summary and Start. On a laptop (1280×800 and up)
// the whole screen fits without scrolling — the hero has one minimum height
// (`h-setup-hero`, taller only for a title that wraps) and the sections size to their content; on a phone it
// scrolls and the footer stays pinned to the bottom of the screen.
//
// The art is the game's catalog thumbnail (read from the game shell), so a
// game needs nothing of its own to get one. The game's main screen (the mode
// picker) is a briefing too, without a footer, so the two screens share one
// hero: the same height, title block and How to Play button in its corner.

export interface SetupBriefingProps {
  title: ReactNode;
  /** Small caps line above the title ("Solo · you + 3 AI"). */
  eyebrow?: ReactNode;
  /** One line under the title; defaults to the game's short description. */
  blurb?: ReactNode;
  /** Hero art; defaults to the game's thumbnail. `null` for none. */
  art?: string | null;
  /** The footer (usually `<SetupFooter>`); none on the mode picker. */
  footer?: ReactNode;
  /** The hero's top-right corner. Defaults to How to Play when the game has a
   *  rulebook; `null` for nothing. */
  actions?: ReactNode;
  children: ReactNode;
}

export function SetupBriefing({
  title,
  eyebrow,
  blurb,
  art,
  footer,
  actions,
  children,
}: SetupBriefingProps) {
  const shell = useOptionalGameShell();
  const navigate = useNavigate();
  const corner =
    actions !== undefined
      ? actions
      : shell?.def.rulesUrl && (
          <HowToPlayButton onClick={() => navigate(`/play/${shell.def.slug}/rules`)} />
        );
  const image = art === undefined ? shell?.def.thumbnail : art;
  const line = blurb === undefined ? shell?.def.descriptions.tight : blurb;
  return (
    // `data-briefing`: tests pin that every screen before play is a briefing.
    <div
      data-briefing=""
      className="relative z-raised flex h-full min-h-0 w-full flex-col overflow-y-auto"
    >
      <div className="relative flex h-setup-hero shrink-0 flex-col justify-end overflow-hidden">
        {image && (
          <img
            src={image}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-surface-950/25 via-surface-950/60 to-surface-950" />
        <div className="absolute inset-0 bg-gradient-to-r from-surface-950/80 via-surface-950/20 to-transparent" />
        {/* Room on the right for the corner button, so a long title never runs under it. */}
        <div
          className={cn(
            "relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-end px-4 pt-8 pb-3 sm:px-8 [@media(height<42rem)]:pt-2",
            Boolean(corner) && "max-sm:pr-14",
          )}
        >
          {corner && <div className="absolute top-3 right-4 flex gap-2 sm:right-8">{corner}</div>}
          <PageHeader
            size="xl"
            title={<span className="[@media(height<42rem)]:text-3xl">{title}</span>}
            eyebrow={eyebrow}
            subtitle={
              line ? (
                // Left out on a short screen, where the hero is lower (`h-setup-hero`).
                <span className="line-clamp-2 max-w-2xl text-sm text-fg-secondary [@media(height<42rem)]:hidden">
                  {line}
                </span>
              ) : undefined
            }
          />
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-3 pb-4 sm:px-8 sm:pb-5 lg:min-h-0">
        {children}
      </div>
      {/* Full width, so its fade never draws a box edge; pinned on a phone. */}
      {footer && (
        <div className="sticky bottom-0 shrink-0 bg-gradient-to-t from-surface-950 from-70% to-transparent px-4 pt-3 pb-4 sm:px-8 sm:pb-5">
          {footer}
        </div>
      )}
    </div>
  );
}

/** The hero corner's rulebook button (the briefing's default `actions`). */
export function HowToPlayButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="secondary"
      size="xs"
      shape="pill"
      onClick={onClick}
      className="bg-surface-950/60 backdrop-blur-sm hover:border-accent-400/40 hover:text-fg-strong"
    >
      <BookIcon className="h-3.5 w-3.5" />
      {/* Icon only on a phone, where the hero's title block reaches the corner. */}
      <span className="max-sm:sr-only">How to Play</span>
    </Button>
  );
}

/** A titled region of the briefing: an eyebrow, an optional right-hand note, then its content.
 *  The heading row has one fixed height with or without the note, so sections
 *  start at the same place on every briefing. */
export function SetupSection({
  label,
  aside,
  grow = false,
  children,
}: {
  label: ReactNode;
  aside?: ReactNode;
  /** Take the briefing's leftover height (a gallery that fills the screen). */
  grow?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-2",
        grow && "min-h-0 flex-1",
        // A phone options list that fits itself to the screen takes the leftover height.
        "max-sm:has-[[data-option-rows-fit]]:flex-1",
      )}
    >
      <div className="flex h-4 items-center justify-between gap-3">
        <Eyebrow as="h2" size="sm" inheritColor className="leading-4 text-fg-secondary">
          {label}
        </Eyebrow>
        {aside && <span className="truncate text-xs leading-4 text-fg-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** The briefing's footer: Start, centred under the briefing. What it starts is
 *  already on the cards and options above, so the footer repeats none of it. */
export function SetupFooter({
  startLabel = "Start game",
  onStart,
  disabled = false,
}: {
  startLabel?: ReactNode;
  onStart: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex justify-center">
      <Button
        variant="primary"
        size="lg"
        onClick={onStart}
        disabled={disabled}
        className="w-full max-w-sm sm:w-auto sm:min-w-64"
      >
        {startLabel}
      </Button>
    </div>
  );
}
