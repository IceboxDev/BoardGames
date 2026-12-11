// Centralized icon set. Every icon is a small functional component that
// inherits color via `currentColor` and accepts a `className` for sizing.
// Adding a new icon? Drop it here so the same SVG isn't redefined across
// modals, cards, and lists. Pure presentational — no event handlers, no
// state, no aria; the parent labels the icon's container.

type IconProps = {
  className?: string;
};

const STROKE_BASE = {
  fill: "none" as const,
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function XIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3 3l10 10M13 3l-10 10" />
    </svg>
  );
}

export function SearchIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  );
}

export function ChevronLeftIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M10 3l-5 5 5 5" />
    </svg>
  );
}

export function ChevronRightIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M6 3l5 5-5 5" />
    </svg>
  );
}

export function CheckIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={2.5}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3 8.5l3 3 7-7" />
    </svg>
  );
}

export function StarIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path d="M10 1.5l2.6 5.27 5.82.85-4.21 4.1.99 5.78L10 14.77l-5.2 2.73.99-5.78L1.58 7.62l5.82-.85L10 1.5z" />
    </svg>
  );
}

export function ClockIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5v3l2 1.5" />
    </svg>
  );
}

export function PinIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M8 14s5-4.5 5-8.5A5 5 0 0 0 3 5.5C3 9.5 8 14 8 14z" />
      <circle cx="8" cy="6" r="1.6" />
    </svg>
  );
}

/** A pennant on a pole — "report a problem". */
export function FlagIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3.5 14.5V2" />
      <path d="M3.5 2.5h8l-1.8 3 1.8 3h-8" />
    </svg>
  );
}

export function HostIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M2 14l6-11 6 11" />
      <path d="M5 14V9h6v5" />
    </svg>
  );
}

export function BookIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3 2.5h7.5A1.5 1.5 0 0 1 12 4v9.5H4.5A1.5 1.5 0 0 1 3 12V2.5z" />
      <path d="M3 12a1.5 1.5 0 0 1 1.5-1.5H12" />
    </svg>
  );
}

export function PadlockIcon({
  closed = true,
  className = "h-4 w-4",
}: IconProps & { closed?: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.8}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <rect x="3.25" y="7" width="9.5" height="6.5" rx="1.5" />
      {closed ? (
        <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
      ) : (
        <path d="M5.5 7V5a2.5 2.5 0 0 1 4.6-1.3" />
      )}
    </svg>
  );
}

export function StackIcon({ className = "h-3 w-3" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <rect x="3" y="6" width="10" height="7" rx="1" />
      <path d="M5 6V4.5h8V11" />
    </svg>
  );
}

export function TruckIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.4}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M1.5 3.5h8v7h-8zM9.5 6h3l2 2.5V10.5h-5" />
      <circle cx="4.5" cy="12" r="1.4" />
      <circle cx="11.5" cy="12" r="1.4" />
    </svg>
  );
}

export function MegaphoneIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.4}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M2 6.5v3l7 3v-9l-7 3zM2 6.5h-.5v3H2M12 5a3.5 3.5 0 0 1 0 6" />
      <path d="M4.5 10v2.5a1 1 0 0 0 1 1h1" />
    </svg>
  );
}

export function LockIcon({ className = "h-4 w-4 opacity-70" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export function GalleryIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <rect x="3" y="3" width="6" height="6" rx="1.25" />
      <rect x="11" y="3" width="6" height="6" rx="1.25" />
      <rect x="3" y="11" width="6" height="6" rx="1.25" />
      <rect x="11" y="11" width="6" height="6" rx="1.25" />
    </svg>
  );
}

/**
 * Right-pointing arrow used as the title-row affordance on catalog/gallery
 * cards. Inherits color and lives in the same currentColor family as the
 * other icons; callers compose hover translate/color animations on the
 * surrounding link.
 */
