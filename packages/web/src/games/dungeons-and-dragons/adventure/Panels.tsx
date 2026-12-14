import { allSkills } from "@boardgames/core/games/dungeons-and-dragons/engine/character";
import { spellById } from "@boardgames/core/games/dungeons-and-dragons/srd/index";
import type { PartyUnitView, RunView } from "@boardgames/core/protocol";
import { Button, Modal, ModalBody, ProgressBar } from "../../../components/ui";
import { cn } from "../../../lib/cn";

const mod = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const cap = (s: string) => s.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());

export function PartyRail({
  run,
  onSheet,
  onLevelUp,
}: {
  run: RunView;
  onSheet: (id: string) => void;
  onLevelUp: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {run.party.map((p) => (
        <PartyCard
          key={p.id}
          p={p}
          mine={p.id === run.hero}
          current={run.battle?.current === p.id}
          onSheet={() => onSheet(p.id)}
          onLevelUp={() => onLevelUp(p.id)}
        />
      ))}
      <div className="mt-1 text-xs text-fg-muted">
        Day {run.time.day}, {String(Math.floor(run.time.minute / 60)).padStart(2, "0")}:
        {String(run.time.minute % 60).padStart(2, "0")} · {(run.cp / 100).toFixed(2)} gp
      </div>
    </div>
  );
}

function PartyCard({
  p,
  mine,
  current,
  onSheet,
  onLevelUp,
}: {
  p: PartyUnitView;
  /** The viewer's own hero. */
  mine: boolean;
  current: boolean;
  onSheet: () => void;
  onLevelUp: () => void;
}) {
  const cls = Object.entries(p.def.classes)
    .map(([c, l]) => `${cap(c)} ${l}`)
    .join(" / ");
  const ratio = p.def.maxHp > 0 ? Math.max(0, p.hp / p.def.maxHp) : 0;
  return (
    <div
      className={cn(
        "rounded-card-md border p-2.5",
        current ? "border-amber-300/70 bg-amber-950/30" : "border-line-soft bg-fill-soft",
      )}
    >
      <Button
        variant="ghost"
        size="sm"
        block
        align="start"
        onClick={onSheet}
        className="justify-between gap-2 px-0"
      >
        <span className="truncate font-fantasy text-sm font-bold text-fg-strong">
          {p.def.name}
          {mine ? (
            <span className="ml-1 text-2xs text-amber-300">you</span>
          ) : p.player ? (
            <span className="ml-1 text-2xs text-sky-300">{p.player}</span>
          ) : null}
        </span>
        <span className="shrink-0 text-2xs text-fg-muted">{cls}</span>
      </Button>
      <div className="mt-1.5 flex items-center gap-2">
        <ProgressBar
          value={ratio}
          label={`${p.def.name} hit points`}
          tone={ratio > 0.5 ? "emerald" : ratio > 0.2 ? "amber" : "rose"}
          className="flex-1"
        />
        <span className="w-16 text-right text-xs tabular-nums text-fg-secondary">
          {p.hp}/{p.def.maxHp}
          {p.tempHp > 0 && <span className="text-sky-300"> +{p.tempHp}</span>}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1 text-2xs">
        <span className="text-fg-muted">AC {p.def.ac}</span>
        {p.dead && <span className="text-rose-300">dead</span>}
        {!p.dead && p.hp <= 0 && (
          <span className="text-rose-300">
            dying {p.stable ? "(stable)" : `✓${p.deathSaves.successes} ✗${p.deathSaves.failures}`}
          </span>
        )}
        {p.conditions.map((c) => (
          <span key={c} className="rounded-full bg-fill px-1.5 text-amber-100">
            {c}
          </span>
        ))}
        {p.effects.map((e) => (
          <span key={e} className="rounded-full bg-fill px-1.5 text-sky-200">
            {e}
          </span>
        ))}
        {p.slotsLeft.some((n) => n > 0) && (
          <span className="text-fg-muted">
            slots{" "}
            {p.slotsLeft
              .map((n, i) => (n > 0 ? `${i + 1}:${n}` : null))
              .filter(Boolean)
              .join(" ")}
          </span>
        )}
      </div>
      {p.levelUp && (
        <Button size="xs" variant="tinted" tone="amber" className="mt-1.5" onClick={onLevelUp}>
          Level up!
        </Button>
      )}
    </div>
  );
}

