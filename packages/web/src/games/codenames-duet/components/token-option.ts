import { STANDARD_TOKENS, TOKEN_OPTIONS } from "@boardgames/core/games/codenames-duet/manifest";
import { optionChoice, type SetupOption } from "../../../components/setup";

// The game's length in timer tokens — the solo setup's and a free room game's.

export const TOKENS_LABEL = "Turns (timer tokens)";

function tokensLabel(n: number): string {
  return `${n}${n === STANDARD_TOKENS ? " (standard)" : n < STANDARD_TOKENS ? " (harder)" : " (easier)"}`;
}

/** The option as a field: the setup screen lays it out in its options panel. */
export function tokenOptionField(
  value: number,
  onChange: (n: number) => void,
  disabled = false,
): SetupOption {
  return {
    id: "tokens",
    label: TOKENS_LABEL,
    summary: `${value} turns`,
    about:
      "How many turns the pair gets: every turn spends a timer token, and when they run out with agents left, the game goes to sudden death.",
    choice: optionChoice(
      value,
      TOKEN_OPTIONS.map((n) => ({ value: n as number, label: tokensLabel(n) })),
      onChange,
      disabled,
    ),
  };
}
