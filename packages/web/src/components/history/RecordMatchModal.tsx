import { scoreRaceForSlug } from "@boardgames/core/history/score-race";
import { TRIVIAL_PURSUIT_SLUG } from "@boardgames/core/history/trivial-pursuit";
import type {
  HistoryListResponse,
  MatchKind,
  MatchOutcome,
  MatchOutcomeCoop,
  MatchOutcomeFreeForAll,
  MatchOutcomeLastStanding,
  MatchOutcomeOneVsMany,
  MatchOutcomeTeams,
  MatchRecord,
  Participant,
} from "@boardgames/core/history/types";
import { campaignNightFor } from "@boardgames/core/ical/campaign";
import { nightDate } from "@boardgames/core/protocol";
import { type InfiniteData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { coopLeaderRole, defaultKindForSlug, kindForVariant } from "../../games/match-kinds";
import { defaultVariantValue, variantConfigForSlug } from "../../games/match-variants";
import { games } from "../../games/registry";
import { coopMaxScoreForSlug, isSingleWinnerFfa, isWinDrawLossFfa } from "../../games/score-config";
import { isVillainousSlug } from "../../games/villainous/villains";
import { useAdminUsers } from "../../hooks/useAdminUsers.ts";
import { fetchCalendarLocks } from "../../lib/calendar-locks";
import { fetchDndOpenCampaigns, recordMatch, updateMatch } from "../../lib/match-history";
import { dateKey as localDayKey } from "../../lib/offline-availability";
import { qk } from "../../lib/query-keys";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { ErrorAlert } from "../ui/ErrorAlert";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Modal, ModalBody, ModalFooter } from "../ui/Modal";
import { Select } from "../ui/Select";
import { Surface } from "../ui/Surface";
import { Textarea } from "../ui/Textarea";
import { isDndSlug } from "./dnd";
import { DURAK_SLUG } from "./durak-record";
import { ClocktowerForm } from "./forms/ClocktowerForm";
import { CoopForm } from "./forms/CoopForm";
import { DecryptoForm } from "./forms/DecryptoForm";
import { DndForm } from "./forms/DndForm";
import { DungeonMayhemForm } from "./forms/DungeonMayhemForm";
import { DurakForm } from "./forms/DurakForm";
import { FreeForAllForm } from "./forms/FreeForAllForm";
import { JaipurForm } from "./forms/JaipurForm";
import { JustOneForm } from "./forms/JustOneForm";
import { LastStandingForm } from "./forms/LastStandingForm";
import { LovecraftLetterForm } from "./forms/LovecraftLetterForm";
import { OneVsManyForm } from "./forms/OneVsManyForm";
import { QuiztopiaForm } from "./forms/QuiztopiaForm";
import { ResistanceForm } from "./forms/ResistanceForm";
import { ScoredCoopForm } from "./forms/ScoredCoopForm";
import { ScoreRaceForm } from "./forms/ScoreRaceForm";
import { SensoForm } from "./forms/SensoForm";
import { SensoTeamsForm } from "./forms/SensoTeamsForm";
import { SingleWinnerForm } from "./forms/SingleWinnerForm";
import { isSensoSlug } from "./forms/senso-standings";
import { TeamsForm } from "./forms/TeamsForm";
import { TrivialPursuitForm } from "./forms/TrivialPursuitForm";
import { TrivialPursuitTeamsForm } from "./forms/TrivialPursuitTeamsForm";
import { VillainousForm } from "./forms/VillainousForm";
import { WerewolfForm } from "./forms/WerewolfForm";
import { WinDrawLossForm } from "./forms/WinDrawLossForm";
import { GamePicker } from "./GamePicker";
import { GameVariantPicker } from "./GameVariantPicker";
import {
  applyParticipants,
  applyScenario,
  attendeesOf,
  carryOverParticipants,
  describeOutcomeError,
  emptyOutcome,
  getScenario,
  localInputToIso,
  sortLockKeys,
  standaloneDay,
  standaloneDayToIso,
  stripRaceRounds,
  toCreateInput,
} from "./outcome";
import type { PickerUser } from "./ParticipantPicker";

type User = PickerUser;

const KIND_OPTIONS: { kind: MatchKind; label: string; hint: string }[] = [
  { kind: "free-for-all", label: "Free-for-all", hint: "Each player has a score; highest wins." },
  { kind: "teams", label: "Teams", hint: "Two or more teams; team scores compared." },
  { kind: "last-standing", label: "Elimination", hint: "Players eliminated; survivors win." },
  { kind: "coop", label: "Co-op", hint: "All players together vs the game." },
  { kind: "one-vs-many", label: "One vs many", hint: "One player against the rest (e.g. Mr. X)." },
];

