import type { LobbyHero, LobbyView } from "@boardgames/core/protocol";
import { MAX_GROUP_PLAYERS } from "@boardgames/core/protocol";
import { useEffect, useState } from "react";
import {
  CampaignGallery,
  optionChoice,
  SetupBriefing,
  SetupChoiceCards,
  SetupFooter,
  SetupOptions,
  SetupSection,
} from "../../../components/setup";
import {
  Avatar,
  Button,
  CopyField,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingState,
} from "../../../components/ui";
import { adventureCover } from "../campaign-art";
import {
  leaveLobby,
  useAdventures,
  useJoinLobby,
  useLobbies,
  useLobby,
  useLobbyCompanions,
  useLobbyOptions,
  useOpenLobby,
  usePickHero,
  useStartLobby,
} from "./api";
import { cap, type QuickHero, quickHeroOptions } from "./quick-hero";
import { ADVENTURE_TIERS, adventureTiles } from "./shelves";

// D&D Multiplayer: several people, one AI Dungeon Master. A party forms in a lobby — the host
// picks the adventure, friends join with a 6-letter code, everyone brings a hero (one of the
// adventure's premades or a quick hero), the host adds AI companions to fill the party and sets
// off. The run itself is the same screen as Singleplayer.

const DEFAULT_OPTIONS = { difficulty: "standard", narration: "standard", language: "en" } as const;

/** The first screen: start a party for an adventure, or join one by code. */
export function GroupStart({ onLobby }: { onLobby: (lobbyId: string) => void }) {
  const adventures = useAdventures();
  const lobbies = useLobbies();
  const open = useOpenLobby();
  const join = useJoinLobby();
  const [code, setCode] = useState("");
  const list = adventures.data?.adventures ?? [];

  if (adventures.isPending) return <LoadingState label="Opening the shelf…" />;
  if (adventures.error) return <ErrorAlert message="Couldn't load the adventures." />;
  if (list.length === 0)
    return (
      <EmptyState
        title="No adventures yet"
        description="An adventure appears here once it has been prepared for online play."
      />
    );

  const mine = (lobbies.data?.lobbies ?? []).filter((l) => l.status === "open");
  return (
    <SetupBriefing
      title="Adventure with friends"
      eyebrow="Dungeons & Dragons · an AI Dungeon Master · 2–5 people"
      blurb="Everyone plays their own hero; the AI runs the adventure for the whole party."
    >
      <SetupSection label="Join a party">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            join.mutate(code, { onSuccess: ({ lobby }) => onLobby(lobby.id) });
          }}
        >
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
            placeholder="Party code"
            aria-label="Party code"
            className="w-40 font-mono tracking-label"
          />
          <Button
            type="submit"
            variant="tinted"
            tone="amber"
            disabled={code.length !== 6 || join.isPending}
          >
            Join
          </Button>
          {mine.map((l) => (
            <Button key={l.id} variant="ghost" onClick={() => onLobby(l.id)}>
              Back to {l.adventureTitle} · {l.seats.length} in the party
            </Button>
          ))}
        </form>
        {join.error && <ErrorAlert message={join.error.message} />}
      </SetupSection>
      <SetupSection label={open.isPending ? "Gathering the party…" : "Or start a party for"}>
        <CampaignGallery
          noun="adventure"
          titleFont="fantasy"
          searchable={list.length > 12}
          groups={ADVENTURE_TIERS}
          campaigns={adventureTiles(list, () => ({ disabled: open.isPending }))}
          onOpen={(packId) =>
            open.mutate(
              { packId, options: DEFAULT_OPTIONS },
              { onSuccess: ({ lobby }) => onLobby(lobby.id) },
            )
          }
        />
      </SetupSection>
      {open.error && <ErrorAlert message={open.error.message} />}
    </SetupBriefing>
  );
}

/** A party forming: seats, heroes, companions, options and the host's Start. */
export function LobbyScreen({
  lobbyId,
  onStarted,
  onLeft,
}: {
  lobbyId: string;
  onStarted: (runId: string) => void;
  onLeft: () => void;
}) {
  const lobbyQ = useLobby(lobbyId);
  const adventures = useAdventures();
  const lobby = lobbyQ.data?.lobby;
  const runId = lobby?.runId ?? null;
  useEffect(() => {
    if (runId) onStarted(runId);
  }, [runId, onStarted]);

  if (lobbyQ.isPending || adventures.isPending) return <LoadingState label="Finding the party…" />;
  if (lobbyQ.error || !lobby) return <ErrorAlert message="This party is gone." />;
  if (lobby.status === "closed")
    return (
      <EmptyState
        title="The party broke up"
        description="The host closed this party."
        action={<Button onClick={onLeft}>Back</Button>}
      />
    );
  const adv = adventures.data?.adventures.find((a) => a.id === lobby.packId);
  if (!adv) return <ErrorAlert message="This adventure isn't available any more." />;
  return <LobbyBody lobby={lobby} adv={adv} onLeft={onLeft} />;
}

