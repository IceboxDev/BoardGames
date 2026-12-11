// The saved image's layout: the closing card on the lamplit felt, with the
// wordmark under it, laid out at a phone's width (see share-card.tsx): a thin
// margin of felt round the card, so the image is the card.

import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { BoxCoverCard } from "./scenes/bookends.tsx";
import { chapterVars } from "./wrapped-theme.ts";

/** The frame's width in px; the image scales it up to 1080. */
const SHARE_FRAME_W = 412;

export function ShareFrame({
  story,
  slide,
}: {
  story: WrappedStory;
  slide: Extract<WrappedSlide, { kind: "summary" }>;
}) {
  return (
    <div
      className="wr-root wr-share-frame flex flex-col items-center gap-3 px-3 pb-4 pt-3 text-fg-primary"
      style={{ ...chapterVars(slide.chapter), width: SHARE_FRAME_W }}
    >
      <div className="w-full">
        <BoxCoverCard slide={slide} story={story} />
      </div>
      {/* One line always: a phone's capture can measure text a hair wider than the screen did. */}
      <div className="whitespace-nowrap text-3xs font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold)]">
        Board Games Wrapped · {story.year}
      </div>
    </div>
  );
}