type State =
  | { mode: "create"; dateKey: string | null; playedAt?: string }
  | { mode: "edit"; match: MatchRecord };

type Props = {
  state: State;
  onClose: () => void;
  onSaved: () => void;
};

export function RecordMatchModal({ state, onClose, onSaved }: Props) {
  // Shared with the AdminPage user table — both consume the validated
  // rows from the same qk.adminUsers() cache entry, so opening the modal
  // while the admin page is open does not re-fetch.
  const usersQuery = useAdminUsers();

  const locksQuery = useQuery({
    queryKey: qk.calendarLocks(),
    queryFn: ({ signal }) => fetchCalendarLocks(signal),
  });

  const allUsers: User[] = useMemo(
    () => (usersQuery.data ?? []).map((u) => ({ id: u.id, name: u.name, guest: u.guest === true })),
    [usersQuery.data],
  );

  // Initial values from edit-target or sensible defaults for create.
  const initial = useMemo(() => {
    if (state.mode === "edit") {
      return {
        dateKey: state.match.dateKey,
        playedAt: state.match.playedAt,
        gameSlug: state.match.gameSlug,
        gameTitle: state.match.gameTitle,
        kind: state.match.outcome.kind,
        outcome: state.match.outcome,
        notes: state.match.notes ?? "",
      };
    }
    return {
      dateKey: state.dateKey,
      // A standalone "+ Match" on a past day group seeds that day; the top-level
      // "Record match" passes nothing and falls back to today. Standalone
      // matches keep a day, never a time (see standaloneDayToIso).
      playedAt: standaloneDayToIso(
        state.playedAt ? standaloneDay(state.playedAt) : localDayKey(new Date()),
      ),
      gameSlug: null as string | null,
      gameTitle: "",
      kind: "free-for-all" as MatchKind,
      outcome: emptyOutcome("free-for-all", []) as MatchOutcome,
      notes: "",
    };
  }, [state]);

  const [dateKey, setDateKey] = useState<string | null>(initial.dateKey);
  const [playedAt, setPlayedAt] = useState<string>(initial.playedAt);
  const [gameSlug, setGameSlug] = useState<string | null>(initial.gameSlug);
  const [gameTitle, setGameTitle] = useState<string>(initial.gameTitle);
  const [kind, setKind] = useState<MatchKind>(initial.kind);
  const [outcome, setOutcome] = useState<MatchOutcome>(initial.outcome);
  const [notes, setNotes] = useState<string>(initial.notes);

  // Ongoing campaign names for the D&D form's dropdown. Only fetched once the
  // user is actually recording D&D, so it stays off the hot path for every
  // other game.
  const dndCampaignsQuery = useQuery({
    queryKey: qk.dndOpenCampaigns(),
    queryFn: ({ signal }) => fetchDndOpenCampaigns(signal),
    enabled: isDndSlug(gameSlug),
  });
  const [error, setError] = useState<string | null>(null);

  // When a game night is picked, the match's date+time is implied by that
  // night's calendar entry — no separate "played at" picker needed. We
  // synthesize playedAt from the lock's eventTime (or 20:00 as a sane
  // default) the first time we see a given dateKey, and again whenever
  // the user changes it. In edit mode we keep the row's existing playedAt
  // until the user picks a *different* dateKey from the original.
  const lastDateKeyRef = useRef<string | null>(state.mode === "edit" ? state.match.dateKey : null);
  useEffect(() => {
    if (lastDateKeyRef.current === dateKey) return;
    lastDateKeyRef.current = dateKey;
    if (!dateKey) {
      // Back to standalone: keep the day that was showing, drop the night's time.
      if (state.mode === "create") setPlayedAt((prev) => standaloneDayToIso(standaloneDay(prev)));
      return;
    }
    const eventTime = locksQuery.data?.[dateKey]?.eventTime ?? "20:00";
    // A second night's key carries a suffix ("2026-09-18_2") — the day is
    // the date part only, or the timestamp is invalid and falls back to now.
    setPlayedAt(localInputToIso(`${nightDate(dateKey)}T${eventTime}`));
  }, [dateKey, locksQuery.data, state.mode]);

  // Auto-pick the match kind from the game's typical mode whenever the user
  // selects a registry game. Only fires when the slug actually changes so it
  // doesn't trample manual overrides. Skipped in edit mode — the row already
  // stores the kind the admin chose.
  const lastSlugRef = useRef<string | null>(initial.gameSlug);
  useEffect(() => {
    if (state.mode === "edit") return;
    if (lastSlugRef.current === gameSlug) return;
    lastSlugRef.current = gameSlug;
    // Seed the variant default ("Standard", "Base", …) so a new match starts
    // with a value instead of an empty subtitle. Replaces any scenario carried
    // over from the previously-picked game — undefined here clears it.
    const scenario = defaultVariantValue(gameSlug);
    const guess = kindForVariant(gameSlug, scenario) ?? defaultKindForSlug(gameSlug);
    if (guess) setKind(guess);
    setOutcome((prev) => {
      const next = applyScenario(
        guess ? carryOverParticipants(guess, prev) : stripRaceRounds(prev),
        scenario,
      );
      // D&D starts UNRESOLVED (ongoing) with an empty campaign name — the common
      // case is a mid-campaign session, so pre-selecting "won" would be a
      // footgun. The campaign name is required before the match can be saved.
      if (isDndSlug(gameSlug) && next.kind === "coop") {
        const { outcome: _o, score: _s, ...rest } = next;
        return { ...rest, campaign: next.campaign ?? "" };
      }
      return next;
    });
  }, [gameSlug, state.mode]);

  // A campaign night (picks locked on a campaign game) plays that one game, so
  // recording a match for it starts with the game filled in. Once per night,
  // only when the picker is still empty — a game already chosen is never
  // replaced. The picker keeps its own text, so it is remounted to show it.
  const [gamePickerKey, setGamePickerKey] = useState(0);
  const campaignFillRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.mode === "edit" || !dateKey) return;
    const lock = locksQuery.data?.[dateKey];
    if (!lock) return; // wait for the night's lock to load
    if (campaignFillRef.current === dateKey) return;
    campaignFillRef.current = dateKey;
    const slug = lock.topGameSlug;
    if (!slug || !campaignNightFor(lock.picksLockedAt, slug)) return;
    if (gameSlug !== null || gameTitle.trim() !== "") return;
    setGameSlug(slug);
    setGameTitle(games.find((g) => g.slug === slug)?.title ?? slug);
    setGamePickerKey((k) => k + 1);
  }, [dateKey, locksQuery.data, state.mode, gameSlug, gameTitle]);

  // Whenever the user picks a different game night, replace the participant
  // list with that night's RSVP=yes set. Switching nights without the players
  // refreshing is confusing — the previous night's people aren't relevant any
  // more. Skipped in edit mode and when clearing back to standalone.
  const lastPrefilledRef = useRef<string | null>(state.mode === "edit" ? "_edit_" : null);
  useEffect(() => {
    if (state.mode === "edit") return;
    if (allUsers.length === 0) return;
    if (lastPrefilledRef.current === dateKey) return;
    lastPrefilledRef.current = dateKey;
    if (!dateKey) return;
    const fromLock = locksQuery.data?.[dateKey];
    if (!fromLock) return;
    const yesIds = Object.entries(fromLock.rsvps ?? {})
      .filter(([, status]) => status === "yes")
      .map(([userId]) => userId);
    const participants: Participant[] = allUsers
      .filter((u) => yesIds.includes(u.id))
      .map((u) => ({ userId: u.id, displayName: u.name }));
    setOutcome((prev) => applyParticipants(prev.kind, prev, participants));
  }, [dateKey, allUsers, locksQuery.data, state.mode]);

  // A standalone evening has no RSVPs to prefill from, so take its people from
  // the matches already recorded on that day: attendees are entered once per
  // evening. Fires when the day changes (and once on open), only in create
  // mode, and leaves the roster alone when nothing was recorded that day.
  const queryClient = useQueryClient();
  const standaloneDayKey = dateKey ? null : standaloneDay(playedAt);
  const lastStandalonePrefillRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.mode === "edit" || !standaloneDayKey) return;
    if (lastStandalonePrefillRef.current === standaloneDayKey) return;
    lastStandalonePrefillRef.current = standaloneDayKey;
    const pages = queryClient.getQueryData<InfiniteData<HistoryListResponse>>(qk.history())?.pages;
    const sameDay = (pages ?? [])
      .flatMap((p) => p.matches)
      .filter((m) => m.dateKey === null && standaloneDay(m.playedAt) === standaloneDayKey);
    const attendees = attendeesOf(sameDay);
    if (attendees.length === 0) return;
    setOutcome((prev) => applyParticipants(prev.kind, prev, attendees));
  }, [standaloneDayKey, state.mode, queryClient]);

  // A variant that decides the kind (Dobble Connect: Speed = free-for-all,
  // Standard = teams) switches the form with it, keeping the roster.
  function changeVariant(next: MatchOutcome) {
    const implied = kindForVariant(gameSlug, getScenario(next));
    if (!implied || implied === kind) {
      setOutcome(next);
      return;
    }
    setKind(implied);
    setOutcome(applyScenario(carryOverParticipants(implied, next), getScenario(next)));
  }

  function changeKind(nextKind: MatchKind) {
    setKind(nextKind);
    // Carry the variant tag across the kind switch — it's a property of the
    // game, not the kind, so flipping Teams↔Free-for-all shouldn't drop it.
    setOutcome(applyScenario(carryOverParticipants(nextKind, outcome), getScenario(outcome)));
  }

  const playedAtId = useId();
  const dateKeyId = useId();
  const notesId = useId();

  // Stable idempotency key for this record session. The modal is mounted fresh
  // per open (conditionally rendered), so this is one id per new match, reused
  // across a double-click or network retry — the server records it once.
  const clientIdRef = useRef(crypto.randomUUID());

  const saveMutation = useMutation({
    mutationFn: async () => {
      const trimmedTitle = gameTitle.trim();
      if (!trimmedTitle) throw new Error("Game title is required");
      const outcomeError = describeOutcomeError(outcome, gameSlug);
      if (outcomeError) throw new Error(outcomeError);
      const input = toCreateInput({
        dateKey,
        playedAt,
        gameSlug,
        gameTitle: trimmedTitle,
        outcome,
        notes,
      });
      if (state.mode === "edit") {
        return updateMatch(state.match.id, input);
      }
      return recordMatch({ ...input, clientId: clientIdRef.current });
    },
    onSuccess: () => onSaved(),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save"),
  });

  const scoreRace = scoreRaceForSlug(gameSlug);

  return (
    <Modal
      onClose={onClose}
      size="lg"
      eyebrow="History"
      title={state.mode === "edit" ? "Edit match" : "Record a match"}
    >
      <ModalBody>
        <Field label="Game" htmlFor="rmm-game">
          <GamePicker
            key={gamePickerKey}
            slug={gameSlug}
            title={gameTitle}
            onChange={({ slug, title }) => {
              setGameSlug(slug);
              setGameTitle(title);
            }}
          />
        </Field>

        <Field
          label="Game night"
          htmlFor={dateKeyId}
          hint={
            dateKey
              ? "Time taken from the night's calendar entry"
              : "Pick a locked night, or leave standalone for a one-off"
          }
        >
          <Select
            id={dateKeyId}
            value={dateKey ?? ""}
            onChange={(e) => setDateKey(e.target.value || null)}
          >
            <option value="">Standalone (no calendar lock)</option>
            {sortLockKeys(Object.keys(locksQuery.data ?? {})).map((d) => (
              <option key={d} value={d}>
                {nightDate(d)}
                {locksQuery.data?.[d]?.host?.name ? ` — ${locksQuery.data[d].host?.name}` : ""}
              </option>
            ))}
          </Select>
        </Field>

        {!dateKey && (
          <Field
            label="Date"
            htmlFor={playedAtId}
            hint="Players already recorded on this day are filled in"
          >
            <Input
              id={playedAtId}
              type="date"
              required
              value={standaloneDay(playedAt)}
              onChange={(e) => {
                if (e.target.value) setPlayedAt(standaloneDayToIso(e.target.value));
              }}
            />
          </Field>
        )}

        <Field label="Match type" htmlFor="rmm-kind">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {KIND_OPTIONS.map((opt) => (
              <Chip
                key={opt.kind}
                pressed={kind === opt.kind}
                tone="accent"
                size="sm"
                block
                title={opt.hint}
                onClick={() => changeKind(opt.kind)}
              >
                {opt.label}
              </Chip>
            ))}
          </div>
        </Field>

        {variantConfigForSlug(gameSlug) && (
          <GameVariantPicker gameSlug={gameSlug} outcome={outcome} onChange={changeVariant} />
        )}

        <Surface variant="tile" padding="md">
          {kind === "free-for-all" &&
            (isVillainousSlug(gameSlug) ? (
              <VillainousForm
                users={allUsers}
                gameSlug={gameSlug}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
              />
            ) : gameSlug === "lovecraft-letter" ? (
              <LovecraftLetterForm
                users={allUsers}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
              />
            ) : isWinDrawLossFfa(gameSlug) ? (
              <WinDrawLossForm
                users={allUsers}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
              />
            ) : gameSlug === TRIVIAL_PURSUIT_SLUG ? (
              <TrivialPursuitForm
                users={allUsers}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
              />
            ) : isSingleWinnerFfa(gameSlug) ? (
              <SingleWinnerForm
                users={allUsers}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
              />
            ) : gameSlug === "jaipur" ? (
              <JaipurForm
                users={allUsers}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
              />
            ) : scoreRace ? (
              <ScoreRaceForm
                users={allUsers}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
                race={scoreRace}
              />
            ) : isSensoSlug(gameSlug) ? (
              <SensoForm
                users={allUsers}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
              />
            ) : (
              <FreeForAllForm
                users={allUsers}
                value={outcome as MatchOutcomeFreeForAll}
                onChange={setOutcome}
                gameSlug={gameSlug}
              />
            ))}
          {kind === "teams" &&
            (gameSlug === "blood-on-the-clocktower" ? (
              <ClocktowerForm
                users={allUsers}
                value={outcome as MatchOutcomeTeams}
                onChange={setOutcome}
              />
            ) : gameSlug === "one-night-ultimate-werewolf" ? (
              <WerewolfForm
                users={allUsers}
                value={outcome as MatchOutcomeTeams}
                onChange={setOutcome}
              />
            ) : gameSlug === "the-resistance" ? (
              <ResistanceForm
                users={allUsers}
                value={outcome as MatchOutcomeTeams}
                onChange={setOutcome}
              />
            ) : gameSlug === "decrypto" ? (
              <DecryptoForm
                users={allUsers}
                value={outcome as MatchOutcomeTeams}
                onChange={setOutcome}
              />
            ) : gameSlug === TRIVIAL_PURSUIT_SLUG ? (
              <TrivialPursuitTeamsForm
                users={allUsers}
                value={outcome as MatchOutcomeTeams}
                onChange={setOutcome}
                gameSlug={gameSlug}
              />
            ) : isSensoSlug(gameSlug) ? (
              <SensoTeamsForm
                users={allUsers}
                value={outcome as MatchOutcomeTeams}
                onChange={setOutcome}
              />
            ) : (
              <TeamsForm
                users={allUsers}
                value={outcome as MatchOutcomeTeams}
                onChange={setOutcome}
                gameSlug={gameSlug}
              />
            ))}
          {kind === "last-standing" &&
            (gameSlug === DURAK_SLUG ? (
              <DurakForm
                users={allUsers}
                value={outcome as MatchOutcomeLastStanding}
                onChange={setOutcome}
              />
            ) : gameSlug === "dungeon-mayhem" ? (
              <DungeonMayhemForm
                users={allUsers}
                value={outcome as MatchOutcomeLastStanding}
                onChange={setOutcome}
              />
            ) : (
              <LastStandingForm
                users={allUsers}
                value={outcome as MatchOutcomeLastStanding}
                onChange={setOutcome}
                gameSlug={gameSlug}
              />
            ))}
          {kind === "coop" &&
            (isDndSlug(gameSlug) ? (
              <DndForm
                users={allUsers}
                value={outcome as MatchOutcomeCoop}
                onChange={setOutcome}
                openCampaigns={dndCampaignsQuery.data ?? []}
              />
            ) : gameSlug === "just-one" ? (
              <JustOneForm
                users={allUsers}
                value={outcome as MatchOutcomeCoop}
                onChange={setOutcome}
              />
            ) : gameSlug === "quiztopia" ? (
              <QuiztopiaForm
                users={allUsers}
                value={outcome as MatchOutcomeCoop}
                onChange={setOutcome}
              />
            ) : coopMaxScoreForSlug(gameSlug) !== undefined ? (
              <ScoredCoopForm
                users={allUsers}
                value={outcome as MatchOutcomeCoop}
                onChange={setOutcome}
                maxScore={coopMaxScoreForSlug(gameSlug) as number}
              />
            ) : (
              <CoopForm
                users={allUsers}
                value={outcome as MatchOutcomeCoop}
                onChange={setOutcome}
                leaderRole={coopLeaderRole(gameSlug)}
              />
            ))}
          {kind === "one-vs-many" && (
            <OneVsManyForm
              users={allUsers}
              value={outcome as MatchOutcomeOneVsMany}
              onChange={setOutcome}
            />
          )}
        </Surface>

        <Field label="Notes" htmlFor={notesId} hint="Optional, max 2000 chars">
          <Textarea
            id={notesId}
            value={notes}
            onChange={(e) => setNotes(e.target.value.slice(0, 2000))}
            rows={3}
            placeholder="Anything memorable…"
          />
        </Field>
      </ModalBody>

      <ModalFooter
        start={
          error ? (
            <ErrorAlert message={error} />
          ) : (
            <span className="text-xs text-fg-muted">
              {usersQuery.data === undefined
                ? "Loading users…"
                : `${allUsers.length} known players`}
            </span>
          )
        }
      >
        <Button variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          loading={saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          {state.mode === "edit" ? "Save" : "Record"}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
