import { CHARACTERS, type CharacterId } from "@boardgames/core/games/the-resistance/characters";
import type {
  MissionCard,
  ResistanceRecord,
  Role,
  WinReason,
} from "@boardgames/core/games/the-resistance/record";
import { finalSuccess } from "@boardgames/core/games/the-resistance/rules";
import type { ResistanceResult } from "@boardgames/core/games/the-resistance/types";
import { type CSSProperties, useMemo, useState } from "react";
import { endActionItems } from "../../../components/game-layout";
import { type GameOverAction, GameOverLayout } from "../../../components/game-over";
import { Button, Eyebrow, PageMain } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import { artBg, artUrl, characterArt } from "../art";
import { buildFeed } from "../logic/feed";
import { CARD_ART, revealedCards } from "../logic/moments";
import { finishedPerspectives, seatNamer } from "../logic/solver";
import { SolverDashboard } from "./solver/SolverDashboard";
import { Line } from "./table/Feed";

const REASON: Record<WinReason, string> = {
  "three-successes": "Three missions succeeded.",
  "three-fails": "Three missions were sabotaged.",
  "five-rejections": "Five teams in a row were voted down.",
  "commander-assassinated": "The Assassin found the Commander.",
  "commander-survived": "The Commander stayed hidden.",
  "chief-accused": "A Hunter named the right Chief.",
  rogue: "A Rogue Agent took the game.",
};

const CARD_MARK: Record<MissionCard, { glyph: string; tone: string; label: string }> = {
  success: { glyph: "✓", tone: "bg-sky-700 text-white", label: "Success" },
  fail: { glyph: "✗", tone: "bg-rose-700 text-white", label: "Fail" },
  "rogue-success": { glyph: "R", tone: "bg-amber-600 text-white", label: "Rogue Success" },
  reverse: { glyph: "⇄", tone: "bg-violet-700 text-white", label: "Reverse" },
  "chief-fail": { glyph: "✗", tone: "bg-rose-950 text-rose-100", label: "Chief Fail" },
};

/** Dark ink for type set on the dossier's paper. */
const INK = {
  "--color-fg-strong": "#1d1a17",
  "--color-fg-primary": "#2a2219",
  "--color-fg-secondary": "#4d3d29",
  "--color-fg-muted": "#63503a",
} as CSSProperties;

/** One operative in the case file: a clipped photo and the stamp of their side. */
function Photo({
  name,
  picture,
  character,
  side,
  note,
  me,
}: {
  name: string;
  picture: string | undefined;
  character: CharacterId | undefined;
  side: Role;
  note: string | null;
  me: boolean;
}) {
  const spy = side === "spy";
  const frame = artUrl("frame-evidence");
  const stamp = artUrl(spy ? "stamp-burned" : "stamp-classified");
  const special = character && character !== "resistance" && character !== "spy";
  const photo = picture ?? (character ? artUrl(characterArt(character)) : undefined);
  return (
    <li className="flex min-w-0 flex-col items-center gap-1 text-center">
      <div
        className="relative w-full max-w-28"
        style={{ aspectRatio: "1008 / 1371" }}
        title={special ? CHARACTERS[character].power : undefined}
      >
        {/* The frame's opening, measured on the painting. */}
        <div className="absolute inset-x-[4%] top-[6.5%] bottom-[12.5%] flex items-center justify-center overflow-hidden bg-surface-800">
          {photo ? (
            <img src={photo} alt="" className="size-full object-cover object-top" />
          ) : (
            <span className="font-display text-2xl text-white">{name.slice(0, 1)}</span>
          )}
        </div>
        {frame && <img src={frame} alt="" className="absolute inset-0 size-full" />}
        <span className="absolute inset-x-[6%] bottom-0 flex h-[13%] items-center justify-center">
          <span
            className={cn(
              "truncate text-xs font-semibold",
              frame ? "text-surface-950" : "text-fg-primary",
              me && "underline decoration-2",
            )}
          >
            {name}
          </span>
        </span>
      </div>
      <span
        className={cn(
          "flex min-h-9 w-full max-w-32 flex-col items-center justify-center text-2xs leading-tight font-bold",
          stamp ? "bg-center bg-no-repeat" : spy ? "bg-rose-800" : "bg-sky-800",
        )}
        style={stamp ? { backgroundImage: `url("${stamp}")`, backgroundSize: "100% 100%" } : {}}
      >
        <span className={cn(!stamp ? "text-white" : spy ? "text-[#8a1512]" : "text-[#155e5a]")}>
          {spy ? "SPY" : "RESISTANCE"}
        </span>
      </span>
      {special && (
        <span className="text-2xs font-semibold text-fg-primary">
          {CHARACTERS[character].label}
        </span>
      )}
      {note && <span className="text-2xs text-fg-secondary">{note}</span>}
    </li>
  );
}

