import type { BattleCommand } from "@boardgames/core/games/dungeons-and-dragons/engine/commands";
import type { EngineEvent } from "@boardgames/core/games/dungeons-and-dragons/engine/events";
import type { GetRunResponse, RunView, TurnView } from "@boardgames/core/protocol";
import { useEffect, useMemo, useRef, useState } from "react";
import { GameScreen } from "../../../components/game-layout";
import type { GameMenuItem } from "../../../components/game-layout/GameMenu";
import { Button, ErrorAlert, LoadingState, Textarea } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import { useAction, useBattle, usePostTurn, useRewind, useRoll, useRun, useRunStream } from "./api";
import { ActionTray, BattleBoard, InitiativeRibbon } from "./BattleBoard";
import { useBattleUi } from "./battle-ui";
import { Journal, PartyRail, SheetModal } from "./Panels";

const BG = "bg-gradient-to-b from-dnd-ink via-surface-950 to-black";

function nameIn(run: RunView, id: string): string {
  return (
    run.party.find((p) => p.id === id)?.def.name ??
    run.others.find((o) => o.id === id)?.name ??
    (id === "hazard" ? "The trap" : id === "dm" ? "Fate" : id)
  );
}

/** One engine event as a small line in the feed (rolls show their dice). */
function EventLine({ e, run }: { e: EngineEvent; run: RunView }) {
  const n = (id: string) => nameIn(run, id);
  if (
    e.type === "roll" &&
    (e.purpose === "check" ||
      e.purpose === "save" ||
      e.purpose === "attack" ||
      e.purpose === "death-save")
  ) {
    const faces = e.roll.dice.map((d) => (d.kept ? String(d.value) : `(${d.value})`)).join(" ");
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs",
          e.success === true
            ? "border-emerald-500/50 text-emerald-200"
            : e.success === false
              ? "border-rose-500/50 text-rose-200"
              : "border-line text-fg-secondary",
        )}
      >
        🎲 {n(e.who)} · {e.label} · [{faces}]
        {e.roll.modifier !== 0
          ? e.roll.modifier > 0
            ? `+${e.roll.modifier}`
            : e.roll.modifier
          : ""}{" "}
        = <b>{e.roll.total}</b>
        {e.target !== undefined && <span className="text-fg-muted">vs {e.target}</span>}
      </span>
    );
  }
  if (e.type === "damage")
    return (
      <span className="text-2xs text-rose-200/80">
        {n(e.target)} −{e.amount} {e.damageType}
        {e.modifier ? ` (${e.modifier})` : ""}
      </span>
    );
  if (e.type === "heal" && e.amount > 0)
    return (
      <span className="text-2xs text-emerald-200/80">
        {n(e.target)} +{e.amount}
      </span>
    );
  if (e.type === "condition")
    return (
      <span className="text-2xs text-amber-200/80">
        {n(e.target)} {e.added ? "is" : "no longer"} {e.condition}
      </span>
    );
  if (e.type === "died") return <span className="text-2xs text-rose-300">{n(e.who)} falls</span>;
  if (e.type === "dropped") return <span className="text-2xs text-rose-300">{n(e.who)} drops</span>;
  if (e.type === "xp") return <span className="text-2xs text-amber-300">+{e.each} XP each</span>;
  if (e.type === "level-up")
    return (
      <span className="text-2xs text-amber-300">
        {n(e.who)} reaches level {e.level}!
      </span>
    );
  if (e.type === "item" && e.gained)
    return (
      <span className="text-2xs text-sky-200/80">
        Gained {e.count > 1 ? `${e.count}× ` : ""}
        {e.itemId}
      </span>
    );
  if (e.type === "gold")
    return (
      <span className="text-2xs text-amber-200/80">
        {e.amountCp >= 0 ? "+" : ""}
        {(e.amountCp / 100).toFixed(2)} gp
      </span>
    );
  if (e.type === "battle-start")
    return <span className="font-fantasy text-xs text-rose-200">⚔ Battle!</span>;
  if (e.type === "battle-end")
    return (
      <span className="font-fantasy text-xs text-amber-200">The fight is over ({e.outcome}).</span>
    );
  if (e.type === "rest")
    return (
      <span className="text-2xs text-emerald-200/80">
        {e.kind === "long" ? "Long rest" : "Short rest"} taken
      </span>
    );
  return null;
}

function TurnBlock({ t, run }: { t: TurnView; run: RunView }) {
  const shown = t.events.filter((e) =>
    [
      "roll",
      "damage",
      "heal",
      "condition",
      "died",
      "dropped",
      "xp",
      "level-up",
      "item",
      "gold",
      "battle-start",
      "rest",
    ].includes(e.type),
  );
  return (
    <article className="flex flex-col gap-2">
      {t.input && (
        <p className="self-end rounded-card-md bg-fill px-3 py-2 text-sm text-fg-primary">
          {t.input}
        </p>
      )}
      {shown.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {shown.map((e, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a turn's events are append-only and never reorder.
            <EventLine key={`${t.id}-${i}`} e={e} run={run} />
          ))}
        </div>
      )}
      {t.narration && (
        <p className="whitespace-pre-line font-serif-body text-base leading-relaxed text-amber-50/90">
          {t.narration}
        </p>
      )}
      {t.speech.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: spoken lines are append-only and never reorder.
        <p key={`${t.id}-s${i}`} className="text-sm text-fg-primary">
          <span className="font-fantasy font-bold text-amber-200">{s.name}:</span> “{s.text}”
        </p>
      ))}
      {t.status === "processing" && (
        <p className="animate-pulse text-sm italic text-fg-muted">The Dungeon Master considers…</p>
      )}
      {t.status === "error" && t.error && <ErrorAlert message={t.error} />}
    </article>
  );
}