export function ArrowRightIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M3 10a.75.75 0 01.75-.75h10.638L10.23 5.29a.75.75 0 111.04-1.08l5.5 5.25a.75.75 0 010 1.08l-5.5 5.25a.75.75 0 11-1.04-1.08l4.158-3.96H3.75A.75.75 0 013 10z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/** Upward arrow — climbing a leaderboard, moving up a rank. */
export function ArrowUpIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M10 17a.75.75 0 01-.75-.75V5.612L5.29 9.77a.75.75 0 01-1.08-1.04l5.25-5.5a.75.75 0 011.08 0l5.25 5.5a.75.75 0 11-1.08 1.04l-3.96-4.158V16.25A.75.75 0 0110 17z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/**
 * Down-chevron used as expand/collapse affordance on the family card title
 * row. Toggles its rotation via a `rotate-180` class from the caller.
 */
export function ChevronDownIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 011.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/**
 * Mode / setup glyphs. Filled, role-named icons used by the mode picker and
 * setup screens (AI opponent, solo, trainer, multiplayer, tournament).
 * Extracted from the inline SVGs that previously lived in ModeSelect so the
 * same paths aren't redefined per screen.
 */
export function BotIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2a2 2 0 012 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 017 7h1a1 1 0 110 2h-1v1a3 3 0 01-3 3H7a3 3 0 01-3-3v-1H3a1 1 0 110-2h1a7 7 0 017-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 012-2zM9.5 13a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm5 0a1.5 1.5 0 100 3 1.5 1.5 0 000-3z" />
    </svg>
  );
}

export function UserIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
    </svg>
  );
}

export function UsersIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
    </svg>
  );
}

export function TrainerIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
    </svg>
  );
}

/** A five-pip die: the table-companion mode (a tool for a physical game). */
export function CompanionIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M6 3h12a3 3 0 013 3v12a3 3 0 01-3 3H6a3 3 0 01-3-3V6a3 3 0 013-3zm2 3.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm8 0a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm-4 4a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm-4 4a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm8 0a1.5 1.5 0 100 3 1.5 1.5 0 000-3z"
      />
    </svg>
  );
}

/** A magnifier over a bar chart: the analysis / solver mode. */
export function SolverIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={1.8}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M4 20V13M8 20V9M12 20v-5" />
      <circle cx="16" cy="8" r="4" />
      <path d="M19 11l3 3" />
    </svg>
  );
}

/** A light bulb: the coach mode (hints and graded moves). */
export function CoachIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={1.8}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 00-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0012 3z" />
    </svg>
  );
}

/** A clipboard with tally lines: the score-sheet mode. */
export function ScoreSheetIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={1.8}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1M8.5 10h7M8.5 14h7M8.5 18h4" />
    </svg>
  );
}

/** A flag on a trail: the campaign mode. */
export function CampaignIcon({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={1.8}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M6 21V4M6 4h11l-2.5 4L17 12H6" />
      <path d="M3 21h6" />
    </svg>
  );
}

/** A cog: settings. */
export function GearIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function TrophyIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M10 1c-1.828 0-3.623.149-5.371.435a.75.75 0 00-.629.74v.659c0 2.457.82 4.776 2.312 6.644A17.1 17.1 0 009 11.874V15H7a.75.75 0 000 1.5h6a.75.75 0 000-1.5h-2v-3.126a17.1 17.1 0 002.688-2.396A11.413 11.413 0 0016 3.834v-.66a.75.75 0 00-.629-.739A33.668 33.668 0 0010 1zM5.5 3.06a31.17 31.17 0 019 0v.774a9.913 9.913 0 01-2.012 5.78A15.59 15.59 0 0110 11.96a15.59 15.59 0 01-2.488-2.346A9.913 9.913 0 015.5 3.834V3.06z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/** Pencil edit icon used by row-level inline-edit `<IconButton>` actions. */
/** Speech bubble: a comment or note left on something (a match's notes). */
export function ChatIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M21 12a8 8 0 01-11.6 7.14L4 20.5l1.36-4.6A8 8 0 1121 12z" />
    </svg>
  );
}

export function EditIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M16.862 4.487l1.687 1.688a1.875 1.875 0 010 2.652L7.575 19.8a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L14.21 4.487a1.875 1.875 0 012.652 0z" />
    </svg>
  );
}

