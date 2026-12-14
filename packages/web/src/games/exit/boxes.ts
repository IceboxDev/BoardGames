import { EXIT_GAMES, type ExitGame } from "@boardgames/core/games/exit-games";

/**
 * The EXIT boxes the gallery offers: the main line and the game + puzzle
 * boxes, released by now. Kids, Family, advent calendars and the promo are
 * other products (and the books and the app aren't in `EXIT_GAMES` at all).
 */
export function galleryBoxes(today = new Date()): ExitGame[] {
  return EXIT_GAMES.filter(
    (g) => (g.series === "main" || g.series === "puzzle") && g.year <= today.getFullYear(),
  ).sort((a, b) => b.year - a.year);
}

/** "Advanced · 2019", "Beginner · 2020 · with a puzzle". */
export function boxKicker(g: ExitGame): string {
  const level = g.difficulty ? DIFFICULTY_WORD[g.difficulty] : "Unrated";
  return [level, String(g.year), g.series === "puzzle" ? "with a puzzle" : null]
    .filter(Boolean)
    .join(" · ");
}

const DIFFICULTY_WORD: Record<NonNullable<ExitGame["difficulty"]>, string> = {
  beginner: "Beginner",
  advanced: "Advanced",
  expert: "Expert",
  kids: "Kids",
  family: "Family",
};
