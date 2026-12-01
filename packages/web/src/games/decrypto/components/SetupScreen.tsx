import { DECRYPTO_AI_MODELS } from "@boardgames/core/games/decrypto/ai/models";
import { decryptoManifest } from "@boardgames/core/games/decrypto/manifest";
import { useState } from "react";
import { PvAISetupScreen } from "../../../components/setup";
import { Checkbox, SegmentedControl } from "../../../components/ui";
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
          control: (
            <SegmentedControl
              options={[
                { value: "standard", label: "2v2 — you + an AI teammate" },
                { value: "interceptor", label: "Interceptor — you vs an AI team" },
              ]}
              value={mode}
              onChange={setMode}
              selectionMode="toggle"
              size="sm"
            />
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
          control: (
            <SegmentedControl
              options={[
                { value: SAME, label: "Same" },
                ...DECRYPTO_AI_MODELS.map((m) => ({ value: m.id, label: m.label })),
              ]}
              value={mode === "interceptor" ? SAME : teammate}
              onChange={setTeammate}
              selectionMode="toggle"
              size="sm"
            />
          ),
        },
        {
          id: "timer",
          label: "Clue timer",
          summary: timerEnabled ? "30 s" : "Off",
          span: "s",
          control: (
            <Checkbox
              label="30-second clue timer"
              checked={timerEnabled}
              onChange={(e) => setTimerEnabled(e.target.checked)}
            />
          ),
        },
        {
          id: "language",
          label: "Language",
          summary: languageLabel(language),
          span: "s",
          control: (
            <SegmentedControl
              options={DECRYPTO_LANGUAGES}
              value={language}
              onChange={setLanguage}
              selectionMode="toggle"
              size="sm"
            />
          ),
        },
      ]}
    />
  );
}