/** Trash / delete icon used by row-level destructive inline actions. */
export function TrashIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m2 0v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7" />
    </svg>
  );
}

/** Plus glyph for stepper "+ Add" buttons and increment controls. */
export function PlusIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
    </svg>
  );
}

/** Minus glyph for stepper decrement controls. */
export function MinusIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M4 10a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H4.75A.75.75 0 014 10z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/** Eye icon — admin "view as player" toggle. */
export function EyeIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2.2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/**
 * Shuffle icon used by setup screens to randomize role / opponent previews.
 * Different from the bigger PadlockIcon already in this file.
 */
export function ShuffleIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M16 3h5v5" />
      <path d="M21 3l-7 7" />
      <path d="M3 21l7-7" />
      <path d="M16 21h5v-5" />
      <path d="M3 3l5.5 5.5" />
      <path d="M21 16L14.5 9.5" />
    </svg>
  );
}

// Six-dot drag affordance. Filled (not stroked) so it reads as a handle, not a
// glyph. Used by the admin match-reorder rows in the history screen.
export function GripVerticalIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
      <circle cx="6" cy="4" r="1.25" />
      <circle cx="10" cy="4" r="1.25" />
      <circle cx="6" cy="8" r="1.25" />
      <circle cx="10" cy="8" r="1.25" />
      <circle cx="6" cy="12" r="1.25" />
      <circle cx="10" cy="12" r="1.25" />
    </svg>
  );
}

// Key — the admin "generate password-reset link" affordance.
export function KeyIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <circle cx="5.5" cy="5.5" r="3" />
      <path d="M7.7 7.7 L13.5 13.5" />
      <path d="M11.5 11.5 L13 10" />
    </svg>
  );
}

// A glass struck through — the admin users table's non-drinker toggle.
export function NoDrinkIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M4.5 2.5 H11.5 L10.5 13.5 H5.5 Z" />
      <path d="M5 6.5 H11" />
      <path d="M2.5 13.5 L13.5 2.5" />
    </svg>
  );
}

// Four-point sparkle — the "skill profile coming soon" placeholder and other
// generated/aspirational affordances on the profile page.
export function SparkleIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path d="M10 1.5c.3 2.7 1.3 3.7 4 4-2.7.3-3.7 1.3-4 4-.3-2.7-1.3-3.7-4-4 2.7-.3 3.7-1.3 4-4zM4.5 11c.2 1.6.8 2.2 2.3 2.4-1.5.2-2.1.8-2.3 2.4-.2-1.6-.8-2.2-2.3-2.4 1.5-.2 2.1-.8 2.3-2.4z" />
    </svg>
  );
}

// Heart — the wishlist section glyph (distinct from the favorites StarIcon).
export function HeartIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path d="M10 17.5l-1.1-1C4.9 12.86 2.5 10.68 2.5 7.94 2.5 5.9 4.1 4.3 6.15 4.3c1.16 0 2.27.54 3 1.39.73-.85 1.84-1.39 3-1.39 2.05 0 3.65 1.6 3.65 3.64 0 2.74-2.4 4.92-6.4 8.56l-1.1 1z" />
    </svg>
  );
}

// Camera — the "change profile picture" affordance on the avatar.
export function CameraIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={1.8}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2L8 5h8l1.5 2h2A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-9z" />
      <circle cx="12" cy="13" r="3.2" />
    </svg>
  );
}

/** Eye with a slash — "hidden" / hand-over mode. Pairs with EyeIcon. */
export function EyeOffIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2.2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3 3l18 18" />
      <path d="M10.6 5.3A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1" />
      <path d="M6.6 6.6A16.9 16.9 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 4.4-1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

/** Counter-clockwise arrow — Undo. */
export function UndoIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2.2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h9a6 6 0 0 1 0 12h-3" />
    </svg>
  );
}

/** Clockwise arrow — Redo. */
export function RedoIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2.2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9h-9a6 6 0 0 0 0 12h3" />
    </svg>
  );
}

