import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { games as gameRegistry } from "../../games/registry";
import type { GameDefinition } from "../../games/types.ts";
import { compareForHeadcount, coversWindow } from "../../lib/bgg-format";
import {
  type Attendee,
  type AvailableGames,
  adminResetGameVotes,
  fetchAvailableGames,
  type ReactionAggregate,
} from "../../lib/calendar-games";
import { togglePicksLock } from "../../lib/calendar-locks";
import { kickRsvp, type RsvpStatus, setRsvp } from "../../lib/calendar-rsvps";
import { qk } from "../../lib/query-keys";

// Data layer for the RSVP modal: the availability query, the three mutations,
// and the values derived directly from query data. Extracted verbatim from
// RsvpModal so the component is left with view logic only. The view-only
// derivations (lock/user state, headingDate, view toggles) stay in the
// component.

type UseRsvpAvailabilityArgs = {
  date: string;
  /** Mirrors the previous `enabled: !!lock` on the games query. */
  enabled: boolean;
};

type UseRsvpAvailabilityResult = {
  gamesQuery: UseQueryResult<AvailableGames>;
  setRsvpMutation: UseMutationResult<
    unknown,
    Error,
    { status: RsvpStatus; auto?: boolean },
    unknown
  >;
  togglePicksLockMutation: UseMutationResult<unknown, Error, { on: boolean }, unknown>;
  kickMutation: UseMutationResult<unknown, Error, { userId: string }, unknown>;
  /** Admin: clear the night's game votes — everyone's, or one person's (`userId`). */
  resetVotesMutation: UseMutationResult<unknown, Error, { userId?: string } | undefined, unknown>;
  /** Coming for sure, unnamed guests included. */
  definiteCount: number;
  /** Open night: people counted in without an account or a name. */
  extraGuests: number;
  tentativeCount: number;
  reactions: Record<string, ReactionAggregate>;
  topSlugs: string[];
  /** Admins only: the next ranked games that just missed `topSlugs`. */
  runnerUpSlugs: string[];
  attendees: Attendee[];
  ownedSlugs: string[];
  /** Copies new to an attending owner — the picker's New frame. */
  newSlugs: ReadonlySet<string>;
  availableGames: GameDefinition[];
  hypedCount: number;
  /** The headcount window games must cover: `[lo, hi]`. */
  playerWindow: { lo: number; hi: number };
  /** Whether the viewer's reactions count on this night (see AvailableGames). */
  viewerCanReact: boolean;
};

export function useRsvpAvailability({
  date,
  enabled,
}: UseRsvpAvailabilityArgs): UseRsvpAvailabilityResult {
  const queryClient = useQueryClient();

  const gamesQuery = useQuery({
    queryKey: qk.availableGames(date),
    queryFn: ({ signal }) => fetchAvailableGames(date, signal),
    enabled,
  });

  // Invalidating alone is not enough: while the FIRST fetch is still in
  // flight (no data yet) React Query joins it instead of restarting it, so a
  // change made meanwhile — the auto-RSVP fires as the modal opens — would be
  // missing from the list until the next refetch. Cancel it, then refetch.
  const refreshGames = async () => {
    await queryClient.cancelQueries({ queryKey: qk.availableGames(date) });
    await queryClient.invalidateQueries({ queryKey: qk.availableGames(date) });
  };

  const setRsvpMutation = useMutation({
    mutationFn: ({ status, auto }: { status: RsvpStatus; auto?: boolean }) =>
      setRsvp(date, status, auto ?? false),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: qk.calendarLocks() });
      void refreshGames();
    },
  });

  const togglePicksLockMutation = useMutation({
    mutationFn: ({ on }: { on: boolean }) => togglePicksLock(date, on),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: qk.calendarLocks() });
      void refreshGames();
    },
  });

  const kickMutation = useMutation({
    mutationFn: ({ userId }: { userId: string }) => kickRsvp(date, userId),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: qk.calendarLocks() });
      void refreshGames();
    },
  });

  const resetVotesMutation = useMutation({
    mutationFn: (vars?: { userId?: string }) => adminResetGameVotes(date, vars?.userId),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: qk.calendarLocks() });
      void refreshGames();
    },
  });

  // A headcount: an open night's unnamed guests are coming for sure.
  const extraGuests = gamesQuery.data?.extraGuests ?? 0;
  const definiteCount = (gamesQuery.data?.definiteCount ?? 0) + extraGuests;
  const tentativeCount = gamesQuery.data?.tentativeCount ?? 0;
  const reactions = gamesQuery.data?.reactions ?? {};
  const topSlugs = gamesQuery.data?.topSlugs ?? [];
  const runnerUpSlugs = gamesQuery.data?.runnerUpSlugs ?? [];
  const attendees = gamesQuery.data?.attendees ?? [];
  const ownedSlugs = gamesQuery.data?.ownedSlugs ?? [];
  // Copies new to an attending owner — the picker's New frame, and the
  // cohort `compareForHeadcount` ranks first.
  const newSlugs = useMemo(() => new Set(gamesQuery.data?.newSlugs ?? []), [gamesQuery.data]);

  // The window the server planned for: an open night widens from the
  // definite headcount to the maybes; a private night is its seat count both
  // ways (the host plans for the table they set).
  const playerWindow = useMemo(
    () =>
      gamesQuery.data?.playerWindow ?? {
        lo: definiteCount,
        hi: definiteCount + tentativeCount,
      },
    [gamesQuery.data, definiteCount, tentativeCount],
  );
  const viewerCanReact = gamesQuery.data?.viewerCanReact ?? true;

  const availableGames = useMemo(() => {
    const data = gamesQuery.data;
    if (!data || data.ownedSlugs.length === 0) return [];
    const ownedSet = new Set(data.ownedSlugs);
    const { lo, hi } = playerWindow;
    // Only suggest games that fit *every* headcount in the [definite,
    // definite+tentative] window — see `coversWindow` doc. A max-4 game
    // on a 4-going/3-maybe night would lock out the maybes if it became
    // the pick, so it's filtered out here even though `fitsRange` would
    // have allowed it (carousel cards use the looser overlap test).
    const filtered = gameRegistry.filter((g) => ownedSet.has(g.slug) && coversWindow(g, lo, hi));
    // Ranks each game individually — see `compareForHeadcount`. Family members
    // compete separately here, so a family's position is won by its single
    // best-ranked sibling; `groupForPresentation` records that sibling as the
    // unit's anchor and the carousel opens the card on it.
    return filtered.sort((a, b) => compareForHeadcount(a, b, lo, newSlugs));
  }, [gamesQuery.data, newSlugs, playerWindow]);

  const hypedCount = useMemo(
    () => availableGames.filter((g) => (reactions[g.slug]?.hype ?? 0) > 0).length,
    [availableGames, reactions],
  );

  return {
    gamesQuery,
    setRsvpMutation,
    togglePicksLockMutation,
    kickMutation,
    resetVotesMutation,
    definiteCount,
    extraGuests,
    tentativeCount,
    reactions,
    topSlugs,
    runnerUpSlugs,
    attendees,
    ownedSlugs,
    newSlugs,
    availableGames,
    hypedCount,
    playerWindow,
    viewerCanReact,
  };
}
