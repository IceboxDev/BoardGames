import type { ReactNode } from "react";
import type { GameOverAction } from "../game-over/GameOverLayout";
import { Button } from "../ui/Button";
import { Drawer } from "../ui/Drawer";
import { MicroLabel } from "../ui/Label";

// ── The ☰ menu ───────────────────────────────────────────────────────────
//
// Everything a game can do that is not a move or a step through moves: the
// phone bar's first slot opens it as a bottom sheet. Items come in four
// groups, always in this order, so a player finds "Resign" or "Play again"
// in the same place in every game:
//
//   end     — the game-over buttons (Play again, Rematch, Back to menu, …),
//             only once the game is over. Filled in by the shell.
//   game    — resign, draw offers, takebacks, claims, hints, eval…
//   view    — flip, sound, replay speed, how to play.
//   export  — PGN / SGF, practise mistakes, play from here.
//
// An item that needs a confirmation opens the game's own confirm dialog from
// `onSelect`; the sheet closes first.

export type GameMenuGroup = "end" | "game" | "view" | "export";

export interface GameMenuItem {
  readonly id: string;
  readonly label: string;
  readonly group: GameMenuGroup;
  readonly onSelect: () => void;
  readonly icon?: ReactNode;
  /** `danger` (resign), `primary` (the main game-over action). */
  readonly tone?: "danger" | "primary";
  readonly disabled?: boolean;
  /** One line under the label (why it's disabled, what it does). */
  readonly hint?: string;
  /** A toggle's state (sound on, eval shown): drawn as a pressed row. */
  readonly pressed?: boolean;
  /** Play again / rematch: after a game, the review bar's middle button too. */
  readonly again?: boolean;
}

const GROUP_ORDER: readonly GameMenuGroup[] = ["end", "game", "view", "export"];
const GROUP_LABEL: Record<GameMenuGroup, string> = {
  end: "Game over",
  game: "Game",
  view: "View",
  export: "Study & share",
};

/** `useSessionFlow`'s game-over buttons as the menu's `end` group. */
export function endActionItems(actions: readonly GameOverAction[]): GameMenuItem[] {
  return actions.map((a, i) => ({
    id: `end-${a.kind ?? i}-${a.label}`,
    label: a.label,
    group: "end",
    onSelect: a.onClick,
    tone: a.variant === "primary" ? "primary" : undefined,
    again: a.kind === "play-again" || a.kind === "rematch",
  }));
}

export function GameMenu({
  items,
  onClose,
}: {
  items: readonly GameMenuItem[];
  onClose: () => void;
}) {
  const groups = GROUP_ORDER.map((g) => ({
    group: g,
    items: items.filter((i) => i.group === g),
  })).filter((g) => g.items.length > 0);

  return (
    <Drawer side="bottom" title="Menu" onClose={onClose}>
      <div data-testid="game-menu" className="flex flex-col gap-4">
        {groups.length === 0 && <p className="text-sm text-fg-muted">Nothing to do here yet.</p>}
        {groups.map(({ group, items: rows }) => (
          <section key={group} className="flex flex-col gap-1.5">
            <MicroLabel>{GROUP_LABEL[group]}</MicroLabel>
            {rows.map((item) => (
              <Button
                key={item.id}
                block
                size="lg"
                align="start"
                variant={
                  item.tone === "primary"
                    ? "primary"
                    : item.tone === "danger"
                      ? "danger"
                      : "secondary"
                }
                disabled={item.disabled}
                aria-pressed={item.pressed}
                data-menu-item={item.id}
                className="min-h-12"
                onClick={() => {
                  onClose();
                  item.onSelect();
                }}
              >
                {item.icon && <span className="flex w-5 shrink-0 justify-center">{item.icon}</span>}
                <span className="flex min-w-0 flex-1 flex-col items-start text-left">
                  <span className="truncate">{item.label}</span>
                  {item.hint && (
                    <span className="truncate text-xs font-normal opacity-70">{item.hint}</span>
                  )}
                </span>
                {item.pressed !== undefined && (
                  <span className="text-xs font-normal opacity-70">
                    {item.pressed ? "On" : "Off"}
                  </span>
                )}
              </Button>
            ))}
          </section>
        ))}
      </div>
    </Drawer>
  );
}