// Speaker with waves — game sounds on (the mute toggle in game action bars).
export function SoundOnIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3.5 7.5h3l4-3.5v12l-4-3.5h-3z" />
      <path d="M13.5 7.2a4 4 0 0 1 0 5.6M15.8 5a7 7 0 0 1 0 10" />
    </svg>
  );
}

// Speaker struck through — game sounds off.
export function SoundOffIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3.5 7.5h3l4-3.5v12l-4-3.5h-3z" />
      <path d="M13.5 7.5l4 5M17.5 7.5l-4 5" />
    </svg>
  );
}

// Light bulb — a hint (the solver's best move).
export function LightbulbIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M7.5 14.5h5M8.3 17h3.4" />
      <path d="M10 2.8a5 5 0 0 0-3 9c.6.5 1 1.1 1 1.9v.8h4v-.8c0-.8.4-1.4 1-1.9a5 5 0 0 0-3-9z" />
    </svg>
  );
}

// Gauge — an evaluation bar (who stands better).
export function GaugeIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      strokeWidth={1.6}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3 14a7 7 0 1 1 14 0" />
      <path d="M10 14l3.2-4.2" />
      <circle cx="10" cy="14" r="0.9" fill="currentColor" />
    </svg>
  );
}

// To the first step (a replay's or an analysis board's start).
export function ChevronsLeftIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M8 3.5 3.5 8 8 12.5M12.5 3.5 8 8l4.5 4.5" />
    </svg>
  );
}

// To the last step.
export function ChevronsRightIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M8 3.5 12.5 8 8 12.5M3.5 3.5 8 8l-4.5 4.5" />
    </svg>
  );
}

// Autoplay on.
export function PlayIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" fill="currentColor">
      <path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5z" />
    </svg>
  );
}

// Autoplay off.
export function PauseIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" fill="currentColor">
      <rect x="4" y="3" width="2.6" height="10" rx="0.8" />
      <rect x="9.4" y="3" width="2.6" height="10" rx="0.8" />
    </svg>
  );
}

/** A closed folder (trainer folder rows). */
export function FolderIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={1.75}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.38a1.5 1.5 0 0 1 1.06.44L11.5 8h8A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z" />
    </svg>
  );
}

/** An open folder (the folder you're in). */
export function FolderOpenIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={1.75}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M3 17.5v-10A1.5 1.5 0 0 1 4.5 6h4.38a1.5 1.5 0 0 1 1.06.44L11.5 8h7A1.5 1.5 0 0 1 20 9.5V11" />
      <path d="M3.3 18.2 5.6 12a1.5 1.5 0 0 1 1.4-1h13.4a1 1 0 0 1 .95 1.3l-1.9 5.7a1.5 1.5 0 0 1-1.42 1H4.5a1.2 1.2 0 0 1-1.2-.8z" />
    </svg>
  );
}

/** Three dots in a row — "more actions" on a row. */
export function MoreIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  );
}

/** An exclamation in a circle — something needs a look. */
export function AlertIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      strokeWidth={1.7}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5v3.5M8 11v.25" />
    </svg>
  );
}

/** Three lines — the game menu (the phone bar's first slot). */
export function MenuIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

/** A list with bullets — a move list, a history log. */
export function ListIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" strokeWidth={3} />
    </svg>
  );
}

/** A rising line over an axis — analysis, a review. */
export function AnalysisIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M4 4v16h16" />
      <path d="M7 15l4-4 3 3 5-6" />
    </svg>
  );
}

/** Circular arrow — Play again / start over. */
export function RestartIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2.2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v5h-5" />
    </svg>
  );
}

/** Smart glasses (Quiz Capture: the glasses' microphone). */
export function GlassesIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <circle cx="6.5" cy="14" r="3.5" />
      <circle cx="17.5" cy="14" r="3.5" />
      <path d="M10 14c1.2-1 2.8-1 4 0M3 14l1.5-6h2M21 14l-1.5-6h-2" />
    </svg>
  );
}

/** A phone (Quiz Capture: the phone's microphone). */
export function PhoneIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      strokeWidth={2}
      aria-hidden="true"
      {...STROKE_BASE}
    >
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </svg>
  );
}
