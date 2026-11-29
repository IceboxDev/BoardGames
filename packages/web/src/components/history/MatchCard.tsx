import type { SensoTiebreak } from "@boardgames/core/games/senso-battle-for-japan/standings";
import { awardLabel } from "@boardgames/core/history/awards";
import { ffaRankStanding } from "@boardgames/core/history/participant-results";
import { roundWinnerIndex } from "@boardgames/core/history/round-scores";
import { TRIVIAL_PURSUIT_SLUG } from "@boardgames/core/history/trivial-pursuit";
import type {
  MatchOutcome,
  MatchOutcomeCoop,
  MatchOutcomeFreeForAll,
  MatchOutcomeLastStanding,
  MatchOutcomeOneVsMany,
  MatchOutcomeTeams,
  MatchRecord,
} from "@boardgames/core/history/types";
import { useId, useMemo, useState } from "react";
import {
  CLOCKTOWER_EDITIONS,
  detectClocktowerEdition,
  isClocktowerTraveller,
} from "../../games/blood-on-the-clocktower/characters";
import { variantConfigForSlug } from "../../games/match-variants";
import { games } from "../../games/registry";
import {
  coopMaxScoreForSlug,
  isPointlessFreeForAll,
  lowScoreWinsForSlug,
} from "../../games/score-config";
import { artsWedgeForScenario } from "../../games/trivial-pursuit/palette";
import { cn } from "../../lib/cn";
import { BookIcon, ChatIcon, ChevronDownIcon, EditIcon, XIcon } from "../icons";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { MicroLabel } from "../ui/Label";
import { AvatarBubble } from "./AvatarBubble";
import { conditionMeta, isDndSlug, resolutionOf } from "./dnd";
import { DURAK_SLUG, durakNote } from "./durak-record";
import {
  describeSensoTiebreak,
  isSensoSlug,
  sensoFfaStandings,
  sensoTeamsStandings,
} from "./forms/senso-standings";
import {
  type MatchLead,
  type MatchStandings,
  matchStandings,
  type StandingGroup,
} from "./standings";
import { WedgePie } from "./WedgePie";

type Props = {
  match: MatchRecord;
  isAdmin: boolean;
  /** Logged-in user id — that player's avatar gets a highlight ring. */
  currentUserId: string | null;
  onEdit?: (m: MatchRecord) => void;
  onDelete?: (m: MatchRecord) => void;
  /** Admin: move this match one place earlier / later within its night. */
  onMoveEarlier?: () => void;
  onMoveLater?: () => void;
};

const THUMB_BY_SLUG = new Map(games.map((g) => [g.slug, g.thumbnail] as const));

/**
 * One match in a night's list. The row reads at a glance — thumb, title,
 * variant, and the result: on a phone the winner on the right and the next
 * three under the title (`standings.ts`), from `sm` the full inline result.
 * Tapping the row opens the full standings and, for admins, the match's
 * actions (edit, move, delete) — which therefore work on touch too.
 */
