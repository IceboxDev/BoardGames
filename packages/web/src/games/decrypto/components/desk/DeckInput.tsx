import { deckSuggestions } from "@boardgames/core/games/decrypto/deck";
import type { DecryptoLanguage } from "@boardgames/core/games/decrypto/types";
import { type KeyboardEvent, type RefObject, useId, useState } from "react";

// A field that names a keyword, with the game's deck as suggestions. The deck
// is public (it comes in the box; strong players know it by heart), so the
// desk may offer its words wherever a person names one of the rival's
// keywords. Typing is never restricted: a suggestion is only a suggestion.
//
// Keys: ↓/↑ walk the list, Enter or Tab takes the highlighted word, Escape
// closes it. With nothing highlighted Enter does what it did before (the
// caller's onKeyDown — submit, blur), so experts never wait on the list.

export function DeckInput({
  value,
  onChange,
  language,
  className,
  listClassName = "",
  placement,
  inputRef,
  onFocus,
  onBlur,
  onKeyDown,
  onTake,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
  language: DecryptoLanguage;
  className: string;
  listClassName?: string;
  /** Where the list opens: above (the slot at the desk's foot) or below (the screens). */
  placement: "up" | "down";
  inputRef?: RefObject<HTMLInputElement | null>;
  onFocus?: () => void;
  onBlur?: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  /** After a suggestion was taken (its word already went to `onChange`). */
  onTake?: (word: string) => void;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  title?: string;
  "aria-label": string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const options = open && !rest.disabled ? deckSuggestions(value, language) : [];
  const shown = options.length > 0;
  const active = highlight >= 0 && highlight < options.length ? highlight : -1;

  const take = (word: string) => {
    onChange(word);
    setHighlight(-1);
    setOpen(false);
    onTake?.(word);
  };

  return (
    <span className="dc-deck">
      {/* biome-ignore lint/correctness/noRestrictedElements: a line on the desk's painted paper or film, a game piece */}
      <input
        {...rest}
        ref={inputRef}
        className={className}
        value={value}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? listId : undefined}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        onFocus={() => {
          setOpen(true);
          onFocus?.();
        }}
        onBlur={() => {
          setOpen(false);
          setHighlight(-1);
          onBlur?.();
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHighlight(-1);
        }}
        onKeyDown={(e) => {
          if (shown && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            // -1 (nothing highlighted, the typed text) and each option, round in a ring.
            const ring = options.length + 1;
            setHighlight((h) => ((h + 1 + step + ring) % ring) - 1);
            return;
          }
          if (shown && active >= 0 && (e.key === "Enter" || e.key === "Tab")) {
            e.preventDefault();
            take(options[active] as string);
            return;
          }
          if (shown && e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            setHighlight(-1);
            return;
          }
          onKeyDown?.(e);
        }}
      />
      {shown && (
        <span id={listId} role="listbox" className={`dc-deck-list ${placement} ${listClassName}`}>
          {options.map((word, i) => (
            <span
              key={word}
              id={`${listId}-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              className={`dc-deck-opt${i === active ? " on" : ""}`}
              // Keep the field focused: the pick lands before its blur closes the list.
              onMouseDown={(e) => {
                e.preventDefault();
                take(word);
              }}
            >
              {word}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