export function Journal({ run, onRewind }: { run: RunView; onRewind: (seq: number) => void }) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      <section>
        <h3 className="font-fantasy text-xs font-bold tracking-label text-amber-200/80">
          {run.chapter.title}
        </h3>
        <p className="text-fg-secondary">{run.chapter.goal}</p>
      </section>
      {run.quests.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="font-fantasy text-xs font-bold tracking-label text-amber-200/80">
            Quests
          </h3>
          {run.quests.map((q) => (
            <div key={q.id}>
              <p
                className={cn(
                  "font-semibold",
                  q.done ? "text-fg-muted line-through" : "text-fg-primary",
                )}
              >
                {q.title}
              </p>
              <ul className="ml-3 list-disc text-xs text-fg-secondary">
                {q.stages.map((s) => (
                  <li key={s.text} className={s.done ? "text-fg-disabled line-through" : ""}>
                    {s.text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      {run.clues.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="font-fantasy text-xs font-bold tracking-label text-amber-200/80">
            What you know
          </h3>
          {run.clues.map((c) => (
            <p key={c.id} className="text-xs text-fg-secondary">
              ✦ {c.text}
            </p>
          ))}
        </section>
      )}
      {run.npcs.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="font-fantasy text-xs font-bold tracking-label text-amber-200/80">
            People
          </h3>
          {run.npcs.map((n) => (
            <p key={n.id} className="text-xs text-fg-secondary">
              <span className="font-semibold text-fg-primary">{n.name}</span> — {n.role}{" "}
              <span className="text-fg-muted">({n.attitude})</span>
            </p>
          ))}
        </section>
      )}
      <section className="flex flex-col gap-1">
        <h3 className="font-fantasy text-xs font-bold tracking-label text-amber-200/80">Places</h3>
        {run.atlas.map((l) => (
          <p
            key={l.id}
            className={cn(
              "text-xs",
              l.id === run.location.id ? "text-amber-100" : "text-fg-secondary",
            )}
          >
            {l.id === run.location.id ? "◆" : "◇"} {l.name}
          </p>
        ))}
      </section>
      {run.inventory.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="font-fantasy text-xs font-bold tracking-label text-amber-200/80">Pack</h3>
          {run.inventory.map((i) => (
            <p
              key={`${i.name}-${i.carrier ?? ""}`}
              className="text-xs text-fg-secondary"
              title={i.note}
            >
              {i.count > 1 ? `${i.count}× ` : ""}
              {i.name}
            </p>
          ))}
        </section>
      )}
      {run.autosaves.length > 1 && (
        <section className="flex flex-col gap-1">
          <h3 className="font-fantasy text-xs font-bold tracking-label text-amber-200/80">
            Go back to…
          </h3>
          {run.autosaves.slice(0, 6).map((a) => (
            <Button
              key={a.seq}
              variant="ghost"
              size="xs"
              align="start"
              onClick={() => onRewind(a.seq)}
            >
              ↶ {a.label}
            </Button>
          ))}
        </section>
      )}
    </div>
  );
}

export function SheetModal({ unit, onClose }: { unit: PartyUnitView | null; onClose: () => void }) {
  if (!unit) return null;
  const d = unit.def;
  const skills = allSkills(d);
  return (
    <Modal onClose={onClose} title={d.name} size="lg">
      <ModalBody>
        <div className="flex flex-col gap-4 text-sm">
          <p className="text-fg-secondary">
            {cap(d.type)} ·{" "}
            {Object.entries(d.classes)
              .map(([c, l]) => `${cap(c)} ${l}`)
              .join(" / ")}{" "}
            · AC {d.ac} · HP {unit.hp}/{d.maxHp} · Speed {d.speed.walk} ft · Proficiency{" "}
            {mod(d.proficiency)} · Passive Perception {d.senses.passivePerception}
          </p>
          <div className="grid grid-cols-6 gap-2">
            {(["str", "dex", "con", "int", "wis", "cha"] as const).map((a) => (
              <div key={a} className="rounded-card-md bg-fill p-2 text-center">
                <div className="text-2xs uppercase text-fg-muted">{a}</div>
                <div className="font-fantasy text-lg font-bold text-fg-strong">
                  {d.abilities[a]}
                </div>
                <div className="text-2xs text-fg-secondary">save {mod(d.saves[a])}</div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3">
            {Object.entries(skills).map(([k, v]) => (
              <span
                key={k}
                className={cn(
                  "text-xs",
                  d.skills[k as keyof typeof d.skills] !== undefined
                    ? "text-fg-primary"
                    : "text-fg-muted",
                )}
              >
                {cap(k)} {mod(v)}
              </span>
            ))}
          </div>
          <section>
            <h3 className="font-fantasy text-xs font-bold text-amber-200/80">Actions</h3>
            {d.actions.map((a) => (
              <p key={a.id} className="text-xs text-fg-secondary">
                <span className="font-semibold text-fg-primary">{a.name}.</span> {a.desc}
              </p>
            ))}
          </section>
          {d.spellcasting && (
            <section>
              <h3 className="font-fantasy text-xs font-bold text-amber-200/80">
                Spells (DC {d.spellcasting.dc}, {mod(d.spellcasting.attackBonus)} to hit)
              </h3>
              <p className="text-xs text-fg-secondary">
                {[...d.spellcasting.cantrips, ...d.spellcasting.spells]
                  .map((s) => spellById(s)?.name ?? s)
                  .join(" · ")}
              </p>
            </section>
          )}
          {(d.features.length > 0 || d.narrative.length > 0) && (
            <section>
              <h3 className="font-fantasy text-xs font-bold text-amber-200/80">Features</h3>
              <p className="text-xs text-fg-secondary">{d.features.map(cap).join(" · ")}</p>
              {d.narrative.map((n) => (
                <p key={n.slice(0, 40)} className="mt-1 text-xs text-fg-muted">
                  {n}
                </p>
              ))}
            </section>
          )}
          {d.persona && <p className="text-xs italic text-fg-muted">{d.persona}</p>}
        </div>
      </ModalBody>
    </Modal>
  );
}
