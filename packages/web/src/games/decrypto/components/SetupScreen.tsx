import { DECRYPTO_AI_MODELS } from "@boardgames/core/games/decrypto/ai/models";
import { decryptoManifest } from "@boardgames/core/games/decrypto/manifest";
import { useState } from "react";
import { optionChoice, PvAISetupScreen } from "../../../components/setup";
import { DECRYPTO_LANGUAGES, languageLabel } from "../logic/language";
import { type DecryptoSetupPrefs, readSetup, type SoloMode, saveSetup } from "../logic/preferences";

// The strategy axis is the RIVALS' tier; the teammate's tier is its own
// option ("same" by default), so a learner can have a strong partner against
// gentle rivals — or the reverse. Everything is remembered for next time.

export type { SoloMode } from "../logic/preferences";

const SAME = "same";

export default function SetupScreen({ onStart }: { onStart: (setup: DecryptoSetupPrefs) => void }) {
  const [saved] = useState(readSetup);
  const [mode, setMode] = useState<SoloMode>(saved?.mode ?? "standard");
  const [teammate, setTeammate] = useState<string>(saved?.teammate ?? SAME);
  const [timerEnabled, setTimerEnabled] = useState(saved?.timerEnabled ?? false);
  const [language, setLanguage] = useState<"en" | "de">(saved?.language ?? "en");

  return (
    <PvAISetupScreen
      title="Decrypto"
      manifest={decryptoManifest}
      initialStrategy={saved?.rivals}
      // The table size follows the mode below, not a stepper.
      playerCounts={[mode === "interceptor" ? 3 : 4]}
      eyebrow={mode === "standard" ? "Solo · you + 3 AI" : "Solo · you vs 2 AI"}
      aiAside={
        mode === "standard"
          ? "The rival team plays at this level; pick your teammate's below"
          : "The transmitting team plays at this level"
      }
      onStart={(_playerCount, rivals) => {
        const prefs: DecryptoSetupPrefs = {
          mode,
          rivals,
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
          summary: mode === "standard" ? "2v2" : "Interceptor",
          span: "l",
          note:
            mode === "standard"
              ? "You and an AI teammate hold four keywords against a full AI team. You encrypt on odd rounds; your teammate encrypts on even ones. First game? Pick Scout and keep the timer off."
              : "The official 3-player variant: a two-AI team transmits codes and you intercept from their public clue history alone. Two tokens in five rounds wins.",
          about:
            "Who you play with and against: a 2v2 match with an AI teammate, or you alone intercepting an AI team.",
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
                label: "Interceptor — you vs an AI team",
                hint: "The official 3-player variant: you only intercept a two-AI team's codes.",
              },
            ],
            setMode,
          ),
        },
        {
          id: "teammate",
          label: "Your teammate",
          summary:
            mode === "interceptor"
              ? "—"
              : teammate === SAME
                ? "Same as rivals"
                : (DECRYPTO_AI_MODELS.find((m) => m.id === teammate)?.label ?? "Same"),
          span: "m",
          disabled: mode === "interceptor",
          note: "Decodes your clues and can give you its read when you guess.",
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
          summary: timerEnabled ? "30 s" : "Off",
          span: "s",
          about:
            "In 2v2, once one team's clues are in, a person still writing has 30 seconds to finish, or their team's transmission is skipped that round.",
          choice: optionChoice(
            timerEnabled ? "on" : "off",
            [
              { value: "on", label: "30 s" },
              { value: "off", label: "Off" },
            ],
            (v) => setTimerEnabled(v === "on"),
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
      ]}
    />
  );
}