type Adventure = NonNullable<ReturnType<typeof useAdventures>["data"]>["adventures"][number];

function LobbyBody({
  lobby,
  adv,
  onLeft,
}: {
  lobby: LobbyView;
  adv: Adventure;
  onLeft: () => void;
}) {
  const isHost = lobby.hostId === lobby.you;
  const me = lobby.seats.find((s) => s.userId === lobby.you);
  const pick = usePickHero(lobby.id);
  const companions = useLobbyCompanions(lobby.id);
  const options = useLobbyOptions(lobby.id);
  const start = useStartLobby(lobby.id);
  const [draft, setDraft] = useState<"quick" | string>(
    me?.hero?.kind === "premade" ? me.hero.premadeId : "quick",
  );
  const [quick, setQuick] = useState<QuickHero>(
    me?.hero?.kind === "quick"
      ? {
          name: me.hero.name,
          speciesId: me.hero.speciesId,
          classId: me.hero.classId,
          backgroundId: me.hero.backgroundId,
        }
      : { name: "", speciesId: "human", classId: "fighter", backgroundId: "soldier" },
  );

  const takenByOthers = new Set(
    lobby.seats.flatMap((s) =>
      s.userId !== lobby.you && s.hero?.kind === "premade" ? [s.hero.premadeId] : [],
    ),
  );
  const heroPremades = new Set(
    lobby.seats.flatMap((s) => (s.hero?.kind === "premade" ? [s.hero.premadeId] : [])),
  );
  const room = MAX_GROUP_PLAYERS - lobby.seats.length;
  const ready = lobby.seats.every((s) => s.hero !== null);
  const draftHero: LobbyHero | null =
    draft === "quick"
      ? quick.name.trim()
        ? { kind: "quick", ...quick, name: quick.name.trim() }
        : null
      : { kind: "premade", premadeId: draft };
  const opts = lobby.options;

  return (
    <SetupBriefing
      title={adv.title}
      eyebrow={`Party of ${lobby.seats.length + lobby.companions.length} · levels ${adv.levelRange.min}–${adv.levelRange.max} · an AI Dungeon Master`}
      blurb={adv.tagline}
      art={adventureCover(adv.id) ?? adv.art}
      actions={
        <Button size="sm" variant="ghost" onClick={() => void leaveLobby(lobby.id).finally(onLeft)}>
          {isHost ? "Close party" : "Leave"}
        </Button>
      }
      footer={
        isHost ? (
          <SetupFooter
            disabled={!ready || lobby.seats.length < 2 || start.isPending}
            startLabel={
              start.isPending
                ? "The DM sets the scene…"
                : lobby.seats.length < 2
                  ? "Waiting for friends to join"
                  : ready
                    ? "Set off"
                    : "Waiting for everyone's hero"
            }
            onStart={() => start.mutate()}
          />
        ) : (
          <p className="text-center text-sm text-fg-muted">
            {ready
              ? "Waiting for the host to set off…"
              : "Pick your hero — the host starts once everyone has one."}
          </p>
        )
      }
    >
      <SetupSection
        label="The party"
        aside={
          <span className="text-xs text-fg-muted">
            Share the code: friends open Multiplayer → Join
          </span>
        }
      >
        <div className="flex flex-col gap-2">
          <CopyField value={lobby.code} ariaLabel="Party code" mono />
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {lobby.seats.map((s) => (
              <li
                key={s.userId}
                className="flex items-center gap-2 rounded-ui-md border border-line-soft bg-fill-soft px-2 py-1.5"
              >
                <Avatar name={s.name} image={s.picture} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="text-fg-strong">{s.name}</span>
                  {s.userId === lobby.hostId && <span className="text-fg-muted"> · host</span>}
                  <span className="block truncate text-xs text-fg-muted">
                    {s.heroLabel ?? "choosing a hero…"}
                  </span>
                </span>
              </li>
            ))}
            {lobby.companions.map((id) => {
              const p = adv.premades.find((x) => x.id === id);
              return (
                <li
                  key={id}
                  className="flex items-center gap-2 rounded-ui-md border border-dashed border-line-soft px-2 py-1.5"
                >
                  <Avatar name={p?.name ?? id} image={p?.portrait ?? null} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    <span className="text-fg-primary">{p?.name ?? id}</span>
                    <span className="block truncate text-xs text-fg-muted">AI companion</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </SetupSection>

      <SetupSection label="Your hero">
        <SetupChoiceCards
          label="Your hero"
          choices={[
            {
              id: "quick",
              label: "Your own hero",
              description: "Pick a name, species and class.",
              meta: "Quick hero",
            },
            ...adv.premades
              .filter((p) => !takenByOthers.has(p.id) && !lobby.companions.includes(p.id))
              .map((p) => ({
                id: p.id,
                label: p.name,
                description: p.persona,
                meta: `${cap(p.speciesId)} ${cap(p.classId)}`,
              })),
          ]}
          value={draft}
          onChange={setDraft}
        />
        {draft === "quick" && <SetupOptions options={quickHeroOptions(quick, setQuick)} />}
        <div className="flex items-center gap-2">
          <Button
            variant="tinted"
            tone="amber"
            disabled={!draftHero || pick.isPending}
            onClick={() => draftHero && pick.mutate(draftHero)}
          >
            {me?.hero ? "Bring this hero instead" : "Bring this hero"}
          </Button>
          {pick.error && <ErrorAlert message={pick.error.message} />}
        </div>
      </SetupSection>

      {isHost && (
        <SetupSection label="Companions and options">
          <SetupOptions
            options={[
              {
                id: "companions",
                label: "AI companions",
                span: "full",
                summary: lobby.companions.length === 0 ? "None" : `${lobby.companions.length}`,
                about: "Heroes the DM plays alongside the party. A party is at most five.",
                control: (
                  <div className="flex flex-wrap gap-1.5">
                    {adv.premades
                      .filter((p) => !heroPremades.has(p.id))
                      .map((p) => {
                        const on = lobby.companions.includes(p.id);
                        return (
                          <Button
                            key={p.id}
                            size="sm"
                            variant={on ? "tinted" : "ghost"}
                            tone="amber"
                            disabled={
                              (!on && room - lobby.companions.length <= 0) || companions.isPending
                            }
                            onClick={() =>
                              companions.mutate(
                                on
                                  ? lobby.companions.filter((x) => x !== p.id)
                                  : [...lobby.companions, p.id],
                              )
                            }
                          >
                            {p.name} <span className="text-fg-muted">· {cap(p.classId)}</span>
                          </Button>
                        );
                      })}
                  </div>
                ),
              },
              {
                id: "difficulty",
                label: "Difficulty",
                span: "m",
                summary: cap(opts.difficulty),
                about: "How hard the fights are and whether a fallen hero can die for good.",
                choice: optionChoice(
                  opts.difficulty,
                  [
                    {
                      value: "story",
                      label: "Story",
                      hint: "Nobody dies; the fallen get back up after the fight.",
                    },
                    { value: "standard", label: "Standard", hint: "The rules as written." },
                    {
                      value: "deadly",
                      label: "Deadly",
                      hint: "Foes have half as many hit points again; death is final.",
                    },
                  ],
                  (difficulty) => options.mutate({ ...opts, difficulty }),
                ),
              },
              {
                id: "narration",
                label: "Narration",
                span: "m",
                summary: cap(opts.narration),
                about: "How much the DM writes each turn.",
                choice: optionChoice(
                  opts.narration,
                  [
                    { value: "brief", label: "Brief" },
                    { value: "standard", label: "Standard" },
                    { value: "rich", label: "Rich" },
                  ],
                  (narration) => options.mutate({ ...opts, narration }),
                ),
              },
              {
                id: "language",
                label: "The DM speaks",
                span: "s",
                summary: opts.language === "de" ? "Deutsch" : "English",
                about: "The language the DM narrates and speaks in.",
                choice: optionChoice(
                  opts.language,
                  [
                    { value: "en", label: "English" },
                    { value: "de", label: "Deutsch" },
                  ],
                  (language) => options.mutate({ ...opts, language }),
                ),
              },
            ]}
          />
        </SetupSection>
      )}
      {start.error && <ErrorAlert message={start.error.message} />}
    </SetupBriefing>
  );
}
