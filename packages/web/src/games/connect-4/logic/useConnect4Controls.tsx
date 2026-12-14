import type { Action, Colour } from "@boardgames/core/games/connect-4/types";
import type { ReactNode } from "react";
import type { GameMenuItem } from "../../../components/game-layout";
import { FlagIcon, GaugeIcon, LightbulbIcon } from "../../../components/icons";
import { useConfirm } from "../../../components/ui";
import type { Assists } from "./useAssists";

interface ControlsInput {
  legal: readonly Action[];
  send: (action: Action) => void;
  assists: Assists;
  muted: boolean;
  onToggleMute: () => void;
  /** The viewer's colour while they choose one (pie / swap), else null. */
  chooserColour: Colour | null;
}

export interface Connect4Controls extends ControlsInput {
  resign: Action | undefined;
  next: Action | undefined;
  /** The pie / swap choice, when it is the viewer's: the two buttons' words and actions. */
  choice: { keep: Action; keepLabel: string; switch: Action; switchLabel: string } | null;
  /** Asks first, then resigns. */
  onResign: () => void;
  /** The same controls as the phone bar's ☰ items. */
  menu: GameMenuItem[];
  /** Render once, anywhere: the resign confirmation. */
  confirmDialog: ReactNode;
}

const COLOUR_WORDS = ["Red", "Yellow"] as const;

/** What the bar can do, shared by the wide action bar and the phone menu. */
export function useConnect4Controls(input: ControlsInput): Connect4Controls {
  const { legal, send, assists, muted, onToggleMute, chooserColour } = input;
  const { confirm, confirmDialog } = useConfirm();
  const resign = legal.find((a) => a.type === "resign");
  const next = legal.find((a) => a.type === "continue");
  const keep = legal.find((a) => a.type === "keep");
  const switchColours = legal.find((a) => a.type === "switch");
  const choice =
    keep && switchColours && chooserColour !== null
      ? {
          keep,
          keepLabel: `Keep ${COLOUR_WORDS[chooserColour]}`,
          switch: switchColours,
          switchLabel: `Switch to ${COLOUR_WORDS[chooserColour === 0 ? 1 : 0]}`,
        }
      : null;

  const onResign = async () => {
    if (!resign) return;
    const ok = await confirm({
      title: "Resign this game?",
      description: "Your opponent wins this game.",
      confirmLabel: "Resign",
    });
    if (ok) send(resign);
  };

  const menu: GameMenuItem[] = [];
  if (choice) {
    menu.push(
      {
        id: "switch",
        label: choice.switchLabel,
        group: "game",
        tone: "primary",
        hint: "Take the other colour; your opponent plays on with yours",
        onSelect: () => send(choice.switch),
      },
      {
        id: "keep",
        label: choice.keepLabel,
        group: "game",
        hint: "Play on with the colour you have",
        onSelect: () => send(choice.keep),
      },
    );
  }
  if (next) {
    menu.push({
      id: "next-game",
      label: "Next game",
      group: "game",
      tone: "primary",
      hint: "Start the next game now",
      onSelect: () => send(next),
    });
  }
  if (assists.requestHint) {
    const hint = assists.requestHint;
    menu.push({
      id: "hint",
      label: "Hint",
      group: "game",
      icon: <LightbulbIcon className="h-4 w-4" />,
      hint: "Light up the best column",
      disabled: assists.hintBusy,
      onSelect: hint,
    });
  }
  if (resign) {
    menu.push({
      id: "resign",
      label: "Resign",
      group: "game",
      tone: "danger",
      icon: <FlagIcon />,
      onSelect: () => void onResign(),
    });
  }
  menu.push({
    id: "sound",
    label: "Sound",
    group: "view",
    pressed: !muted,
    onSelect: onToggleMute,
  });
  if (assists.evalAvailable) {
    menu.push({
      id: "eval",
      label: "Eval bar",
      group: "view",
      icon: <GaugeIcon className="h-4 w-4" />,
      hint: "The solver's verdict on the position",
      pressed: assists.evalOn,
      onSelect: assists.toggleEval,
    });
  }

  return {
    ...input,
    resign,
    next,
    choice,
    onResign: () => void onResign(),
    menu,
    confirmDialog,
  };
}
