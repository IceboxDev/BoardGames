import type { ReactNode } from "react";
import type { ExtraMode, SoloMode } from "../../games/types";
import {
  ArrowRightIcon,
  CampaignIcon,
  ClockIcon,
  CoachIcon,
  CompanionIcon,
  ScoreSheetIcon,
  SolverIcon,
  TrainerIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
} from "../icons";
import { BriefingCard, HowToPlayButton, SetupBriefing, SetupSection } from "../setup";
import { type CoreTone, SelectableCard, TONE_COLOR, TONE_TEXT } from "../ui";

// ── The game's main screen ──────────────────────────────────────────────
//
// The cover of the solo Briefing: the same hero (art, title, the game's line,
// How to Play in the corner), then the three ways to play as the Briefing's
// own cards (`BriefingCard`: "Mode 01…" beside its "Level 01…" AI cards) and the
// records as rows. Opening Singleplayer keeps the hero where it is.

// A mode card's whole identity, per kind. The solo card is the game's solo
// group (`SoloMode`), the other its `ExtraMode`; nothing about either
// is per game, so every game showing a kind shows the identical card.
const MODE_CARDS: Record<
  ExtraMode,
  { label: string; icon: ReactNode; tone: CoreTone; description: string; line: string }
> = {
  singleplayer: {
    label: "Singleplayer",
    icon: <UserIcon className="h-3.5 w-3.5" />,
    tone: "sky",
    description: "Play a game on your own",
    line: "On your own",
  },
  trainer: {
    label: "Trainer",
    icon: <TrainerIcon className="h-3.5 w-3.5" />,
    tone: "amber",
    description: "Practice on your own and sharpen your skills",
    line: "Practice",
  },
  companion: {
    label: "Companion",
    icon: <CompanionIcon className="h-3.5 w-3.5" />,
    tone: "rose",
    description: "Help with a game played at a table",
    line: "At the table",
  },
  solver: {
    label: "Solver",
    icon: <SolverIcon className="h-3.5 w-3.5" />,
    tone: "accent",
    description: "Analyse a game: odds, proofs and misplays",
    line: "Analysis",
  },
  coach: {
    label: "Coach",
    icon: <CoachIcon className="h-3.5 w-3.5" />,
    tone: "amber",
    description: "Play the AI with hints and graded moves",
    line: "Hints · grades",
  },
  "score-sheet": {
    label: "Score Sheet",
    icon: <ScoreSheetIcon className="h-3.5 w-3.5" />,
    tone: "rose",
    description: "Score a game played at your table",
    line: "At the table",
  },
  campaign: {
    label: "Campaign",
    icon: <CampaignIcon className="h-3.5 w-3.5" />,
    tone: "accent",
    description: "Work through scenarios that unlock as you win",
    line: "Scenarios",
  },
};

const MULTIPLAYER = {
  label: "Multiplayer",
  icon: <UsersIcon className="h-4 w-4" />,
  tone: "emerald" as CoreTone,
  description: "Create a room and play online with friends",
  line: "Online room",
};

type ModeCard = (typeof MODE_CARDS)[ExtraMode];

// The first card of a game with nothing built there yet: a placeholder that
// says something is on the way without promising what (2026-12-16: the BGA
// "Companion" it used to name moved into Multiplayer).
const COMING_SOON: ModeCard = {
  label: "Coming soon",
  icon: null,
  tone: "accent",
  description: "Another way to play this game is on its way",
  line: "",
};

/** A record row's second line, which a phone leaves out so the screen fits without scrolling. */
const PHONE_HIDDEN = (text: string) => <span className="max-sm:hidden">{text}</span>;

/** One way to play, as a briefing card. Without `onClick` it isn't built yet: a real `<button disabled>` stamped "Coming soon". */
function ModeButton({
  card,
  index,
  onClick,
  stamp,
}: {
  card: ModeCard;
  index: number;
  onClick?: () => void;
  stamp?: string | false;
}) {
  return (
    <BriefingCard
      kind="mode"
      index={index}
      name={card.label}
      description={card.description}
      meta={
        <span className={`flex items-center gap-1.5 ${TONE_TEXT[card.tone]}`}>
          {card.icon}
          {card.line}
        </span>
      }
      accentColor={card === COMING_SOON ? undefined : TONE_COLOR[card.tone]}
      onClick={onClick}
      unavailable={!onClick}
      stamp={stamp}
    />
  );
}