/** A mission card with who played it under it (or what it is, when nobody knows who). */
function PlayedCard({ card, label }: { card: MissionCard | null; label: string }) {
  const art = card ? artUrl(CARD_ART[card]) : artUrl("card-back");
  const mark = card ? CARD_MARK[card] : null;
  return (
    <li className="flex w-14 flex-col items-center gap-0.5" title={mark?.label ?? "Unknown card"}>
      {art ? (
        <img src={art} alt={mark?.label ?? "Unknown card"} className="aspect-card w-9" />
      ) : (
        <span
          className={cn(
            "flex aspect-card w-9 items-center justify-center rounded-ui-md text-sm font-bold",
            mark?.tone ?? "bg-surface-700",
          )}
        >
          {mark?.glyph ?? "?"}
        </span>
      )}
      <span className="max-w-full truncate text-2xs text-fg-secondary">{label}</span>
    </li>
  );
}

/**
 * The debrief, a dossier: the verdict, every operative's character (and
 * where a Defector ended up), who played what on each mission, and each AI
 * operative's notebook. The Solver's graded analysis opens from it.
 */
export function GameOver({
  record: finished,
  seat: mySeat,
  role: myRole,
  notebooks = {},
  result = null,
  names,
  actions,
  pictures = [],
}: {
  record: ResistanceRecord;
  /** The viewer's seat (-1 for someone who wasn't at the table) and final side. */
  seat: number;
  role: Role | null;
  /** Each AI operative's notebook (seat → notes). */
  notebooks?: Readonly<Record<string, string>>;
  result?: ResistanceResult | null;
  names: readonly string[];
  actions: readonly GameOverAction[];
  pictures?: readonly (string | undefined)[];
}) {
  const [analysing, setAnalysing] = useState(false);
  const record = useMemo(
    () => ({ ...finished, names: [...names], roles: result?.roles ?? finished.roles }),
    [finished, names, result],
  );
  const name = useMemo(() => seatNamer(names), [names]);
  const winner = result?.winner ?? finished.winner;
  const won = winner !== null && winner !== undefined && myRole === winner;
  const characters = result?.characters ?? finished.characters ?? [];
  const finalRoles = result?.finalRoles ?? finished.finalRoles ?? record.roles ?? [];
  const rogue = result?.rogueWinner ?? finished.rogueWinner ?? null;
  const feed = useMemo(() => buildFeed({ record, seat: mySeat }), [record, mySeat]);

  if (analysing) {
    return (
      <PageMain width="full" padding="tight" className="overflow-y-auto">
        <SolverDashboard
          record={record}
          perspectives={finishedPerspectives(record, name)}
          phoneMenu={[
            {
              id: "back-to-result",
              label: "Back to the debrief",
              group: "end",
              onSelect: () => setAnalysing(false),
            },
            ...endActionItems(actions),
          ]}
          header={
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-lg font-semibold text-fg-strong">Game analysis</h1>
              <Button
                size="sm"
                variant="secondary"
                className="max-lg:hidden"
                onClick={() => setAnalysing(false)}
              >
                Back
              </Button>
            </div>
          }
        />
      </PageMain>
    );
  }

  const folder = artUrl("folder-dossier");
  const scene = artBg(winner === "spy" ? "end-spies" : "end-resistance");
  return (
    <GameOverLayout
      headline={
        rogue !== null
          ? `${name(rogue)} wins alone`
          : winner === "resistance"
            ? "The Resistance wins"
            : "The Spies win"
      }
      headlineColor={myRole === null ? "neutral" : won ? "win" : "lose"}
      subtitle={REASON[result?.winReason ?? finished.winReason ?? "three-fails"]}
      actions={[
        { label: "Analysis", variant: "secondary", onClick: () => setAnalysing(true) },
        ...actions,
      ]}
    >
      <div className="flex flex-col gap-5">
        {scene !== "none" && (
          <div
            className="relative aspect-[3/1] w-full rounded-card-lg bg-cover bg-center"
            style={{ backgroundImage: scene }}
          >
            {artUrl(winner === "spy" ? "seal-spy" : "seal-resistance") && (
              <img
                src={artUrl(winner === "spy" ? "seal-spy" : "seal-resistance")}
                alt=""
                className="absolute top-1/2 left-1/2 h-3/5 -translate-x-1/2 -translate-y-1/2"
                draggable={false}
              />
            )}
          </div>
        )}

        {/* The case file: everyone's photo, stamped with the side they ended on. */}
        <section
          className={cn("flex flex-col gap-3 rounded-card-md p-5 sm:p-8", !folder && "bg-fill")}
          style={
            folder
              ? { ...INK, backgroundImage: `url("${folder}")`, backgroundSize: "100% 100%" }
              : undefined
          }
        >
          <Eyebrow className="text-fg-secondary">The operatives</Eyebrow>
          <ul className="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-5">
            {(record.roles ?? []).map((role, seat) => (
              <Photo
                // biome-ignore lint/suspicious/noArrayIndexKey: seats are positional
                key={seat}
                name={name(seat)}
                picture={pictures[seat]}
                character={characters[seat]}
                side={finalRoles[seat] ?? role}
                note={
                  rogue === seat
                    ? "won alone"
                    : (finalRoles[seat] ?? role) !== role
                      ? `switched to ${finalRoles[seat] === "spy" ? "the spies" : "the Resistance"}`
                      : null
                }
                me={seat === mySeat}
              />
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-2">
          <Eyebrow>The missions</Eyebrow>
          <ol className="flex flex-col gap-2">
            {record.rounds.flatMap((round, r) => {
              const res = round.result;
              if (!res) return [];
              const ok = finalSuccess(res);
              const marker = artUrl(ok ? "result-success" : "result-fail");
              return [
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: rounds are positional
                  key={r}
                  className="flex items-center gap-3 rounded-card-md bg-fill-soft p-2"
                >
                  <span className="flex w-20 shrink-0 flex-col items-center gap-0.5 text-center">
                    {marker && <img src={marker} alt="" className="size-10" />}
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        ok ? "text-teal-200" : "text-rose-200",
                      )}
                    >
                      Mission {res.mission + 1} {!marker && (ok ? "✓" : "✗")}
                    </span>
                  </span>
                  <ul className="flex flex-wrap gap-2">
                    {res.cards
                      ? res.team.map((seat) => (
                          <PlayedCard
                            key={seat}
                            card={res.cards?.[seat] ?? null}
                            label={name(seat)}
                          />
                        ))
                      : revealedCards(res).map((card, i) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: nobody wrote down who played what
                          <PlayedCard key={i} card={card} label={CARD_MARK[card].label} />
                        ))}
                  </ul>
                </li>,
              ];
            })}
          </ol>
        </section>

        {feed.length > 0 && (
          <details className="rounded-card-md bg-fill-soft p-3">
            <summary className="cursor-pointer text-sm font-semibold text-fg-primary">
              Everything said and done
            </summary>
            <ul className="mt-2 flex flex-col gap-1.5">
              {feed.map((item) => (
                <Line key={item.key} item={item} names={names} pictures={pictures} me={mySeat} />
              ))}
            </ul>
          </details>
        )}

        {Object.keys(notebooks).length > 0 && (
          <section className="flex flex-col gap-2">
            <Eyebrow>Their notebooks</Eyebrow>
            <div className="grid gap-2 md:grid-cols-2">
              {Object.entries(notebooks).map(([seat, notes]) => (
                <details key={seat} className="rounded-card-md border border-line bg-fill-soft p-2">
                  <summary className="cursor-pointer text-sm font-semibold text-fg-primary">
                    {name(Number(seat))}
                  </summary>
                  <p className="mt-1 text-xs whitespace-pre-wrap text-fg-secondary">
                    {notes || "—"}
                  </p>
                </details>
              ))}
            </div>
          </section>
        )}
      </div>
    </GameOverLayout>
  );
}
