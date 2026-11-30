import type { GoAction, GoPlayerView } from "@boardgames/core/games/go/view";
import type { ReactNode } from "react";
import type { GameMenuItem } from "../../../components/game-layout";
import { useConfirm } from "../../../components/ui";
import { findAction } from "./actions";

export interface GoControls {
  readonly view: GoPlayerView;
  readonly vsAi: boolean;
  readonly send: (action: GoAction) => void;
  readonly pass: GoAction | undefined;
  readonly undo: GoAction | undefined;
  readonly allow: GoAction | undefined;
  readonly refuse: GoAction | undefined;
  readonly accept: GoAction | undefined;
  readonly resume: GoAction | undefined;
  readonly resign: GoAction | undefined;
  /** The opponent just passed: passing too ends the game. */
  readonly passEnds: boolean;
  /** Asks first, then resigns. */
  readonly onResign: () => void;
  /** Phones: what isn't pressed right now (undo, resume, resign) as ☰ items. */
  readonly menu: GameMenuItem[];
  /** Render once, anywhere: the resign confirmation. */
  readonly confirmDialog: ReactNode;
}

export const undoTitle = (vsAi: boolean) =>
  vsAi ? "Take back your last move" : "Ask your opponent to let you take back your last move";

export const resumeTitle = (view: GoPlayerView) =>
  view.scoring?.locked
    ? "Keep playing — every stone now counts as alive, so capture what you think is dead"
    : "Disagree? Resume play and settle it on the board";

/** What the bar can do, shared by the wide action bar and the phone bar (menu + notice). */
export function useGoControls(
  view: GoPlayerView,
  legal: readonly GoAction[],
  vsAi: boolean,
  send: (action: GoAction) => void,
): GoControls {
  const { confirm, confirmDialog } = useConfirm();
  const pass = findAction(legal, "pass");
  const undo = findAction(legal, "undo");
  const allow = findAction(legal, "undo-accept");
  const refuse = findAction(legal, "undo-decline");
  const accept = findAction(legal, "accept-score");
  const resume = findAction(legal, "resume");
  const resign = findAction(legal, "resign");

  const onResign = async () => {
    if (!resign) return;
    const ok = await confirm({
      title: "Resign this game?",
      description: "Your opponent wins by resignation.",
      confirmLabel: "Resign",
    });
    if (ok) send(resign);
  };

  const menu: GameMenuItem[] = [];
  if (undo) {
    menu.push({
      id: "undo",
      label: vsAi ? "Undo" : "Ask to undo",
      group: "game",
      hint: undoTitle(vsAi),
      onSelect: () => send(undo),
    });
  }
  if (resume) {
    menu.push({
      id: "resume",
      label: "Resume play",
      group: "game",
      hint: resumeTitle(view),
      onSelect: () => send(resume),
    });
  }
  if (resign) {
    menu.push({
      id: "resign",
      label: "Resign",
      group: "game",
      tone: "danger",
      onSelect: () => void onResign(),
    });
  }

  return {
    view,
    vsAi,
    send,
    pass,
    undo,
    allow,
    refuse,
    accept,
    resume,
    resign,
    passEnds: view.moves.at(-1)?.point === null,
    onResign: () => void onResign(),
    menu,
    confirmDialog,
  };
}