interface ModeSelectProps {
  title: string;
  /** Small caps line over the title ("2–8 players · 15 min"). */
  eyebrow?: ReactNode;
  /** The game's one-line description; `null` for none. */
  blurb?: ReactNode;
  /** Hero art; `null` for none. */
  art?: string | null;
  soloMode: SoloMode;
  /** The mode beside `soloMode`; absent = nothing planned to name. */
  extraMode?: ExtraMode;
  /**
   * Opens the extra mode. Absent = not built: in the first slot (a
   * Singleplayer game's) a nameless "Coming soon" card; in the middle (a
   * Trainer / Solver game's Singleplayer) its own card stamped "Coming soon".
   */
  onExtra?: () => void;
  onSolo: () => void;
  /** A solo game left for the menu is still on: Singleplayer continues it. */
  soloInProgress?: boolean;
  onMultiplayer: () => void;
  /** No online rooms yet: the same Multiplayer card, inert, stamped "Coming soon". */
  multiplayerComingSoon?: boolean;
  onRules?: () => void;
  onMatchHistory: () => void;
  onTournament?: () => void;
}

export function ModeSelect({
  title,
  eyebrow,
  blurb,
  art,
  soloMode,
  extraMode,
  onExtra,
  onSolo,
  soloInProgress = false,
  onMultiplayer,
  multiplayerComingSoon = false,
  onRules,
  onMatchHistory,
  onTournament,
}: ModeSelectProps) {
  // Always [other mode, Singleplayer, Multiplayer]: a game whose solo group
  // is Trainer / Companion / Solver shows that first and Singleplayer (its
  // extra mode) in the middle.
  const soloCard = MODE_CARDS[soloMode];
  const solo = {
    card: soloInProgress ? { ...soloCard, description: "Continue your game" } : soloCard,
    onClick: onSolo,
    stamp: soloInProgress ? "In progress" : undefined,
  };
  const first = soloMode === "singleplayer";
  const extra =
    first && (!onExtra || !extraMode)
      ? { card: COMING_SOON, onClick: undefined, stamp: false as const }
      : { card: MODE_CARDS[extraMode ?? "singleplayer"], onClick: onExtra, stamp: undefined };
  const modes = [
    ...(first ? [extra, solo] : [solo, extra]),
    {
      card: MULTIPLAYER,
      onClick: multiplayerComingSoon ? undefined : onMultiplayer,
      stamp: undefined,
    },
  ];

  return (
    <SetupBriefing
      title={title}
      eyebrow={eyebrow}
      blurb={blurb}
      art={art}
      actions={onRules ? <HowToPlayButton onClick={onRules} /> : null}
    >
      <SetupSection label="How do you want to play">
        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
          {modes.map((m, i) => (
            <ModeButton
              key={m.card.label}
              card={m.card}
              index={i}
              onClick={m.onClick}
              stamp={m.stamp}
            />
          ))}
        </div>
      </SetupSection>

      <SetupSection label="Your records">
        <div
          className={`grid w-full gap-2 sm:gap-3 ${onTournament ? "grid-cols-2" : "grid-cols-1"}`}
        >
          <SelectableCard
            orientation="horizontal"
            tone="emerald"
            icon={<ClockIcon className="h-4 w-4" />}
            title="Match History"
            description={PHONE_HIDDEN("Review your past games")}
            trailing={<ArrowRightIcon className="h-4 w-4 max-sm:hidden" />}
            onClick={onMatchHistory}
          />
          {onTournament && (
            <SelectableCard
              orientation="horizontal"
              tone="accent"
              icon={<TrophyIcon className="h-4 w-4" />}
              title="AI Tournament"
              description={PHONE_HIDDEN("Watch AI strategies battle each other")}
              trailing={<ArrowRightIcon className="h-4 w-4 max-sm:hidden" />}
              onClick={onTournament}
            />
          )}
        </div>
      </SetupSection>
    </SetupBriefing>
  );
}
