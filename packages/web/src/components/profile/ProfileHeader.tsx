import type {
  ProfileEditable,
  ProfileStats,
  ProfileUserSummary,
  ProfileWrappedAward,
} from "@boardgames/core/protocol";
import type { CSSProperties } from "react";
import { DEFAULT_ACCENT } from "../../lib/accent.ts";
import { cn } from "../../lib/cn.ts";
import { formatMonthYear } from "../../lib/date-format.ts";
import { CameraIcon, EditIcon, PinIcon, SparkleIcon } from "../icons";
import { Avatar } from "../ui/Avatar.tsx";
import { Badge } from "../ui/Badge.tsx";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { StatTile } from "../ui/StatTile";
import { Surface } from "../ui/Surface.tsx";
import { WrappedAwardTokens } from "./WrappedAwardTokens.tsx";

// Profile hero: accent-gradient banner, overlapping avatar, identity block,
// quick-stat tiles, and derived badges. The banner accent comes from the
// player's profile (falls back to the app accent). Edit affordance shows only
// for the owner.

type ProfileHeaderProps = {
  user: ProfileUserSummary;
  profile: ProfileEditable;
  stats: ProfileStats;
  /** Board Games Wrapped awards, newest year first — tokens on the banner. */
  wrappedAwards?: ProfileWrappedAward[];
  isSelf: boolean;
  /** Whether the viewer may change this avatar (owner or admin). */
  canChangeAvatar: boolean;
  onEdit: () => void;
  /** Open the AI avatar generator (avatar becomes a click target). */
  onChangeAvatar: () => void;
  /** Go to the appearance settings — the other half of personalization. */
  onAppearance: () => void;
};

/** Room the identity block leaves on wider screens so a long name never runs under the award tokens. */
function awardTokensInset(count: number): string {
  if (count === 0) return "";
  return count === 1 ? "sm:pr-32" : "sm:pr-60";
}

