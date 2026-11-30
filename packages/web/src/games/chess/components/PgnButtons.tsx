import type { PgnInput } from "@boardgames/core/games/chess/pgn";
import { useState } from "react";
import { Button } from "../../../components/ui";
import { copyPgn, downloadPgn } from "../logic/pgn-file";

/** Copy / download the game as PGN — pastes straight into lichess or chess.com. */
export function PgnButtons({ input, compact = false }: { input: PgnInput; compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (await copyPgn(input)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1_500);
    }
  };

  const download = () => downloadPgn(input);

  return (
    <>
      <Button size="xs" variant="secondary" onClick={copy} title="Copy the game as PGN">
        {copied ? "Copied ✓" : compact ? "PGN" : "Copy PGN"}
      </Button>
      <Button
        size="xs"
        variant="secondary"
        onClick={download}
        title="Download the game as a .pgn file"
        aria-label="Download PGN"
      >
        {compact ? "⤓" : "Download PGN"}
      </Button>
    </>
  );
}
