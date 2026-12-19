import type { ReactNode } from "react";
import { useGameShell } from "../../hooks/useGameShell";
import { SetupBriefing } from "../setup";

/**
 * A Board Game Arena screen before its table is live — play BGA from here,
 * or mirror a BGA tab — laid out as the Briefing every screen off the game's
 * Multiplayer card is: the game's art and title as the hero, "Multiplayer ·
 * Board Game Arena · …" over it, then the screen's sections.
 */
export function BgaBriefing({
  eyebrow,
  blurb,
  footer,
  children,
}: {
  /** Which BGA screen this is ("play", "mirror a table"), after the BGA prefix. */
  eyebrow: string;
  /** One line under the title. */
  blurb: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { def } = useGameShell();
  return (
    <SetupBriefing
      title={def.title}
      eyebrow={`Multiplayer · Board Game Arena · ${eyebrow}`}
      blurb={blurb}
      footer={footer}
    >
      {children}
    </SetupBriefing>
  );
}
