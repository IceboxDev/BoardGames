import { DECRYPTO_AI_MODELS } from "@boardgames/core/games/decrypto/ai/models";
import { decryptoManifest } from "@boardgames/core/games/decrypto/manifest";
import { useState } from "react";
import { Link } from "react-router-dom";
import { optionChoice, PvAISetupScreen } from "../../../components/setup";
import { requestCoach } from "../logic/coach";
import { DECRYPTO_LANGUAGES, languageLabel } from "../logic/language";
import {
  type DecryptoSetupPrefs,
  FIRST_GAME_RIVALS,
  isVariantMode,
  readSetup,
  type SoloMode,
  saveSetup,
} from "../logic/preferences";
import { writeRevealPace } from "../logic/reveal-pace";

// The strategy axis is the RIVALS' tier; the teammate's tier is its own
// option ("same" by default), so a learner can have a strong partner against
// gentle rivals — or the reverse. Everything is remembered for next time.

export type { SoloMode } from "../logic/preferences";

const SAME = "same";

const EYEBROW: Record<SoloMode, string> = {
  standard: "Solo · you + 3 AI",
  interceptor: "Solo · you vs 2 AI",
  transmit: "Solo · you + AI partner vs AI",
};
const AI_ASIDE: Record<SoloMode, string> = {
  standard: "The rival team plays at this level; pick your teammate's below",
  interceptor: "The transmitting team plays at this level",
  transmit: "The interceptor plays at this level; pick your partner's below",
};
const MODE_SUMMARY: Record<SoloMode, string> = {
  standard: "2v2",
  interceptor: "Intercept",
  transmit: "Transmit",
};
const MODE_NOTE: Record<SoloMode, string> = {
  standard:
    "You and an AI teammate hold four keywords against a full AI team. You encrypt on odd rounds; your teammate encrypts on even ones.",
  interceptor:
    "The official 3-player variant: a two-AI team transmits codes and you intercept from their public clue history alone. Two tokens in five rounds wins.",
  transmit:
    "The official 3-player variant from the other side: you and an AI partner transmit while an AI intercepts. Survive five rounds without giving it two tokens — the purest practice at writing clues.",
};

