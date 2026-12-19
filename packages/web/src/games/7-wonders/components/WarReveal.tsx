import type { SevenWondersPlayerView } from "@boardgames/core/games/7-wonders/machine";
import type { LogEntry } from "@boardgames/core/games/7-wonders/types";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Button, Modal, ModalBody, ModalFooter } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import { AGE_NUMERAL } from "../card-utils";
import { ageBackArt, artUrl } from "../logic/art";
import { passDirection, warRows } from "../logic/table";
import SevenIcon, { Amount } from "./SevenIcon";
import WonderMedallion from "./WonderMedallion";

type War = Extract<LogEntry, { type: "military" }>;
type Naval = Extract<LogEntry, { type: "naval" }>;

/** The summary closes itself after this long, unless the player is reading it (a pointer or a tap on it). */
const AUTO_CLOSE_MS = 9000;

/**
 * The end of an age, shown once as it lands (never for history already on
 * screen at mount): every border's battle in turn, the tokens it paid, and
 * which way the next age passes.
 */
export default function WarReveal({
  view,
  myIndex,
  names,
  force = false,
  onOpenChange,
}: {
  view: SevenWondersPlayerView;
  myIndex: number;
  names: readonly string[];
  /** Dev lab: open on the latest war already in the log. */
  force?: boolean;
  /** Told when a war opens and closes (the final one leads into the results). */
  onOpenChange?: (open: boolean) => void;
}) {
  const reduced = useReducedMotion();
  const wars = view.actionLog.filter((e): e is War => e.type === "military");
  const seen = useRef(force ? Math.max(0, wars.length - 1) : wars.length);
  const [war, setWar] = useState<War | null>(null);
  // Reading it: once the pointer rests on it or it is tapped, it waits for Continue.
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (wars.length <= seen.current) return;
    seen.current = wars.length;
    setHeld(false);
    setWar(wars[wars.length - 1]);
  }, [wars]);

  useEffect(() => {
    onOpenChange?.(war !== null);
  }, [war, onOpenChange]);

  useEffect(() => {
    if (!war || held) return;
    const t = setTimeout(() => setWar(null), AUTO_CLOSE_MS);
    return () => clearTimeout(t);
  }, [war, held]);

  if (!war) return null;
  const n = view.playerCount;
  const close = () => setWar(null);
  const rows = warRows(war, n);
  // Armada: the same Age's Naval Conflict, shown with its war.
  const naval = [...view.actionLog]
    .reverse()
    .find((e): e is Naval => e.type === "naval" && e.age === war.age);
  const nextAge = war.age < 3 ? ((war.age + 1) as 2 | 3) : null;
  const label = (seat: number) => (seat === myIndex ? "You" : names[seat]);

  return (
    <Modal
      onClose={close}
      size="lg"
      eyebrow={`End of Age ${AGE_NUMERAL[war.age]}`}
      title="War on every border"
      subheader={
        war.diplomats?.length
          ? `Shields are compared with both neighbours · sitting out by Diplomacy: ${war.diplomats.map(label).join(", ")}`
          : "Shields are compared with both neighbours"
      }
    >
      <ModalBody>
        <div onPointerEnter={() => setHeld(true)} onPointerDown={() => setHeld(true)}>
          {artUrl("bg-war") && (
            <motion.div
              initial={reduced ? false : { opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6 }}
              className="relative mb-3 h-36 overflow-hidden rounded-card-lg shadow-lg ring-1 ring-black/60"
            >
              <img
                src={artUrl("bg-war")}
                alt=""
                aria-hidden
                draggable={false}
                className="h-full w-full select-none object-cover"
                style={{ objectPosition: "50% 55%" }}
              />
              <div
                aria-hidden
                className="absolute inset-0"
                style={{ background: "linear-gradient(0deg, rgb(12 8 6 / 0.7), transparent 60%)" }}
              />
              <span
                className="absolute bottom-2 left-3 font-fantasy text-lg font-bold text-amber-100"
                style={{ textShadow: "0 2px 6px rgb(0 0 0 / 0.9)" }}
              >
                Age {AGE_NUMERAL[war.age]} ends in war
              </span>
            </motion.div>
          )}
          <ul className="flex flex-col gap-2 py-1">
            {rows.map((r, i) => (
              <motion.li
                key={`${r.boarding ? "b" : ""}${r.a}-${r.b}`}
                initial={reduced ? false : { opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: reduced ? 0 : 0.15 + i * 0.18 }}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-card-lg bg-fill px-2 py-2 ring-1 sm:gap-3 sm:px-3",
                  r.a === myIndex || r.b === myIndex ? "ring-accent-400/40" : "ring-line",
                )}
              >
                <Side view={view} seat={r.a} name={label(r.a)} token={r.ta} align="end" />
                <span
                  className="flex items-center gap-1.5 font-bold tabular-nums"
                  title={r.boarding ? "Boarding: across the table" : undefined}
                >
                  {r.boarding && (
                    <span className="text-4xs font-semibold uppercase tracking-label text-sky-300">
                      Boarding
                    </span>
                  )}
                  <span className={r.ta > 0 ? "text-amber-200" : "text-fg-muted"}>
                    {view.players[r.a].shields}
                  </span>
                  <SevenIcon name="shield" className="h-6 w-6" />
                  <span className={r.tb > 0 ? "text-amber-200" : "text-fg-muted"}>
                    {view.players[r.b].shields}
                  </span>
                </span>
                <Side view={view} seat={r.b} name={label(r.b)} token={r.tb} align="start" />
              </motion.li>
            ))}
          </ul>
          {naval && <NavalSection naval={naval} view={view} label={label} />}
        </div>
      </ModalBody>
      <ModalFooter
        start={
          <span className="flex items-center gap-2.5">
            {nextAge && ageBackArt(nextAge) && (
              <img
                src={ageBackArt(nextAge)}
                alt=""
                aria-hidden
                draggable={false}
                className="w-8 -rotate-6 select-none rounded-ui-md shadow-md ring-1 ring-black/60"
                style={{ aspectRatio: "2 / 3" }}
              />
            )}
            <span className="text-xs text-fg-secondary">
              {nextAge
                ? `Age ${AGE_NUMERAL[nextAge]} begins — hands pass ${passDirection(nextAge) === "left" ? "◂ left" : "right ▸"}`
                : "The last age is over — time to count"}
            </span>
          </span>
        }
      >
        <Button variant="primary" size="sm" onClick={close}>
          Continue
        </Button>
      </ModalFooter>
    </Modal>
  );
}

