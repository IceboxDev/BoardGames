// Every personal card a member's Wrapped could tell, kept and cut, grouped by
// chapter: tick a card to put it in the story, untick to take it out, play
// any card on its own to see it. The automatic cut is the starting point; a
// hand edit is marked "added" or "removed" so it reads as a decision.

import type { WrappedAdminCard, WrappedChapter, WrappedSlide } from "@boardgames/core/protocol";
import { PlayIcon } from "../icons";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CheckRow } from "../ui/CheckRow";
import { Eyebrow } from "../ui/Label";

const CHAPTER_NAMES: Partial<Record<WrappedChapter, string>> = {
  intro: "Intro",
  nights: "Game nights",
  availability: "Calendar",
  votes: "Votes",
  played: "What you played",
  performance: "Wins and rivals",
  online: "Online and trainers",
  site: "On the site",
  shelf: "Shelf",
};

export type WrappedCardsEditorProps = {
  cards: readonly WrappedAdminCard[];
  /** False once the edition is published. */
  editable: boolean;
  /** The card whose change is being saved. */
  busyId?: string | null;
  onToggle: (id: string, on: boolean) => void;
  onPlay: (slide: WrappedSlide) => void;
};

export function WrappedCardsEditor({
  cards,
  editable,
  busyId,
  onToggle,
  onPlay,
}: WrappedCardsEditorProps) {
  const chapters = [...new Set(cards.map((c) => c.slide.chapter))];
  return (
    <div className="flex flex-col gap-5">
      {chapters.map((chapter) => {
        const list = cards.filter((c) => c.slide.chapter === chapter);
        const inStory = list.filter((c) => c.included).length;
        return (
          <section key={chapter} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <Eyebrow>{CHAPTER_NAMES[chapter] ?? chapter}</Eyebrow>
              <span className="text-2xs text-fg-muted">
                {inStory} of {list.length} in the story
              </span>
            </div>
            <ul className="flex flex-col gap-1.5">
              {list.map((card) => {
                const { slide } = card;
                const edited = card.included !== card.automatic;
                return (
                  <li key={slide.id} className="flex items-center gap-2">
                    <CheckRow
                      className="min-w-0 flex-1"
                      padding="sm"
                      checked={card.included}
                      disabled={!editable || busyId === slide.id}
                      onChange={() => onToggle(slide.id, !card.included)}
                      title={
                        <span className="flex min-w-0 flex-col">
                          <span className="text-3xs font-semibold uppercase tracking-label text-fg-muted">
                            {slide.eyebrow}
                          </span>
                          <span className="text-sm font-semibold text-fg-strong">
                            {slide.headline}
                          </span>
                        </span>
                      }
                      description={"body" in slide ? slide.body : undefined}
                      trailing={
                        edited ? (
                          <Badge tone={card.included ? "emerald" : "rose"} size="xs" shape="pill">
                            {card.included ? "added" : "removed"}
                          </Badge>
                        ) : undefined
                      }
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      shape="pill"
                      aria-label={`Play “${slide.eyebrow}”`}
                      onClick={() => onPlay(slide)}
                    >
                      <PlayIcon className="h-4 w-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
