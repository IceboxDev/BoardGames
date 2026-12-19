import { AnimatePresence, motion } from "framer-motion";
import { cn } from "../../../../lib/cn";
import { artBg, artUrl } from "../../art";
import { CARD_ART, type Moment } from "../../logic/moments";

// The card laid over the middle of the table when something happens: a vote
// counted, a mission's cards turned over one by one, the last team. It covers
// the mission board and nothing else, goes by itself, and a tap sends it away.

/** A mission's cards, face down, then turned over left to right. */
function MissionReveal({ moment }: { moment: Moment }) {
  const back = artUrl("card-back");
  return (
    <div className="flex justify-center gap-1.5">
      {moment.cards?.map((card, i) => {
        const face = artUrl(CARD_ART[card]);
        const bad = card === "fail" || card === "chief-fail";
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: the revealed cards are positional
            key={i}
            className="relative aspect-card w-[clamp(2rem,4.5vw,3.5rem)]"
            style={{ perspective: 600 }}
          >
            <motion.div
              className="absolute inset-0"
              style={{ transformStyle: "preserve-3d" }}
              initial={{ rotateY: 180 }}
              animate={{ rotateY: 0 }}
              transition={{ delay: 0.5 + i * 0.45, duration: 0.4 }}
            >
              <div
                className={cn(
                  "absolute inset-0 flex items-center justify-center rounded-ui-md text-sm font-bold text-white",
                  !face && (bad ? "bg-rose-700" : "bg-sky-700"),
                )}
                style={{
                  backfaceVisibility: "hidden",
                  backgroundImage: artBg(CARD_ART[card]),
                  backgroundSize: "100% 100%",
                }}
              >
                {!face && (bad ? "✗" : "✓")}
              </div>
              <div
                className={cn("absolute inset-0 rounded-ui-md", !back && "bg-surface-700")}
                style={{
                  backfaceVisibility: "hidden",
                  transform: "rotateY(180deg)",
                  backgroundImage: artBg("card-back"),
                  backgroundSize: "100% 100%",
                }}
              />
            </motion.div>
          </div>
        );
      })}
    </div>
  );
}

export function Announcement({
  moment,
  onDismiss,
}: {
  moment: Moment | null;
  onDismiss: () => void;
}) {
  const frame = artUrl("frame-panel");
  const reveal = (moment?.cards?.length ?? 0) * 0.45 + 0.5;
  return (
    <AnimatePresence mode="wait">
      {moment && (
        <motion.div
          key={moment.key}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-none absolute inset-0 z-raised-3 flex items-center justify-center"
        >
          {/* biome-ignore lint/correctness/noRestrictedElements: the whole painted card is the dismiss target */}
          <button
            type="button"
            onClick={onDismiss}
            aria-label={`${moment.title}. ${moment.text} Dismiss.`}
            className="pointer-events-auto relative flex min-h-36 w-[min(94%,38rem)] items-center justify-center bg-surface-950 bg-cover bg-center px-6 py-5 sm:min-h-48"
            style={{ backgroundImage: artBg(moment.scene) }}
          >
            {frame && (
              <img
                src={frame}
                alt=""
                className="pointer-events-none absolute -inset-1 size-[calc(100%+0.5rem)] max-w-none"
                draggable={false}
              />
            )}
            <span className="relative flex flex-col items-center gap-2 text-center">
              {moment.cards ? (
                <MissionReveal moment={moment} />
              ) : (
                artUrl(moment.card ?? moment.medallion) && (
                  <img
                    src={artUrl(moment.card ?? moment.medallion)}
                    alt=""
                    className={moment.card ? "h-20" : "size-14"}
                    draggable={false}
                  />
                )
              )}
              {/* A mission's verdict waits for its last card. */}
              <motion.span
                className="flex flex-col items-center gap-0.5 rounded-card-md bg-surface-950/70 px-3 py-1"
                initial={{ opacity: moment.cards ? 0 : 1 }}
                animate={{ opacity: 1 }}
                transition={{ delay: moment.cards ? reveal : 0, duration: 0.25 }}
              >
                <span
                  className={cn(
                    "font-display text-xl leading-tight",
                    moment.tone === "good"
                      ? "text-teal-200"
                      : moment.tone === "bad"
                        ? "text-rose-200"
                        : "text-amber-100",
                  )}
                >
                  {moment.title}
                </span>
                <span className="text-sm text-fg-primary">{moment.text}</span>
              </motion.span>
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