/** Armada: the Age's Naval Conflict — naval strength ranked, the tokens it paid. */
function NavalSection({
  naval,
  view,
  label,
}: {
  naval: Naval;
  view: SevenWondersPlayerView;
  label: (seat: number) => string | undefined;
}) {
  const order = naval.strengths
    .map((strength, seat) => ({ seat, strength }))
    .sort((x, y) => y.strength - x.strength);
  const token = (seat: number) => naval.outcomes.find((o) => o.playerIndex === seat)?.token ?? 0;
  return (
    <section className="mt-3 flex flex-col gap-2">
      <h3 className="font-fantasy text-sm font-bold text-sky-200">Naval Conflict</h3>
      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {order.map(({ seat, strength }) => {
          const t = token(seat);
          const p = view.players[seat];
          return (
            <li
              key={seat}
              className="flex items-center gap-2 rounded-card-lg bg-fill px-2 py-1.5 ring-1 ring-line"
            >
              <WonderMedallion
                wonderId={p.wonderId}
                side={p.side}
                stagesBuilt={p.stagesBuilt}
                className="h-7 w-7 shrink-0"
              />
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-fg-strong">
                {label(seat)}
              </span>
              <span className="text-2xs tabular-nums text-fg-secondary">
                {strength < 0 ? "sat out" : `⚓ ${strength}`}
              </span>
              <span
                className={cn(
                  "w-10 text-right text-xs font-bold tabular-nums",
                  t > 0 ? "text-emerald-300" : t < 0 ? "text-rose-300" : "text-fg-muted",
                )}
              >
                {t > 0 ? `+${t}` : t < 0 ? `−${-t}` : "—"}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * One side of a border. Wide, the name sits beside the medallion; on a phone
 * it goes under it on a line of its own (beside, a 360px row cut every name
 * to its first letter).
 */
function Side({
  view,
  seat,
  name,
  token,
  align,
}: {
  view: SevenWondersPlayerView;
  seat: number;
  name: string;
  token: number;
  align: "start" | "end";
}) {
  const p = view.players[seat];
  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-2",
        align === "end" && "flex-row-reverse text-right",
      )}
    >
      <span
        className={cn(
          "flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2",
          align === "end" ? "items-end sm:flex-row-reverse" : "items-start",
        )}
      >
        <WonderMedallion
          wonderId={p.wonderId}
          side={p.side}
          stagesBuilt={p.stagesBuilt}
          className="h-8 w-8 shrink-0 sm:h-9 sm:w-9"
        />
        <span className="max-w-full truncate text-xs font-semibold text-fg-strong sm:text-sm">
          {name}
        </span>
      </span>
      {token > 0 ? (
        <Amount
          kind="victory"
          value={`+${token}`}
          className="h-7 w-7 shrink-0"
          textClass="text-5xs"
        />
      ) : token < 0 ? (
        <Amount kind="defeat" value="−1" className="h-7 w-7 shrink-0" textClass="text-5xs" />
      ) : (
        <span className="shrink-0 text-2xs text-fg-muted">tie</span>
      )}
    </span>
  );
}