function formatPercent(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

// Raw W/L split under the (placement-weighted) win-rate headline. Non-W/L
// plays are named for what they are — moderated (Storyteller / DM), ongoing
// (campaign still open), scored (Just One-style co-op) — all explicit server
// counts, never a remainder. Sessions of a concluded campaign appear in no
// bucket: the campaign's single win/loss sits on its concluding session.
function winLossSub(stats: ProfileStats): string {
  const parts = [`${stats.wins}W`, `${stats.losses}L`];
  if (stats.draws > 0) parts.push(`${stats.draws}D`);
  if (stats.moderated > 0) parts.push(`${stats.moderated} ran`);
  if (stats.ongoing > 0) parts.push(`${stats.ongoing} ongoing`);
  if (stats.scored > 0) parts.push(`${stats.scored} scored`);
  return parts.join(" · ");
}

export function ProfileHeader({
  user,
  profile,
  stats,
  wrappedAwards = [],
  isSelf,
  canChangeAvatar,
  onEdit,
  onChangeAvatar,
  onAppearance,
}: ProfileHeaderProps) {
  const accent = profile.accentHex ?? DEFAULT_ACCENT;
  const style = { "--accent": accent } as CSSProperties;

  return (
    <Surface
      as="header"
      variant="raised"
      padding="none"
      style={style}
      className="relative overflow-hidden"
    >
      {/* Banner is a plain (non-positioned) background block; the content below
          uses `relative z-raised` so the overlapping avatar + name paint ON TOP of
          it. A positioned banner paints over static content per CSS stacking
          rules — that was the bug (banner covered the avatar/name). */}
      <div className="h-24 bg-gradient-to-br from-[var(--accent)]/45 via-[var(--accent)]/15 to-surface-900 sm:h-32" />

      {isSelf && (
        // Positioning lives on a wrapper, never on the Button itself: Button's
        // base is `relative` (its loading-spinner anchor), and passing
        // `absolute` through className made the two position classes fight in
        // the stylesheet — `relative` won by generated-CSS order and the
        // button fell into normal flow at the card's left edge, floating over
        // the avatar. A wrapper owns the placement; the primitive stays whole.
        //
        // Both halves of personalization sit in this one row: "Edit profile"
        // owns the PUBLIC identity (accent, tagline, links), "Appearance" the
        // PRIVATE theme — the latter used to be a card on the home dashboard,
        // a screen away from everything it pairs with. Labels collapse to
        // their glyphs on phones so the pair never crowds the avatar.
        <div className="absolute right-3 top-3 z-raised-2 flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onAppearance} className="gap-1.5">
            <SparkleIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Appearance</span>
            <span className="sr-only sm:hidden">Appearance</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={onEdit} className="gap-1.5">
            <EditIcon />
            <span className="hidden sm:inline">Edit profile</span>
            <span className="sr-only sm:hidden">Edit profile</span>
          </Button>
        </div>
      )}

      <WrappedAwardTokens awards={wrappedAwards} />

      <div className="relative z-raised px-4 pb-5 sm:px-6">
        {/* Phones stack the name under the avatar: beside it, a long surname
            ("Kandratavičius") had ~150px and ran off the card. */}
        <div className="-mt-10 flex flex-col items-start gap-3 sm:-mt-12 sm:flex-row sm:flex-wrap sm:items-end sm:gap-4">
          {canChangeAvatar ? (
            // biome-ignore lint/correctness/noRestrictedElements: avatar doubles as the change-photo trigger
            <button
              type="button"
              onClick={onChangeAvatar}
              aria-label="Change profile picture"
              className="group/avatar relative shrink-0 rounded-full"
            >
              <Avatar name={user.name} image={user.image} accentHex={accent} size="xl" ring />
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover/avatar:opacity-100">
                <CameraIcon className="h-5 w-5" />
              </span>
            </button>
          ) : (
            <Avatar name={user.name} image={user.image} accentHex={accent} size="xl" ring />
          )}
          <div
            className={cn(
              "w-full min-w-0 flex-1 pb-1 sm:w-auto",
              awardTokensInset(Math.min(wrappedAwards.length, 3)),
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="break-words text-2xl font-bold tracking-tight text-fg-strong sm:text-3xl">
                {user.name}
              </h1>
              {profile.pronouns && (
                <span className="text-sm text-fg-muted">{profile.pronouns}</span>
              )}
              {user.role === "admin" && (
                <Badge tone="accent" size="sm">
                  Admin
                </Badge>
              )}
            </div>
            {profile.tagline && (
              <p className="mt-0.5 text-sm text-fg-secondary">{profile.tagline}</p>
            )}
            <p className="mt-1 flex items-center gap-1 text-2xs text-fg-muted">
              {profile.location && (
                <>
                  <PinIcon className="h-3 w-3" />
                  <span>{profile.location}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>Member since {formatMonthYear(user.memberSince)}</span>
            </p>
          </div>
        </div>

        {profile.bio && (
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-fg-secondary">
            {profile.bio}
          </p>
        )}

        {profile.links.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {profile.links.map((link) => (
              <ButtonLink
                key={`${link.label}-${link.url}`}
                href={link.url}
                external
                size="xs"
                shape="pill"
                className="bg-surface-800/60 hover:text-accent-200"
              >
                {link.label}
              </ButtonLink>
            ))}
          </div>
        )}

        {/* All four tiles navigate to profile sub-pages. */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile
            label="Games played"
            value={stats.gamesPlayed}
            sub={`${stats.distinctGames} different`}
            to={`/u/${user.id}/matches`}
            cta="View history"
          />
          <StatTile
            label="Win rate"
            value={formatPercent(stats.performance)}
            sub={winLossSub(stats)}
            to={`/u/${user.id}/skill`}
            cta="View stats"
          />
          <StatTile
            label="Games owned"
            value={stats.gamesOwned}
            to={`/u/${user.id}/collection`}
            cta="View collection"
          />
          <StatTile
            label="Nights attended"
            value={`${stats.nightsAttended} / ${stats.nightsTotal}`}
            to={`/u/${user.id}/nights`}
            cta="View nights"
          />
        </div>
      </div>
    </Surface>
  );
}
