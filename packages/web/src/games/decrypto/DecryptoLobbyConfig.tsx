import { decryptoManifest } from "@boardgames/core/games/decrypto/manifest";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import { Checkbox, SegmentedControl } from "../../components/ui";
import type { LobbyConfigProps } from "../types";
import { DECRYPTO_LANGUAGES } from "./logic/language";

// Decrypto's lobby options. The VARIANT is not chosen here — it follows the
// seat fill (four seats = 2v2 standard; three = the official 3-player
// Interceptor variant, the third seat intercepting alone).

export default function DecryptoLobbyConfig({ value, onChange, isHost }: LobbyConfigProps) {
  const config = configOrDefaults(decryptoManifest, value);

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-fg-secondary">Language</span>
        <SegmentedControl
          options={DECRYPTO_LANGUAGES}
          value={config.language}
          onChange={(language) => isHost && onChange({ ...config, language })}
          shape="rounded"
          size="sm"
        />
      </div>
      <Checkbox
        label="30-second clue timer (once one encryptor finishes, the other has 30s)"
        checked={config.timerEnabled}
        disabled={!isHost}
        onChange={(e) => onChange({ ...config, timerEnabled: e.target.checked })}
      />
      <Checkbox
        label="90-second guess timer (a house rule: when it runs out, the team's dials are sent as they stand)"
        checked={config.guessTimerEnabled}
        disabled={!isHost}
        onChange={(e) => onChange({ ...config, guessTimerEnabled: e.target.checked })}
      />
      <p className="text-3xs leading-snug text-fg-muted">
        Four to eight seats play two teams (seats alternate White and Black after the first four);
        three play the Interceptor variant (the third seat intercepts alone). With two or more
        people guessing together, everyone present must agree on the code before it is sent. If
        someone drops, the others can hand their seat to an AI after 45 s until they return.
      </p>
    </div>
  );
}
