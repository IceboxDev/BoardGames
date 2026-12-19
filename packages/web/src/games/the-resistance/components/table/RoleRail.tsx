import { knownAbout } from "@boardgames/core/games/the-resistance/ai/brief";
import { CHARACTERS } from "@boardgames/core/games/the-resistance/characters";
import { PLOT_CARDS } from "@boardgames/core/games/the-resistance/plot-cards";
import type {
  ResistanceAction,
  ResistancePlayerView,
} from "@boardgames/core/games/the-resistance/types";
import { Eyebrow } from "../../../../components/ui";
import { cn } from "../../../../lib/cn";
import { artBg, artUrl, characterArt, plotArt } from "../../art";
import { youLine } from "../../logic/board";
import { SolverPanel } from "../solver/SolverPanel";

// The left rail, a dossier: your character card and what it may do, what you
// KNOW about the others (your reveal, your looks, public reveals), your plot
// cards, and the Coach (the Solver from your seat) when the table has it on.

export function RoleRail({
  view,
  names,
  legal,
}: {
  view: ResistancePlayerView;
  names: readonly string[];
  legal: readonly ResistanceAction[];
}) {
  const c = view.character;
  const info = c ? CHARACTERS[c] : null;
  const card = c ? artUrl(characterArt(c)) : undefined;
  const spy = view.role === "spy";
  const known = Array.from({ length: view.playerCount }, (_, s) => s)
    .filter((s) => s !== view.seat)
    .map((s) => ({ s, lines: knownAbout(view, s) }))
    .filter((k) => k.lines.length > 0);
  const mine = view.seats[view.seat]?.plotCards ?? [];
  return (
    <div className="flex flex-col gap-4">
      <div
        className="relative flex gap-3 rounded-card-lg border border-line p-3"
        style={{
          // The dossier's paper, dimmed enough for light type.
          backgroundImage: `linear-gradient(rgba(22,17,11,0.74), rgba(22,17,11,0.74)), ${artBg("tex-dossier")}`,
          backgroundSize: "cover",
        }}
      >
        <div
          className={cn(
            "flex aspect-card w-20 shrink-0 items-end justify-center self-start overflow-hidden rounded-card-md p-1 text-center text-2xs font-semibold text-white",
            !card && (spy ? "bg-rose-800" : "bg-sky-800"),
          )}
          style={
            card ? { backgroundImage: `url("${card}")`, backgroundSize: "100% 100%" } : undefined
          }
        >
          {!card && (info?.label ?? (spy ? "Spy" : "Resistance"))}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Eyebrow>You are</Eyebrow>
          <p
            className={cn(
              "font-display text-lg leading-tight",
              spy ? "text-rose-200" : "text-sky-200",
            )}
          >
            {c && info ? info.label : youLine(view)}
          </p>
          {c && c !== "resistance" && c !== "spy" && (
            <p className="text-xs font-semibold text-fg-primary">{spy ? "Spy" : "Resistance"}</p>
          )}
          {info && <p className="text-xs text-fg-secondary">{info.power}</p>}
        </div>
        {view.role && artUrl(spy ? "seal-spy" : "seal-resistance") && (
          <img
            src={artUrl(spy ? "seal-spy" : "seal-resistance")}
            alt=""
            className="absolute bottom-1.5 left-16 size-9"
            draggable={false}
          />
        )}
      </div>

      <section className="flex flex-col gap-1.5">
        <Eyebrow>What you know</Eyebrow>
        {known.length === 0 ? (
          <p className="text-xs text-fg-muted">Nothing for sure — only what the table shows.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {known.map(({ s, lines }) => (
              <li key={s} className="text-xs text-fg-secondary">
                <span className="font-semibold text-fg-primary">{names[s]}</span>:{" "}
                {lines.join("; ")}
              </li>
            ))}
          </ul>
        )}
      </section>

      {mine.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <Eyebrow>Your plot cards</Eyebrow>
          <div className="flex flex-wrap gap-2">
            {mine.map((p) => (
              <div
                key={p}
                className="flex w-20 flex-col items-center gap-1"
                title={PLOT_CARDS[p].effect}
              >
                {artUrl(plotArt(p)) ? (
                  <img
                    src={artUrl(plotArt(p))}
                    alt=""
                    className="aspect-card w-full rounded-card-md"
                  />
                ) : (
                  <div className="flex aspect-card w-full items-center justify-center rounded-card-md border border-amber-500/60 bg-amber-900/60 p-1 text-center text-2xs text-amber-100">
                    {PLOT_CARDS[p].label}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {view.liveSolver && (
        <section className="flex flex-col gap-1.5">
          <Eyebrow>Coach</Eyebrow>
          <SolverPanel view={view} names={names} legal={legal} />
        </section>
      )}
    </div>
  );
}