export function MatchCard({
  match,
  isAdmin,
  currentUserId,
  onEdit,
  onDelete,
  onMoveEarlier,
  onMoveLater,
}: Props) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const thumb = match.gameSlug ? THUMB_BY_SLUG.get(match.gameSlug) : undefined;
  const subtitle = deriveTitleSubtitle(match.outcome, match.gameSlug);
  const standings = useMemo(
    () => matchStandings(match.outcome, match.gameSlug),
    [match.outcome, match.gameSlug],
  );
  const hasActions = isAdmin && (onEdit || onDelete || onMoveEarlier || onMoveLater);
  const note = match.notes?.trim() || null;
  return (
    <article className="text-sm">
      <div className="relative px-3 py-2.5 transition-colors hover:bg-fill-soft">
        {/* biome-ignore lint/correctness/noRestrictedElements: the whole row is the disclosure — an invisible stretched control over the row's own layout, not a styled button */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          aria-label={`${match.gameTitle}: ${open ? "hide" : "show"} standings`}
          onClick={() => setOpen((o) => !o)}
          className="absolute inset-0 z-lift cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-400/60"
        />
        <div className="flex min-h-11 items-center gap-3">
          {thumb ? (
            <img
              src={thumb}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-11 w-11 shrink-0 rounded-card-md object-cover"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card-md bg-surface-800 text-3xs font-semibold uppercase tracking-label text-fg-muted">
              {match.gameTitle.slice(0, 2)}
            </div>
          )}

          {/* Fills the row on phone; a fixed column at sm+ so long names like
            "One Night Ultimate Werewolf" stop truncating. */}
          <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
            <div className="truncate font-semibold text-fg-primary">{match.gameTitle}</div>
            {subtitle && <div className="truncate text-2xs italic text-fg-muted">{subtitle}</div>}
            <PreviewLine standings={standings} currentUserId={currentUserId} />
          </div>

          <div className="hidden min-w-0 flex-1 sm:block">
            <CompactOutcome
              outcome={match.outcome}
              gameSlug={match.gameSlug}
              currentUserId={currentUserId}
            />
          </div>

          <div className="shrink-0 sm:hidden">
            <LeadView lead={standings.lead} currentUserId={currentUserId} />
          </div>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "h-4 w-4 shrink-0 text-fg-disabled transition-transform",
              open && "rotate-180",
            )}
          />
        </div>
        {note && <MatchNote note={note} open={open} />}
      </div>

      {open && (
        <div id={detailsId} className="flex flex-col gap-3 px-3 pb-3 sm:pl-17">
          <StandingsList groups={standings.groups} currentUserId={currentUserId} />
          {hasActions && (
            <div className="flex flex-wrap gap-2">
              {onEdit && (
                <Button variant="secondary" size="sm" onClick={() => onEdit(match)}>
                  <EditIcon className="h-3.5 w-3.5" /> Edit
                </Button>
              )}
              {onMoveEarlier && (
                <Button variant="secondary" size="sm" onClick={onMoveEarlier}>
                  ↑ Earlier
                </Button>
              )}
              {onMoveLater && (
                <Button variant="secondary" size="sm" onClick={onMoveLater}>
                  ↓ Later
                </Button>
              )}
              {onDelete && (
                <Button variant="danger" size="sm" onClick={() => onDelete(match)}>
                  <XIcon className="h-3.5 w-3.5" /> Delete
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

// ── The match's comment ───────────────────────────────────────────────

/**
 * The comment recorded with the match, under the title column on every
 * screen. Closed, it is a quiet preview — two lines on a phone, one on wider
 * screens — so a long note never pushes the list apart; opening the row shows
 * it whole, line breaks kept. It sits inside the row, so tapping it opens the
 * row too.
 */
function MatchNote({ note, open }: { note: string; open: boolean }) {
  return (
    <p className="mt-1.5 ml-14 flex min-w-0 gap-1.5 text-xs leading-snug text-fg-secondary">
      <ChatIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fg-muted" />
      <span
        className={cn(
          "min-w-0 whitespace-pre-line break-words",
          !open && "line-clamp-2 sm:line-clamp-1",
        )}
      >
        {note}
      </span>
    </p>
  );
}

// ── Phone summary: the leader on the right, the next three under the title ──

function LeadView({ lead, currentUserId }: { lead: MatchLead; currentUserId: string | null }) {
  if (lead.kind === "badge") return <Badge tone={lead.tone}>{lead.text}</Badge>;
  if (lead.rows.length === 0) return null;
  if (lead.rows.length === 1) {
    const [p] = lead.rows;
    return (
      <span className="inline-flex items-center gap-2">
        <AvatarBubble name={p.name} tone="winner" isMe={p.userId === currentUserId} />
        {lead.value && (
          <span className="min-w-5 text-right text-sm font-bold tabular-nums text-fg-strong">
            {lead.value}
          </span>
        )}
      </span>
    );
  }
  // A winning team (or a shared win): a short stack, the rest counted.
  const shown = lead.rows.slice(0, 3);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex -space-x-1.5">
        {shown.map((p) => (
          <AvatarBubble
            key={p.userId}
            name={p.name}
            tone="winner"
            size="sm"
            isMe={p.userId === currentUserId}
          />
        ))}
      </span>
      {lead.rows.length > shown.length && (
        <span className="text-2xs tabular-nums text-fg-muted">
          +{lead.rows.length - shown.length}
        </span>
      )}
      {lead.value && (
        <span className="text-sm font-bold tabular-nums text-fg-strong">{lead.value}</span>
      )}
    </span>
  );
}

function PreviewLine({
  standings,
  currentUserId,
}: {
  standings: MatchStandings;
  currentUserId: string | null;
}) {
  if (standings.preview.length === 0) return null;
  return (
    <div className="mt-0.5 truncate text-xs tabular-nums text-fg-secondary sm:hidden">
      {standings.previewLead && <span className="text-fg-muted">{standings.previewLead} </span>}
      {standings.preview.map((e, i) => (
        <span key={e.userId}>
          {i > 0 && <span className="text-fg-disabled"> · </span>}
          <span
            className={e.userId === currentUserId ? "font-semibold text-accent-300" : undefined}
          >
            {e.text}
          </span>
        </span>
      ))}
      {standings.more > 0 && <span className="text-fg-muted"> +{standings.more}</span>}
    </div>
  );
}

// ── Expanded: the full standings ──────────────────────────────────────

function StandingsList({
  groups,
  currentUserId,
}: {
  groups: StandingGroup[];
  currentUserId: string | null;
}) {
  const ranked = groups.some((g) => g.rows.some((r) => r.place !== undefined));
  return (
    <div className="flex flex-col gap-2">
      {groups.map((g, gi) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: groups are positional and never reorder in place.
        <div key={gi} className="flex flex-col">
          {g.label && (
            <MicroLabel as="p" className="pb-1">
              {g.label}
            </MicroLabel>
          )}
          {g.rows.map((r) => (
            <div key={r.userId} className="flex min-h-9 items-center gap-2.5 py-0.5">
              {ranked && (
                <span className="w-5 shrink-0 text-right text-2xs tabular-nums text-fg-muted">
                  {r.place ?? ""}
                </span>
              )}
              <AvatarBubble
                name={r.name}
                size="sm"
                tone={r.tone}
                isMe={r.userId === currentUserId}
              />
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={cn(
                    "truncate",
                    r.userId === currentUserId
                      ? "font-semibold text-accent-300"
                      : "text-fg-primary",
                  )}
                >
                  {r.name}
                </span>
                {r.notes.map((n) => (
                  <MicroLabel key={n}>{n}</MicroLabel>
                ))}
              </span>
              {r.value && (
                <span className="shrink-0 text-sm font-semibold tabular-nums text-fg-strong">
                  {r.value}
                </span>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ── Subtitle (italic) under the game title ────────────────────────────

function deriveTitleSubtitle(outcome: MatchOutcome, gameSlug: string | null): string | null {
  // Fixed-variant games (Bandit, Lovecraft Letter) have exactly one version, so
  // its label always wins — even over a persisted `scenario`. (Lovecraft Letter
  // used to store the win condition in `scenario`; it now lives on the winner's
  // `role`, and the subtitle is just the edition.)
  // D&D subtitle is the campaign / one-shot name.
  if (outcome.kind === "coop" && isDndSlug(gameSlug) && outcome.campaign) return outcome.campaign;
  const variant = variantConfigForSlug(gameSlug);
  if (variant?.fixed && variant.options[0]) return variant.options[0].label;
  // Co-op difficulty joins the subtitle next to the mode/variant tag —
  // "Expert · Wahnsinn" (Quiztopia), or Sky Team's free-text level standing
  // alone. difficulty used to be write-only data.
  if (outcome.kind === "coop" && outcome.difficulty) {
    return [outcome.scenario, outcome.difficulty].filter(Boolean).join(" · ");
  }
  // Persisted scenario tag — used by Werewolf, Codenames, Wavelength,
  // 7 Wonders, Exploding Kittens, etc. Each match kind carries its own optional
  // `scenario` field on the wire.
  if (outcome.kind !== "one-vs-many" && outcome.scenario) return outcome.scenario;
  // Decrypto's variant is implied by the table shape — a lone player on a
  // team is the Interceptor. Derived at render time so online-persisted and
  // legacy records get a subtitle without ever storing one.
  if (outcome.kind === "teams" && gameSlug === "decrypto") {
    return outcome.teams.some((t) => t.members.length === 1) ? "Interceptor" : "Standard";
  }
  // BotC also derives the edition from assigned characters as a fallback for
  // legacy records that didn't persist `scenario`.
  if (outcome.kind === "teams" && gameSlug === "blood-on-the-clocktower") {
    const roles = outcome.teams.flatMap((t) => t.members.map((m) => m.role));
    const edition = detectClocktowerEdition(roles);
    if (!edition) return null;
    return CLOCKTOWER_EDITIONS.find((e) => e.id === edition)?.label ?? null;
  }
  // A multi-select whose declared default is an always-present base (7 Wonders
  // and Publish or Perish "Base") reads as that base when nothing was stored —
  // records made before the game had a picker.
  if (variant?.mode === "multi" && variant.default !== undefined) return variant.default;
  return null;
}

// ── Team-color (initials) helpers ─────────────────────────────────────

type Accent = "good" | "evil" | "village" | "wolf" | "tanner" | "neutral";

function teamAccents(outcome: MatchOutcomeTeams, gameSlug: string | null): Accent[] {
  if (gameSlug === "blood-on-the-clocktower") {
    return outcome.teams.map((_, i) => (i === 0 ? "good" : i === 1 ? "evil" : "neutral"));
  }
  // The Resistance: team 0 = Resistance Operatives (green/good), team 1 = Spies
  // (red/evil) — same good-vs-evil colouring as Clocktower.
  if (gameSlug === "the-resistance") {
    return outcome.teams.map((_, i) => (i === 0 ? "good" : i === 1 ? "evil" : "neutral"));
  }
  if (gameSlug === "one-night-ultimate-werewolf") {
    return outcome.teams.map((t) => {
      const first = (t.members[0]?.role ?? "").toLowerCase();
      if (first === "werewolf" || first === "werewolves" || first === "minion") return "wolf";
      if (first === "tanner") return "tanner";
      return "village";
    });
  }
  return outcome.teams.map(() => "neutral");
}

// ── Outcome variants ──────────────────────────────────────────────────

type OutcomeProps = {
  outcome: MatchOutcome;
  gameSlug: string | null;
  currentUserId: string | null;
};

function CompactOutcome({ outcome, gameSlug, currentUserId }: OutcomeProps) {
  switch (outcome.kind) {
    case "free-for-all":
      // `outcome.draw` routes to the point-less rendering too: a drawn duel has
      // no scores worth showing regardless of how the slug is configured.
      // Trivial Pursuit places by wedges but has no scores: the pie layout.
      return isPointlessFreeForAll(gameSlug) ||
        outcome.draw ||
        gameSlug === TRIVIAL_PURSUIT_SLUG ? (
        <PointlessFfaInline outcome={outcome} currentUserId={currentUserId} />
      ) : (
        <FreeForAllInline outcome={outcome} gameSlug={gameSlug} currentUserId={currentUserId} />
      );
    case "teams":
      return <TeamsInline outcome={outcome} gameSlug={gameSlug} currentUserId={currentUserId} />;
    case "last-standing":
      return gameSlug === "dungeon-mayhem" ? (
        <DungeonMayhemInline outcome={outcome} currentUserId={currentUserId} />
      ) : (
        <LastStandingInline outcome={outcome} gameSlug={gameSlug} currentUserId={currentUserId} />
      );
    case "coop":
      return isDndSlug(gameSlug) ? (
        <DndInline outcome={outcome} currentUserId={currentUserId} />
      ) : (
        <CoopInline outcome={outcome} gameSlug={gameSlug} currentUserId={currentUserId} />
      );
    case "one-vs-many":
      return <OneVsManyInline outcome={outcome} currentUserId={currentUserId} />;
  }
}

/**
 * Decrypto: per-team token tallies instead of a bare score — the tokens ARE
 * the result (2 white interceptions win, 2 black miscommunications lose).
 */
function DecryptoTokens({
  rounds,
  team,
}: {
  rounds: NonNullable<MatchOutcomeTeams["decryptoRounds"]>;
  team: number;
}) {
  let interceptions = 0;
  let miscommunications = 0;
  for (const r of rounds) {
    if (r.interception[team as 0 | 1]) interceptions += 1;
    if (r.miscommunication[team as 0 | 1]) miscommunications += 1;
  }
  if (interceptions === 0 && miscommunications === 0) return null;
  return (
    <span
      className="text-2xs tabular-nums text-fg-muted"
      title={`${interceptions} interception${interceptions === 1 ? "" : "s"}, ${miscommunications} miscommunication${miscommunications === 1 ? "" : "s"}`}
    >
      {interceptions > 0 && <span className="text-emerald-300">{interceptions}⚪</span>}
      {interceptions > 0 && miscommunications > 0 && " "}
      {miscommunications > 0 && <span className="text-rose-300">{miscommunications}⚫</span>}
    </span>
  );
}

function FreeForAllInline({
  outcome,
  gameSlug,
  currentUserId,
}: {
  outcome: MatchOutcomeFreeForAll;
  gameSlug: string | null;
  currentUserId: string | null;
}) {
  const lowestWins = lowScoreWinsForSlug(gameSlug);
  // An explicit `rank` means a score tie was broken into a strict order — honour
  // it so the tie-break winner alone shows the winner tone, in placement order.
  const rankMode = outcome.players.some((p) => p.rank !== undefined);
  const sorted = [...outcome.players].sort((a, b) =>
    rankMode
      ? (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY)
      : lowestWins
        ? a.score - b.score
        : b.score - a.score,
  );
  const winningScore = sorted.length > 0 ? sorted[0].score : null;
  const isWinner = (p: MatchOutcomeFreeForAll["players"][number]) =>
    rankMode ? p.rank === 1 : p.score === winningScore;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {sorted.map((p) => (
        <span key={p.userId} className="inline-flex items-center gap-1">
          <AvatarBubble
            name={p.displayName}
            tone={isWinner(p) ? "winner" : "loser"}
            isMe={p.userId === currentUserId}
          />
          {p.roundScores ? (
            <RoundScores player={p} outcome={outcome} />
          ) : p.raceRounds ? (
            // Score race (Take 5, Bandit): the total, the hands on hover.
            <span
              className="cursor-default text-xs tabular-nums text-fg-muted"
              title={`${p.raceRounds.length} hands: ${p.raceRounds.join(" + ")} = ${p.score}`}
            >
              {p.score}
            </span>
          ) : (
            <span className="text-xs tabular-nums text-fg-muted">{p.score}</span>
          )}
          {p.role && <MicroLabel>{p.role}</MicroLabel>}
          {p.awards && p.awards.length > 0 && (
            // Table-voted award bonuses (Publish or Perish) — already inside
            // the score; the trophy names them on hover.
            <span
              className="cursor-default text-xs"
              title={p.awards.map((id) => awardLabel(gameSlug, id)).join(" · ")}
            >
              🏆
            </span>
          )}
        </span>
      ))}
      {isSensoSlug(gameSlug) && (
        <SensoRung tiebreak={sensoFfaStandings(outcome.players).tiebreak} />
      )}
    </div>
  );
}

// Sensō: name the rung of the ladder that decided it — cubes, the Emperor's
// tied throne, or an unbreakable tie — so a winner below the top score reads
// as a rule, not a typo.
function SensoRung({ tiebreak }: { tiebreak: SensoTiebreak }) {
  const label = describeSensoTiebreak(tiebreak);
  if (!label) return null;
  return (
    <MicroLabel className="text-fg-muted" inheritColor>
      {label}
    </MicroLabel>
  );
}

/**
 * Best-of-three round record (Jaipur): the per-round rupees instead of a bare
 * total, with the rounds this player took the Seal of Excellence in picked out
 * in gold — the seals ARE the result (two seals win the match, whatever the
 * rupee totals say). A rupee-tied round's seal follows the recorded rulebook
 * tiebreak (bonus then goods tokens) via `roundWinnerIndex`. The winner tone
 * still comes from `rank` above.
 */
function RoundScores({
  player,
  outcome,
}: {
  player: MatchOutcomeFreeForAll["players"][number];
  outcome: MatchOutcomeFreeForAll;
}) {
  const rounds = player.roundScores ?? [];
  const myIndex = outcome.players.indexOf(player);
  const wonRound = (r: number) =>
    roundWinnerIndex(outcome.players, r, outcome.roundTiebreaks) === myIndex;
  return (
    <span
      className="text-xs tabular-nums text-fg-muted"
      title={`Rounds: ${rounds.join(", ")} — ${player.score} rupees total`}
    >
      {rounds.map((s, r) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rounds are positional by nature.
        <span key={r}>
          {r > 0 && <span className="text-fg-disabled">·</span>}
          <span className={wonRound(r) ? "text-amber-300" : undefined}>{s}</span>
        </span>
      ))}
    </span>
  );
}

// Point-less free-for-all (Villainous, Lovecraft Letter) and Trivial Pursuit. No
// scores — show each player, winner-first with the gold winner tone; a
// per-player role (Villainous villain) shows as a small label, Trivial
// Pursuit's collected wedges as a little pie. The scenario (edition / win
// condition) renders as the subtitle above.
function PointlessFfaInline({
  outcome,
  currentUserId,
}: {
  outcome: MatchOutcomeFreeForAll;
  currentUserId: string | null;
}) {
  // Drawn duel (chess / Connect 4): nobody won — muted bubbles + a "Draw" tag
  // instead of gold-vs-dark, which would falsely crown everyone.
  if (outcome.draw) {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {outcome.players.map((p) => (
          <AvatarBubble
            key={p.userId}
            name={p.displayName}
            tone="neutral"
            isMe={p.userId === currentUserId}
          />
        ))}
        <span className="text-xs text-fg-muted">Draw</span>
      </div>
    );
  }
  // New records mark the sole winner with `rank: 1`. Legacy score-based records
  // (from before Villainous went point-less) fall back to highest score so they
  // still surface a winner.
  const hasRank = outcome.players.some((p) => p.rank === 1);
  const topScore = outcome.players.reduce(
    (max, p) => Math.max(max, p.score),
    Number.NEGATIVE_INFINITY,
  );
  const isWinner = (p: MatchOutcomeFreeForAll["players"][number]) =>
    hasRank ? p.rank === 1 : p.score === topScore;

  // Winner first; below it by standing (Trivial Pursuit: most wedges first).
  const standing = ffaRankStanding(outcome);
  const sorted = [...outcome.players].sort((a, b) => {
    const aWin = isWinner(a) ? 0 : 1;
    const bWin = isWinner(b) ? 0 : 1;
    if (aWin !== bWin) return aWin - bWin;
    return standing(a) - standing(b) || a.displayName.localeCompare(b.displayName);
  });
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {sorted.map((p) => (
        <span key={p.userId} className="inline-flex items-center gap-1">
          <AvatarBubble
            name={p.displayName}
            tone={isWinner(p) ? "winner" : "loser"}
            isMe={p.userId === currentUserId}
            title={p.role ? `${p.displayName} — ${p.role}` : p.displayName}
          />
          {p.wedges && <WedgePie wedges={p.wedges} arts={artsWedgeForScenario(outcome.scenario)} />}
          {p.role && <MicroLabel>{p.role}</MicroLabel>}
        </span>
      ))}
    </div>
  );
}

function TeamsInline({
  outcome,
  gameSlug,
  currentUserId,
}: {
  outcome: MatchOutcomeTeams;
  gameSlug: string | null;
  currentUserId: string | null;
}) {
  const winners = new Set(outcome.winnerTeamIndices);
  const hasScore = outcome.teams.some((t) => typeof t.score === "number");
  const accents = teamAccents(outcome, gameSlug);

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {outcome.teams.map((t, i) => {
        const isWinner = winners.has(i);
        const accent = accents[i];
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: teams have no stable id; not reorderable.
          <span key={i} className="inline-flex max-w-full items-center gap-1">
            {/* A big team (Clocktower: 9 a side) wraps instead of running out
                of the card on a phone. Every bubble overlaps its left
                neighbour; the padding gives the first one back its edge. */}
            <span className="flex min-w-0 flex-wrap gap-y-1 pl-1.5 [&>*]:-ml-1.5">
              {t.members.map((m) => (
                <AvatarBubble
                  key={m.userId}
                  name={m.displayName}
                  tone={isWinner ? "winner" : "loser"}
                  accent={accent}
                  isMe={m.userId === currentUserId}
                  crossed={m.eliminated ? "voted out" : undefined}
                  title={[
                    m.role
                      ? `${m.displayName} — ${m.role}${isClocktowerTraveller(m.role) ? " (Traveller)" : ""}`
                      : m.displayName,
                    m.eliminated ? " (voted out)" : "",
                  ].join("")}
                />
              ))}
            </span>
            {t.wedges && (
              <WedgePie wedges={t.wedges} arts={artsWedgeForScenario(outcome.scenario)} />
            )}
            {outcome.decryptoRounds ? (
              <DecryptoTokens rounds={outcome.decryptoRounds} team={i} />
            ) : (
              hasScore &&
              typeof t.score === "number" && (
                <span className="text-xs tabular-nums text-fg-muted">{t.score}</span>
              )
            )}
            {i < outcome.teams.length - 1 && (
              <MicroLabel className="text-fg-disabled" inheritColor>
                vs
              </MicroLabel>
            )}
          </span>
        );
      })}
      {outcome.moderator && (
        <Storyteller moderator={outcome.moderator} currentUserId={currentUserId} />
      )}
      {isSensoSlug(gameSlug) && hasScore && (
        <SensoRung tiebreak={sensoTeamsStandings(outcome.teams).tiebreak} />
      )}
    </div>
  );
}

function Storyteller({
  moderator,
  currentUserId,
}: {
  moderator: NonNullable<MatchOutcomeTeams["moderator"]>;
  currentUserId: string | null;
}) {
  const title = moderator.role
    ? `${moderator.displayName} — Storyteller (${moderator.role})`
    : `${moderator.displayName} — Storyteller`;
  return (
    <span className="inline-flex items-center gap-1 border-l border-line-soft pl-2" title={title}>
      <span className="relative inline-flex">
        <AvatarBubble
          name={moderator.displayName}
          tone="neutral"
          title={title}
          isMe={moderator.userId === currentUserId}
        />
        {/* Book icon overlay so the Storyteller reads as "runs the game", not
            as just another loser-toned player. Pinned to the bottom-right of
            the avatar with a small ring matching the row background. */}
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -right-1 inline-grid h-3.5 w-3.5 place-items-center rounded-full bg-surface-900 text-accent-300 ring-1 ring-line"
        >
          <BookIcon className="h-2.5 w-2.5" />
        </span>
      </span>
      {moderator.role && <MicroLabel>{moderator.role}</MicroLabel>}
    </span>
  );
}

function LastStandingInline({
  outcome,
  gameSlug,
  currentUserId,
}: {
  outcome: MatchOutcomeLastStanding;
  gameSlug: string | null;
  currentUserId: string | null;
}) {
  // Survivors sorted by their explicit standing when one was recorded (poker
  // chip order — 1 = most chips), otherwise kept in list order.
  const survivors = outcome.players
    .filter((p) => p.eliminationOrder === undefined)
    .sort(
      (a, b) =>
        (a.survivorRank ?? Number.POSITIVE_INFINITY) - (b.survivorRank ?? Number.POSITIVE_INFINITY),
    );
  const eliminated = outcome.players
    .filter((p) => p.eliminationOrder !== undefined)
    .sort((a, b) => (b.eliminationOrder ?? 0) - (a.eliminationOrder ?? 0));
  // With recorded standings only the chip leader reads as the winner; ranked
  // runners-up survived but didn't win the night.
  const ranks = outcome.players
    .map((p) => p.survivorRank)
    .filter((r): r is number => r !== undefined);
  const bestRank = ranks.length > 0 ? Math.min(...ranks) : undefined;
  const isChipLeader = (p: MatchOutcomeLastStanding["players"][number]) =>
    p.survivorRank === undefined || p.survivorRank === bestRank;
  const standingTitle = (p: MatchOutcomeLastStanding["players"][number]) => {
    const durak = gameSlug === DURAK_SLUG ? durakNote(p) : null;
    if (durak) return `${p.displayName} — ${durak}`;
    return p.survivorRank === undefined
      ? p.displayName
      : `${p.displayName} — #${p.survivorRank}${gameSlug === "poker" ? " in chips" : ""}`;
  };
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="inline-flex -space-x-1.5">
        {survivors.map((p) => (
          <AvatarBubble
            key={p.userId}
            name={p.displayName}
            tone={isChipLeader(p) ? "winner" : "loser"}
            isMe={p.userId === currentUserId}
            title={standingTitle(p)}
          />
        ))}
      </span>
      {eliminated.length > 0 && (
        <>
          <span className="text-fg-disabled">·</span>
          <span className="inline-flex -space-x-1.5">
            {eliminated.map((p) => (
              <AvatarBubble
                key={p.userId}
                name={p.displayName}
                tone="neutral"
                isMe={p.userId === currentUserId}
                title={standingTitle(p)}
              />
            ))}
          </span>
        </>
      )}
    </div>
  );
}

// Dungeon Mayhem: an elimination game recorded as last-standing. Mirrors
// PointlessFfaInline — show each player with the hero they played; survivors (last
// hero standing) get the gold winner tone and lead the row, the eliminated
// follow in reverse-knockout order. Sets in play (scenario) render as the
// subtitle above.
function DungeonMayhemInline({
  outcome,
  currentUserId,
}: {
  outcome: MatchOutcomeLastStanding;
  currentUserId: string | null;
}) {
  const isWinner = (p: MatchOutcomeLastStanding["players"][number]) =>
    p.eliminationOrder === undefined;
  const sorted = [...outcome.players].sort((a, b) => {
    const aWin = isWinner(a) ? 0 : 1;
    const bWin = isWinner(b) ? 0 : 1;
    if (aWin !== bWin) return aWin - bWin;
    // Both eliminated: whoever lasted longer (higher eliminationOrder) leads.
    if (a.eliminationOrder !== undefined && b.eliminationOrder !== undefined) {
      return b.eliminationOrder - a.eliminationOrder;
    }
    return a.displayName.localeCompare(b.displayName);
  });
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {sorted.map((p) => (
        <span key={p.userId} className="inline-flex items-center gap-1">
          <AvatarBubble
            name={p.displayName}
            tone={isWinner(p) ? "winner" : "loser"}
            isMe={p.userId === currentUserId}
            title={p.role ? `${p.displayName} — ${p.role}` : p.displayName}
          />
          {p.role && <MicroLabel>{p.role}</MicroLabel>}
        </span>
      ))}
    </div>
  );
}

function CoopInline({
  outcome,
  gameSlug,
  currentUserId,
}: {
  outcome: MatchOutcomeCoop;
  gameSlug: string | null;
  currentUserId: string | null;
}) {
  // A resolved win/loss wins the display even when a score rides along
  // (Quiztopia records both — the buildings split renders on the badge).
  if (outcome.outcome !== undefined) {
    const won = outcome.outcome === "win";
    const margin =
      outcome.score !== undefined && outcome.opponentScore !== undefined
        ? ` ${outcome.score}–${outcome.opponentScore}`
        : "";
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* Badge, not a hand-rolled pill — the Profile page's result pill is a
            Badge, and the two used to differ in weight and letter-spacing. */}
        <Badge tone={won ? "emerald" : "rose"}>{`${won ? "Won" : "Lost"}${margin}`}</Badge>
        <span className="inline-flex -space-x-1.5">
          {outcome.participants.map((p) => (
            <AvatarBubble
              key={p.userId}
              name={p.displayName}
              tone={won ? "winner" : "loser"}
              isMe={p.userId === currentUserId}
              title={p.role ? `${p.displayName} — ${p.role}` : p.displayName}
            />
          ))}
        </span>
        <CoopLeaders outcome={outcome} />
      </div>
    );
  }
  // Scored co-ops (Just One) have no win/loss — show the score + flavour tier.
  if (outcome.score !== undefined) {
    // Preview shows the score only; the flavour tier lives in the form / detail.
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex -space-x-1.5">
          {outcome.participants.map((p) => (
            <AvatarBubble
              key={p.userId}
              name={p.displayName}
              tone="winner"
              isMe={p.userId === currentUserId}
            />
          ))}
        </span>
        <Badge tone="amber">
          {outcome.score}
          {coopMaxScoreForSlug(gameSlug) !== undefined ? ` / ${coopMaxScoreForSlug(gameSlug)}` : ""}
        </Badge>
      </div>
    );
  }
  const won = outcome.outcome === "win";
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {/* Badge, not a hand-rolled pill — the Profile page's result pill is a
          Badge, and the two used to differ in weight and letter-spacing. */}
      <Badge tone={won ? "emerald" : "rose"}>{won ? "Won" : "Lost"}</Badge>
      <span className="inline-flex -space-x-1.5">
        {outcome.participants.map((p) => (
          <AvatarBubble
            key={p.userId}
            name={p.displayName}
            tone={won ? "winner" : "loser"}
            isMe={p.userId === currentUserId}
            title={p.role ? `${p.displayName} — ${p.role}` : p.displayName}
          />
        ))}
      </span>
      <CoopLeaders outcome={outcome} />
    </div>
  );
}

// A co-op's leader (The Crew's captain): role caption + first name after the
// party, so who led each mission reads at a glance.
function CoopLeaders({ outcome }: { outcome: MatchOutcomeCoop }) {
  return outcome.participants
    .filter((p) => p.role)
    .map((p) => (
      <span key={p.userId} className="inline-flex items-center gap-1 text-3xs text-fg-muted">
        <MicroLabel>{p.role}</MicroLabel>
        {p.displayName.trim().split(/\s+/)[0]}
      </span>
    ));
}

function DndInline({
  outcome,
  currentUserId,
}: {
  outcome: MatchOutcomeCoop;
  currentUserId: string | null;
}) {
  const resolution = resolutionOf(outcome);
  const badge =
    resolution === "win"
      ? { text: "Won", tone: "emerald" as const }
      : resolution === "loss"
        ? { text: "Lost", tone: "rose" as const }
        : { text: "Ongoing", tone: "sky" as const };
  // Avatar tone: winners glow, a wipe dims the party; an ongoing session is muted.
  const tone = resolution === "win" ? "winner" : resolution === "loss" ? "loser" : "neutral";
  const casualties = outcome.participants.filter((p) => p.condition);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Badge tone={badge.tone}>{badge.text}</Badge>
      <span className="inline-flex -space-x-1.5">
        {outcome.participants.map((p) => {
          const cond = p.condition ? conditionMeta(p.condition) : null;
          return (
            <AvatarBubble
              key={p.userId}
              name={p.displayName}
              tone={tone}
              isMe={p.userId === currentUserId}
              title={cond ? `${p.displayName} — ${cond.full}` : p.displayName}
            />
          );
        })}
      </span>
      {casualties.map((p) => {
        const cond = conditionMeta(p.condition as NonNullable<typeof p.condition>);
        return (
          <span
            key={p.userId}
            title={cond ? `${p.displayName} — ${cond.full}` : undefined}
            className="inline-flex items-center gap-0.5 text-3xs text-fg-muted"
          >
            <span aria-hidden="true">{cond?.icon}</span>
            {p.displayName}
          </span>
        );
      })}
      {outcome.moderator && (
        <DungeonMaster moderator={outcome.moderator} currentUserId={currentUserId} />
      )}
    </div>
  );
}

// The Dungeon Master, shown exactly like Blood on the Clocktower's Storyteller:
// a muted avatar with a book-icon overlay marking "runs the game", set off from
// the party by a divider. Reuses the same visual language as {@link Storyteller}.
function DungeonMaster({
  moderator,
  currentUserId,
}: {
  moderator: NonNullable<MatchOutcomeCoop["moderator"]>;
  currentUserId: string | null;
}) {
  const title = `${moderator.displayName} — Dungeon Master`;
  return (
    <span className="inline-flex items-center gap-1 border-l border-line-soft pl-2" title={title}>
      <span className="relative inline-flex">
        <AvatarBubble
          name={moderator.displayName}
          tone="neutral"
          title={title}
          isMe={moderator.userId === currentUserId}
        />
        <span
          aria-hidden="true"
          className="absolute -right-1 -bottom-1 inline-grid h-3.5 w-3.5 place-items-center rounded-full bg-surface-900 text-accent-300 ring-1 ring-line"
        >
          <BookIcon className="h-2.5 w-2.5" />
        </span>
      </span>
      <MicroLabel>DM</MicroLabel>
    </span>
  );
}

function OneVsManyInline({
  outcome,
  currentUserId,
}: {
  outcome: MatchOutcomeOneVsMany;
  currentUserId: string | null;
}) {
  const soloWon = outcome.winnerSide === "solo";
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="inline-flex items-center gap-1">
        <AvatarBubble
          name={outcome.solo.displayName}
          tone={soloWon ? "winner" : "loser"}
          isMe={outcome.solo.userId === currentUserId}
          title={
            outcome.solo.roleLabel
              ? `${outcome.solo.displayName} — ${outcome.solo.roleLabel}`
              : outcome.solo.displayName
          }
        />
        {outcome.solo.roleLabel && <MicroLabel>{outcome.solo.roleLabel}</MicroLabel>}
      </span>
      <MicroLabel className="text-fg-disabled" inheritColor>
        vs
      </MicroLabel>
      <span className="inline-flex items-center gap-1">
        <span className="inline-flex -space-x-1.5">
          {outcome.team.members.map((m) => (
            <AvatarBubble
              key={m.userId}
              name={m.displayName}
              tone={!soloWon ? "winner" : "loser"}
              isMe={m.userId === currentUserId}
            />
          ))}
        </span>
        {outcome.team.roleLabel && <MicroLabel>{outcome.team.roleLabel}</MicroLabel>}
      </span>
    </div>
  );
}
