import { QUICK_CLASSES } from "@boardgames/core/games/dungeons-and-dragons/run/quick-hero";
import { optionChoice, type SetupOption } from "../../../components/setup";
import { Input } from "../../../components/ui";

export const SPECIES = [
  "human",
  "elf",
  "dwarf",
  "halfling",
  "gnome",
  "dragonborn",
  "orc",
  "tiefling",
  "goliath",
];
export const BACKGROUNDS = ["soldier", "acolyte", "criminal", "sage"];

export const cap = (s: string) => s.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());

export interface QuickHero {
  name: string;
  speciesId: string;
  classId: string;
  backgroundId: string;
}

/** The quick hero's four choices as briefing options (Singleplayer setup and the party lobby). */
export function quickHeroOptions(
  quick: QuickHero,
  setQuick: (q: QuickHero) => void,
): SetupOption[] {
  return [
    {
      id: "name",
      label: "Name",
      span: "m" as const,
      summary: quick.name || "—",
      about: "What the DM and the companions call your hero.",
      control: (
        <Input
          value={quick.name}
          maxLength={40}
          placeholder="Wren of the Hollow"
          onChange={(e) => setQuick({ ...quick, name: e.target.value })}
        />
      ),
    },
    {
      id: "class",
      label: "Class",
      span: "s" as const,
      summary: cap(quick.classId),
      about: "Your hero's class: how they fight and which abilities they have.",
      choice: optionChoice(
        quick.classId,
        QUICK_CLASSES.map((c) => ({ value: c, label: cap(c) })),
        (classId) => setQuick({ ...quick, classId }),
      ),
    },
    {
      id: "species",
      label: "Species",
      span: "s" as const,
      summary: cap(quick.speciesId),
      about: "Your hero's species, which brings its own traits.",
      choice: optionChoice(
        quick.speciesId,
        SPECIES.map((sp) => ({ value: sp, label: cap(sp) })),
        (speciesId) => setQuick({ ...quick, speciesId }),
      ),
    },
    {
      id: "background",
      label: "Background",
      span: "s" as const,
      summary: cap(quick.backgroundId),
      about: "What your hero did before the adventure, which sets some of their skills.",
      choice: optionChoice(
        quick.backgroundId,
        BACKGROUNDS.map((b) => ({ value: b, label: cap(b) })),
        (backgroundId) => setQuick({ ...quick, backgroundId }),
      ),
    },
  ];
}