function RollCard({
  t,
  onRoll,
  busy,
  mine,
}: {
  t: TurnView;
  onRoll: () => void;
  busy: boolean;
  /** Is the roll this viewer's to throw? (Multiplayer: only the named hero's player rolls.) */
  mine: boolean;
}) {
  const p = t.pending;
  if (!p) return null;
  return (
    <div className="flex w-full items-center gap-3 rounded-card-lg border border-amber-400/60 bg-amber-950/40 px-4 py-2">
      <div className="min-w-0 flex-1">
        <p className="font-fantasy text-sm font-bold text-amber-100">
          {p.whoName}: {p.label.replace(/\b\w/g, (m) => m.toUpperCase())} (
          {p.modifier >= 0 ? "+" : ""}
          {p.modifier}){p.advantage !== "normal" ? ` · ${p.advantage}` : ""}
        </p>
        <p className="truncate text-xs text-fg-secondary">{p.reason}</p>
      </div>
      {mine ? (
        <Button variant="solid" tone="amber" size="lg" onClick={onRoll} disabled={busy}>
          🎲 Roll
        </Button>
      ) : (
        <span className="text-sm text-fg-secondary">Waiting for {p.whoName} to roll…</span>
      )}
    </div>
  );
}

export function PlayScreen({ runId, onExit }: { runId: string; onExit: () => void }) {
  const q = useRun(runId);
  useRunStream(runId);
  if (q.isPending) return <LoadingState label="Opening the adventure…" />;
  if (q.error || !q.data) return <ErrorAlert message="Couldn't open this adventure." />;
  return <Play data={q.data} runId={runId} onExit={onExit} />;
}

