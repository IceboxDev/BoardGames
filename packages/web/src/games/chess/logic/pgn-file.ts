import { type PgnInput, toPgn } from "@boardgames/core/games/chess/pgn";

/** Save the game as a .pgn file. */
export function downloadPgn(input: PgnInput): void {
  const url = URL.createObjectURL(new Blob([toPgn(input)], { type: "application/x-chess-pgn" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${input.white}-vs-${input.black}.pgn`.replace(/[^\w.-]+/g, "_");
  a.click();
  URL.revokeObjectURL(url);
}

/** Copy the game as PGN; `true` when copied, else (clipboard blocked) it is downloaded instead. */
export async function copyPgn(input: PgnInput): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(toPgn(input));
    return true;
  } catch {
    // Clipboard blocked (no permission / insecure context): download instead.
    downloadPgn(input);
    return false;
  }
}
