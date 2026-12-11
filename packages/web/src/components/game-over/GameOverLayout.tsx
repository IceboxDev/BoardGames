import type { ReactNode } from "react";
import { useMediaQuery, WIDE_BOARD_QUERY } from "../../hooks/useMediaQuery";
import { cn } from "../../lib/cn";
import { BarButton } from "../game-layout/PhoneBar";
import { EyeIcon, GearIcon, MenuIcon, PlayIcon, RestartIcon, ShuffleIcon } from "../icons";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";

/** What a shared game-over action does — for callers that filter or reorder them (never match on `label`). */
export type GameOverActionKind =
  | "play-again"
  | "rematch"
  | "rotate"
  | "change-setup"
  | "back-to-menu"
  | "view-replay";

export interface GameOverAction {
  /** Set on `useSessionFlow`'s shared actions; a game's own actions may leave it out. */
  kind?: GameOverActionKind;
  label: string;
  onClick: () => void;
  variant: "primary" | "secondary";
  /** Its icon in the phone bar; the shared kinds have one, anything else shows an eye. */
  icon?: ReactNode;
}

const KIND_ICONS: Record<GameOverActionKind, ReactNode> = {
  "play-again": <RestartIcon className="h-5 w-5" />,
  rematch: <RestartIcon className="h-5 w-5" />,
  rotate: <ShuffleIcon className="h-5 w-5" />,
  "change-setup": <GearIcon className="h-5 w-5" />,
  "back-to-menu": <MenuIcon />,
  "view-replay": <PlayIcon className="h-5 w-5" />,
};

interface GameOverLayoutProps {
  /** e.g. "You Win!", "Defeat", "Game Complete" */
  headline: string;
  headlineColor?: "win" | "lose" | "draw" | "neutral";
  /** e.g. "Game lasted 12 turns" */
  subtitle?: string;
  /** Optional emoji rendered above the headline */
  emoji?: string;
  /** Game-specific content (stats tables, breakdowns, charts) */
  children?: ReactNode;
  /** Ordered: first item with variant="primary" renders as primary. */
  actions: readonly GameOverAction[];
  /** Vertically center the results while they're shorter than the screen (Pandemic, Codenames). */
  centered?: boolean;
  /** Use the full width of a wide screen (rich results that lay out in columns). */
  wide?: boolean;
}

const HEADLINE_COLORS = {
  win: "text-emerald-400",
  lose: "text-rose-400",
  draw: "text-fg-secondary",
  neutral: "text-fg-strong",
} as const;

/**
 * The shared game-over screen. It fills the game route's fixed-height main:
 * the headline and the game's results scroll, the actions stay pinned in a
 * footer — a long result (a move-by-move analysis, a big score table) never
 * pushes Play Again off the screen.
 */
export function GameOverLayout({
  headline,
  headlineColor = "neutral",
  subtitle,
  emoji,
  children,
  actions,
  centered,
  wide = false,
}: GameOverLayoutProps) {
  const width = wide ? "max-w-screen-2xl" : "max-w-2xl";
  // A phone ends the game the way it played it: in a bar of big icon cells,
  // the same shape as the in-game phone bar, not a wall of fat buttons.
  const phone = !useMediaQuery(WIDE_BOARD_QUERY);
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto", centered && "p-4")}>
        <div
          className={cn(
            "mx-auto w-full animate-card-enter px-6 py-8",
            width,
            centered && "my-auto",
          )}
        >
          {/* Header — PageHeader owns the title/subtitle typography; the win/lose
              color rides in via a child <span> (it overrides PageHeader's
              text-white), and the emoji stays a sibling decoration. */}
          <div className="mb-8 flex flex-col items-center">
            {emoji && <div className="mb-2 text-5xl">{emoji}</div>}
            <PageHeader
              align="center"
              size="lg"
              title={<span className={HEADLINE_COLORS[headlineColor]}>{headline}</span>}
              subtitle={subtitle}
            />
          </div>

          {children}
        </div>
      </div>

      {actions.length > 0 && phone && (
        <nav
          aria-label="Game over"
          data-testid="game-over-bar"
          className="grid h-phone-bar shrink-0 border-t border-line bg-surface-950 pb-safe"
          style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}
        >
          {actions.map((action) => (
            <BarButton
              key={action.label}
              id={action.kind ?? action.label}
              label={action.label}
              icon={
                action.icon ??
                (action.kind ? KIND_ICONS[action.kind] : <EyeIcon className="h-5 w-5" />)
              }
              onClick={action.onClick}
              tone={action.variant === "primary" ? "accent" : "plain"}
            />
          ))}
        </nav>
      )}
      {actions.length > 0 && !phone && (
        <footer className="shrink-0 border-t border-line-soft bg-surface-950/80 px-6 py-3 backdrop-blur-md">
          <div className={cn("mx-auto flex w-full flex-wrap justify-center gap-3", width)}>
            {actions.map((action) => (
              <Button
                key={action.label}
                variant={action.variant}
                size="lg"
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            ))}
          </div>
        </footer>
      )}
    </div>
  );
}