function Play({
  data,
  runId,
  onExit,
}: {
  data: GetRunResponse;
  runId: string;
  onExit: () => void;
}) {
  const run = data.run;
  const post = usePostTurn(runId);
  const roll = useRoll(runId);
  const battle = useBattle(runId);
  const action = useAction(runId);
  const rewind = useRewind(runId);
  const [text, setText] = useState("");
  const [sheet, setSheet] = useState<string | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const turns = data.feed.turns;
  const last = turns[turns.length - 1];
  const open =
    last && (last.status === "processing" || last.status === "awaiting-roll") ? last : null;
  const send = (cmd: BattleCommand) => battle.mutate({ cmd, seq: run.seq });
  const ui = useBattleUi(run, send);

  // Follow the story: scroll down whenever a turn arrives, changes status or grows.
  const scrollKey = `${turns.length}|${last?.status ?? ""}|${last?.narration.length ?? 0}`;
  useEffect(() => {
    if (!scrollKey) return;
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [scrollKey]);

  // Multiplayer: a line sent while the DM speaks is queued for its next turn, not refused.
  const group = run.heroes.length > 1;
  const [queued, setQueued] = useState<string | null>(null);
  const blocked = !!open && !group;
  const say = (t: string) => {
    const v = t.trim();
    if (!v || blocked || post.isPending) return;
    post.mutate(
      { text: v, to: null },
      {
        onSuccess: (r) => {
          setText("");
          setQueued(r.queued ? v : null);
        },
      },
    );
  };
  const lastId = last?.id;
  useEffect(() => {
    // The DM's next turn took the queued line.
    if (lastId) setQueued(null);
  }, [lastId]);
  const current = run.battle?.current ?? null;
  const waitingOn =
    group && current && current !== run.hero && run.heroes.includes(current)
      ? run.party.find((p) => p.id === current)
      : null;
  const levelUp = (unit: string) =>
    action.mutate({
      action: { type: "level-up", unit, hp: "average", spells: [], cantrips: [] },
      seq: run.seq,
    });
  const busy = battle.isPending || action.isPending;
  const inBattle = run.battle !== null;
  const lastBattleEvents = useMemo(
    () => data.feed.loose.slice(-3).flatMap((l) => l.events),
    [data.feed.loose],
  );
  const error =
    post.error?.message ??
    roll.error?.message ??
    battle.error?.message ??
    action.error?.message ??
    rewind.error?.message ??
    null;
  const refused = battle.data?.refused ?? action.data?.refused ?? null;

  const menu: GameMenuItem[] = [
    {
      id: "short-rest",
      label: "Short rest (spend 1 Hit Die each)",
      group: "game",
      disabled: inBattle || !!open,
      onSelect: () =>
        action.mutate({
          action: {
            type: "short-rest",
            hitDice: Object.fromEntries(run.party.map((p) => [p.id, p.hp < p.def.maxHp ? 1 : 0])),
          },
          seq: run.seq,
        }),
    },
    {
      id: "long-rest",
      label: "Long rest",
      group: "game",
      disabled: inBattle || !!open,
      onSelect: () => action.mutate({ action: { type: "long-rest" }, seq: run.seq }),
    },
    {
      id: "flee",
      label: "Flee the fight",
      group: "game",
      disabled: !inBattle,
      onSelect: () => action.mutate({ action: { type: "flee" }, seq: run.seq }),
    },
    { id: "sheet", label: "Character sheet", group: "view", onSelect: () => setSheet(run.hero) },
    { id: "exit", label: "Leave (progress is saved)", group: "end", onSelect: onExit },
  ];

  const ended = run.status !== "active";
  return (
    <GameScreen
      background={BG}
      leftSidebarTitle="Party"
      leftSidebarLabel="Party"
      leftSidebar={<PartyRail run={run} onSheet={setSheet} onLevelUp={levelUp} />}
      sidebarTitle="Journal"
      sidebar={<Journal run={run} onRewind={(seq) => rewind.mutate(seq)} />}
      menu={menu}
      notice={
        open?.status === "awaiting-roll" ? (
          <RollCard
            t={open}
            mine={open.pending?.who === run.hero}
            busy={roll.isPending}
            onRoll={() => roll.mutate(open.id)}
          />
        ) : undefined
      }
      fanActions={
        inBattle ? (
          <span className="truncate text-xs text-fg-muted">
            {waitingOn
              ? `Waiting for ${waitingOn.player ?? "a friend"} (${waitingOn.def.name})…`
              : refused
                ? `⚠ ${refused}`
                : lastBattleEvents
                    .filter((e) => e.type === "attack")
                    .slice(-1)
                    .map((e) =>
                      e.type === "attack"
                        ? `${nameIn(run, e.attacker)} → ${nameIn(run, e.target)}: ${e.hit ? (e.crit ? "critical hit!" : "hit") : "miss"}`
                        : "",
                    )
                    .join("")}
          </span>
        ) : open?.status === "awaiting-roll" ? (
          <RollCard
            t={open}
            mine={open.pending?.who === run.hero}
            busy={roll.isPending}
            onRoll={() => roll.mutate(open.id)}
          />
        ) : (
          <div className="flex w-full flex-wrap justify-center gap-1.5">
            {(last?.status === "done" ? last.suggestions : []).map((s) => (
              <Button
                key={s}
                size="sm"
                variant="ghost"
                tone="amber"
                disabled={blocked || ended}
                onClick={() => say(s)}
              >
                {s}
              </Button>
            ))}
          </div>
        )
      }
      fan={
        inBattle ? (
          <ActionTray run={run} ui={ui} busy={busy} />
        ) : ended ? (
          <div className="flex items-center gap-3">
            <span className="font-fantasy text-amber-100">
              {run.ending?.title ?? (run.status === "lost" ? "The party has fallen." : "The end.")}
            </span>
            <Button onClick={onExit}>Back to the shelf</Button>
          </div>
        ) : (
          <form
            className="flex w-full items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              say(text);
            }}
          >
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  say(text);
                }
              }}
              rows={2}
              maxLength={1200}
              placeholder={
                run.dmResting ??
                (queued
                  ? `Queued: “${queued.slice(0, 60)}” — the DM answers it next`
                  : open
                    ? group
                      ? "The DM is speaking — what you say now is answered next"
                      : "The Dungeon Master is speaking…"
                    : `What does ${run.party.find((p) => p.id === run.hero)?.def.name ?? "your hero"} do?`)
              }
              disabled={blocked || !!run.dmResting}
              className="flex-1"
            />
            <Button
              type="submit"
              variant="solid"
              tone="amber"
              disabled={!text.trim() || blocked || post.isPending || !!run.dmResting}
            >
              Send
            </Button>
          </form>
        )
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <header className="flex shrink-0 items-baseline justify-between gap-3">
          <h2 className="truncate font-fantasy text-lg font-bold text-amber-100">
            {run.location.name}
          </h2>
          <span className="shrink-0 text-xs text-fg-muted">{run.adventureTitle}</span>
        </header>
        {error && <ErrorAlert message={error} />}
        {inBattle ? (
          <>
            <InitiativeRibbon run={run} />
            <BattleBoard run={run} ui={ui} />
          </>
        ) : (
          <div ref={feedRef} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-1">
            {data.feed.hasMore && (
              <p className="text-center text-2xs text-fg-muted">
                Earlier turns are in the chronicle.
              </p>
            )}
            {turns.map((t) => (
              <TurnBlock key={t.id} t={t} run={run} />
            ))}
            {run.ending && (
              <p className="whitespace-pre-line rounded-card-lg border border-amber-400/40 p-4 font-serif-body text-amber-50">
                {run.ending.epilogue}
              </p>
            )}
          </div>
        )}
      </div>
      <SheetModal
        unit={run.party.find((p) => p.id === sheet) ?? null}
        onClose={() => setSheet(null)}
      />
    </GameScreen>
  );
}
