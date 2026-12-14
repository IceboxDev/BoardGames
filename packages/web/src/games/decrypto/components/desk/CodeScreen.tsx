import type {
  DecryptoLanguage,
  RevealedClueView,
  Team,
} from "@boardgames/core/games/decrypto/types";
import { MAX_NOTE_LENGTH } from "@boardgames/core/games/decrypto/types";
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Drawer } from "../../../../components/ui";
import { DeckInput } from "./DeckInput";

// A team's code screen: four numbered windows (the keywords behind red film,
// or sealed for the enemy's) and, hanging under each window, its teletype
// tape — every clue that has meant that digit, one line per round. Every
// round's line is reserved from the start, so a tape never grows and the
// desk never moves.

interface CodeScreenProps {
  team: Team;
  /** Spoken name of the screen. */
  label: string;
  /** A printed title over the windows (the debrief's "· your keywords"); the live desk has none. */
  title?: string;
  /** The four keywords, or null when they are the enemy's secret. */
  words: readonly string[] | null;
  /** Per digit, the revealed clues that meant it. */
  tapes: readonly (readonly RevealedClueView[])[];
  /** Per window, whether it is lit (a code or draft points at it). */
  lit: readonly boolean[];
  /** Per window, a small tag ("1st") — the encryptor's order. */
  badges?: readonly (string | null)[] | null;
  /** Kept for callers; the tapes now size themselves to the revealed rounds. */
  fromRound?: number;
  maxRounds?: number;
  hidden?: boolean;
  /** The team's pencilled guesses at these (sealed) keywords, editable when `onNote` is set. */
  notes?: readonly string[];
  onNote?: (digit: 1 | 2 | 3 | 4, text: string) => void;
  /** Why the notes can't be written right now (the encryptor's lockout). */
  notesLocked?: string | null;
  /** Nothing else to do (the AI is thinking): light the note fields up as an invitation. */
  invite?: boolean;
  /** The game's deck language: the note fields suggest its words. */
  language?: DecryptoLanguage;
}

/**
 * A sealed window's pencilled guess: typed locally, sent to the team when the
 * field loses focus or Enter is pressed, and replaced by the team's copy
 * whenever it is not being edited (a teammate may have written it).
 */