export default function SetupScreen({ onStart }: { onStart: (setup: DecryptoSetupPrefs) => void }) {
  const [saved] = useState(readSetup);
  const [mode, setMode] = useState<SoloMode>(saved?.mode ?? "standard");
  const [rivals, setRivals] = useState<string | undefined>(saved?.rivals);
  const [teammate, setTeammate] = useState<string>(saved?.teammate ?? SAME);
  const [timerEnabled, setTimerEnabled] = useState(saved?.timerEnabled ?? false);
  const [language, setLanguage] = useState<"en" | "de">(saved?.language ?? "en");
  // The first-game preset was applied (and nothing it set has changed since).
  const [presetApplied, setFirstGame] = useState(false);
  const firstGame =
    presetApplied &&
    mode === "standard" &&
    rivals === FIRST_GAME_RIVALS &&
    teammate === SAME &&
    !timerEnabled;

  return (
    <PvAISetupScreen
      title="Decrypto"
      manifest={decryptoManifest}
      initialStrategy={saved?.rivals}
      strategy={rivals}
      onStrategyChange={setRivals}
      // The table size follows the mode below, not a stepper.
      playerCounts={[isVariantMode(mode) ? 3 : 4]}
      eyebrow={EYEBROW[mode]}
      aiAside={AI_ASIDE[mode]}
      onStart={(_playerCount, chosen) => {
        const prefs: DecryptoSetupPrefs = {
          mode,
          rivals: chosen,
          teammate: teammate === SAME ? null : teammate,
          timerEnabled,
          language,
        };
        saveSetup(prefs);
        onStart(prefs);
      }}
      options={[
        {
          id: "mode",
          label: "Mode",
          summary: MODE_SUMMARY[mode],
          span: "l",
          note: MODE_NOTE[mode],
          about:
            "Who you play with and against: a 2v2 match with an AI teammate, or the 3-player variant — intercepting an AI team, or transmitting with an AI partner past an AI interceptor.",
          choice: optionChoice(
            mode,
            [
              {
                value: "standard",
                label: "2v2 — you + an AI teammate",
                hint: "Hold four keywords with an AI teammate against a full AI team.",
              },
              {
                value: "interceptor",
                label: "Intercept — you vs an AI team",
                hint: "The official 3-player variant: you only intercept a two-AI team's codes.",
              },
              {
                value: "transmit",
                label: "Transmit — you + an AI partner vs an AI interceptor",
                hint: "The same variant from the other side: write clues your partner reads and the interceptor can't.",
              },
            ],
            setMode,
          ),
        },
        {
          id: "teammate",
          label: mode === "transmit" ? "Your partner" : "Your teammate",
          summary:
            mode === "interceptor"
              ? "—"
              : teammate === SAME
                ? "Same as rivals"
                : (DECRYPTO_AI_MODELS.find((m) => m.id === teammate)?.label ?? "Same"),
          span: "m",
          disabled: mode === "interceptor",
          note:
            mode === "transmit"
              ? "Decodes your clues, and transmits every other round for you to decode."
              : "Decodes your clues and can give you its read when you guess.",
          about: "How strong the AI on your team is, which can differ from the rival team's level.",
          choice: optionChoice(
            mode === "interceptor" ? SAME : teammate,
            [
              { value: SAME, label: "Same", hint: "Plays at the rival team's level." },
              ...DECRYPTO_AI_MODELS.map((m) => ({
                value: m.id as string,
                label: m.label,
                hint: m.description,
              })),
            ],
            setTeammate,
            mode === "interceptor",
          ),
        },
        {
          id: "timer",
          label: "Clue timer",
          summary: isVariantMode(mode) ? "—" : timerEnabled ? "30 s" : "Off",
          span: "s",
          // The timer runs once one team's clues are in: the variant has one team.
          disabled: isVariantMode(mode),
          about:
            "In 2v2, once one team's clues are in, a person still writing has 30 seconds to finish, or their team's transmission is skipped that round.",
          choice: optionChoice(
            timerEnabled ? "on" : "off",
            [
              { value: "on", label: "30 s" },
              { value: "off", label: "Off" },
            ],
            (v) => setTimerEnabled(v === "on"),
            isVariantMode(mode),
          ),
        },
        {
          id: "language",
          label: "Language",
          summary: languageLabel(language),
          span: "s",
          about: "The keyword deck's language. The AI writes its clues in it too.",
          choice: optionChoice(
            language,
            DECRYPTO_LANGUAGES.map((l) => ({ value: l.value, label: l.label })),
            setLanguage,
          ),
        },
        {
          id: "first-game",
          label: "First game?",
          summary: firstGame ? "Set" : "Set it up",
          span: "s",
          about:
            "One tap to the friendliest table: 2v2 with Scout as your teammate and rivals, no clue timer, the desk stopping on every code, and a one-line tip the first time you write, decode and intercept.",
          control: firstGame ? (
            <span className="text-sm text-fg-secondary">✓ Scout, no timer, tips on</span>
          ) : (
            // biome-ignore lint/correctness/noRestrictedElements: a text link styled like the Practice link beside it
            <button
              type="button"
              className="text-left text-sm text-accent-400 underline-offset-2 hover:underline"
              onClick={() => {
                setMode("standard");
                setRivals(FIRST_GAME_RIVALS);
                setTeammate(SAME);
                setTimerEnabled(false);
                requestCoach();
                writeRevealPace("every");
                setFirstGame(true);
              }}
            >
              Use first-game settings →
            </button>
          ),
        },
        {
          id: "practice",
          label: "Practice",
          summary: "Drills",
          span: "s",
          about:
            "Short puzzles from real games: intercept a rival's code from their tape, or write clues for your own code and see how an AI teammate and interceptor read them.",
          control: (
            <span className="flex flex-col gap-0.5 text-sm">
              <Link
                to="/play/decrypto/solo/drills"
                className="text-accent-400 underline-offset-2 hover:underline"
              >
                Intercept drills →
              </Link>
              <Link
                to="/play/decrypto/solo/drills?kind=encrypt"
                className="text-accent-400 underline-offset-2 hover:underline"
              >
                Encrypt drills →
              </Link>
            </span>
          ),
        },
      ]}
    />
  );
}