function NoteField({
  digit,
  value,
  onNote,
  locked,
  language,
}: {
  digit: 1 | 2 | 3 | 4;
  value: string;
  onNote: (digit: 1 | 2 | 3 | 4, text: string) => void;
  locked: string | null;
  language: DecryptoLanguage;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  // What blur commits: a deck word just taken lands here before its re-render.
  const latest = useRef(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) {
      setDraft(value);
      latest.current = value;
    }
  }, [value, editing]);
  const edit = (text: string) => {
    latest.current = text;
    setDraft(text);
  };
  const commit = () => {
    setEditing(false);
    const text = latest.current.trim().slice(0, MAX_NOTE);
    if (text !== value) onNote(digit, text);
  };
  return (
    <DeckInput
      inputRef={ref}
      className="dc-note"
      placement="down"
      language={language}
      value={draft}
      onChange={edit}
      // A deck word is a finished guess: write it down at once.
      onTake={() => ref.current?.blur()}
      maxLength={MAX_NOTE}
      placeholder={locked ? "????" : "guess"}
      disabled={locked !== null}
      title={locked ?? `Your team's guess at their keyword #${digit} — only your team sees it`}
      aria-label={`Your team's guess at their keyword ${digit}`}
      onFocus={() => setEditing(true)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === "Escape") {
          if (e.key === "Escape") edit(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

const MAX_NOTE = MAX_NOTE_LENGTH;

const NO_FRESH: ReadonlySet<string> = new Set();

const lineKey = (e: RevealedClueView) => `${e.round}-${e.clue}`;

/**
 * Lines added while the player watches (a reveal) type in; the tape as it
 * stands on first render — a reload, the debrief — never prints. Detected
 * before paint so a new line's text never flashes in ahead of its wipe.
 */
function useFreshLines(entries: readonly RevealedClueView[]): ReadonlySet<string> {
  const sig = entries.map(lineKey).join("\n");
  const seen = useRef<ReadonlySet<string> | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(NO_FRESH);
  useLayoutEffect(() => {
    const keys = sig ? sig.split("\n") : [];
    const prev = seen.current;
    seen.current = new Set(keys);
    if (!prev) return;
    const added = keys.filter((k) => !prev.has(k));
    if (added.length === 0) {
      setFresh(NO_FRESH);
      return;
    }
    setFresh(new Set(added));
    const id = setTimeout(() => setFresh(NO_FRESH), 420);
    return () => clearTimeout(id);
  }, [sig]);
  return fresh;
}

/**
 * The four tapes as one grid, a row per revealed round: a round's clues sit
 * side by side whatever keyword they went to (the rulebook's note sheet), the
 * text wraps at a readable size, and the grid scrolls inside the desk's fixed
 * box (newest round in view) — the desk never moves. Tapping a tape opens
 * its whole list.
 */
function Tapes({
  tapes,
  onOpen,
}: {
  tapes: readonly (readonly RevealedClueView[])[];
  onOpen: (index: number) => void;
}) {
  const all = tapes.flat();
  const fresh = useFreshLines(all);
  const rows = Math.max(1, ...all.map((e) => e.round));
  const scroller = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new round scrolls into view
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [rows, all.length]);
  return (
    <div className="dc-tapes" ref={scroller}>
      <div
        className="dc-tapes-grid"
        style={{ gridTemplateRows: `repeat(${rows}, auto) 1fr` } as CSSProperties}
      >
        {[0, 1, 2, 3].map((i) => (
          // biome-ignore lint/correctness/noRestrictedElements: the paper tape itself opens its full list, a game piece
          <button
            key={`paper-${i}`}
            type="button"
            className="dc-tape-col"
            style={{ gridColumn: i + 2 }}
            aria-label={`Every clue for keyword ${i + 1}`}
            onClick={() => onOpen(i)}
          />
        ))}
        {Array.from({ length: rows }, (_, r) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a round's place is its number
            key={`round-${r}`}
            className="dc-tape-rd"
            style={{ gridRow: r + 1 }}
            aria-hidden
          >
            {r + 1}
          </span>
        ))}
        {[0, 1, 2, 3].flatMap((i) =>
          Array.from({ length: rows }, (_, r) => {
            const round = r + 1;
            const e = (tapes[i] ?? []).find((x) => x.round === round);
            return (
              <div
                key={`${i}-${round}`}
                className={`dc-tape-line${e ? "" : " blank"}${e && fresh.has(lineKey(e)) ? " fresh" : ""}`}
                style={{ gridColumn: i + 2, gridRow: round }}
                title={e ? `Round ${round}: ${e.clue}` : undefined}
              >
                <span className="cl">{e?.clue ?? ""}</span>
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
}

/** One keyword's whole tape, large — what a phone's narrow tape can't show at a glance. */
function TapeSheet({
  digit,
  word,
  note,
  entries,
  onClose,
}: {
  digit: number;
  word: string | null;
  note: string | null;
  entries: readonly RevealedClueView[];
  onClose: () => void;
}) {
  return (
    <Drawer
      side="bottom"
      onClose={onClose}
      eyebrow={`Keyword ${digit}`}
      title={word ?? (note ? `Your guess: ${note}` : "Their sealed keyword")}
    >
      {entries.length === 0 ? (
        <p className="text-sm text-fg-muted">No clue has been revealed for this keyword yet.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {entries.map((e) => (
            <li key={lineKey(e)} className="flex items-baseline gap-3">
              <span className="w-16 shrink-0 text-xs text-fg-muted">Round {e.round}</span>
              <span className="text-lg text-fg-strong">{e.clue}</span>
            </li>
          ))}
        </ol>
      )}
    </Drawer>
  );
}

export function CodeScreen({
  team,
  label,
  title,
  words,
  tapes,
  lit,
  badges,
  hidden,
  notes,
  onNote,
  notesLocked = null,
  invite = false,
  language = "en",
}: CodeScreenProps) {
  const [openTape, setOpenTape] = useState<number | null>(null);
  return (
    <section
      className={`dc-screen ${team === 0 ? "w" : "b"}${hidden ? " hidden" : ""}${invite && onNote && !notesLocked ? " invite" : ""}`}
      aria-label={label}
    >
      <div className="dc-screen-body">
        {title && <div className="dc-engr dc-screen-title">{title}</div>}
        <div className="dc-screen-row" aria-hidden>
          {[1, 2, 3, 4].map((d) => (
            <span key={d} className="dc-plate">
              {d}
            </span>
          ))}
        </div>
        <div className="dc-screen-row">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`dc-window${words ? "" : " sealed"}${lit[i] ? " lit" : ""}`}>
              {badges?.[i] && <span className="dc-badge">{badges[i]}</span>}
              {words ? (
                <span className="dc-kw" title={words[i]}>
                  {words[i]}
                </span>
              ) : onNote ? (
                <NoteField
                  digit={(i + 1) as 1 | 2 | 3 | 4}
                  value={notes?.[i] ?? ""}
                  onNote={onNote}
                  locked={notesLocked}
                  language={language}
                />
              ) : (
                <span className="dc-kw">????</span>
              )}
            </div>
          ))}
        </div>
      </div>
      <Tapes tapes={tapes} onOpen={setOpenTape} />
      {openTape !== null && (
        <TapeSheet
          digit={openTape + 1}
          word={words?.[openTape] ?? null}
          note={notes?.[openTape] || null}
          entries={tapes[openTape] ?? []}
          onClose={() => setOpenTape(null)}
        />
      )}
    </section>
  );
}
