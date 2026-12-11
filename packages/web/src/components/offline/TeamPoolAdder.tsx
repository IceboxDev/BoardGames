import { useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, useId, useMemo, useState } from "react";
import { fetchPlayers } from "../../lib/profile";
import { qk } from "../../lib/query-keys";
import { cleanGuestName, newGuestId, type TeamExtra } from "../../lib/teams";
import { PlusIcon } from "../icons";
import { Avatar, Button, SearchInput, SelectableCard, Surface } from "../ui";

// The teams pool's "Add player": anyone at the table who isn't on the
// night's list. One search box over every member (a member who never
// answered the RSVP), and whatever is typed can be added as a name — for
// someone who isn't on the site at all.

const MAX_MATCHES = 6;

type Props = {
  /** Ids already in the pool's list — not offered again. */
  taken: ReadonlySet<string>;
  onAdd: (extra: TeamExtra) => void;
  onClose: () => void;
};

export function TeamPoolAdder({ taken, onAdd, onClose }: Props) {
  const listId = useId();
  const [search, setSearch] = useState("");
  const playersQuery = useQuery({
    queryKey: qk.players(),
    queryFn: ({ signal }) => fetchPlayers(signal),
  });

  const query = search.trim().toLowerCase();
  const guestName = cleanGuestName(search);
  const matches = useMemo(
    () =>
      (playersQuery.data?.players ?? [])
        .filter((p) => !taken.has(p.id))
        .filter((p) => query === "" || p.name.toLowerCase().includes(query))
        .slice(0, MAX_MATCHES),
    [playersQuery.data, taken, query],
  );

  const addGuest = () => {
    if (!guestName) return;
    onAdd({ id: newGuestId(), name: guestName, image: null, accentHex: null, guest: true });
    setSearch("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") onClose();
    if (e.key !== "Enter") return;
    e.preventDefault();
    // A name that is exactly one member's adds them; anything else is a new name.
    const exact = matches.filter((p) => p.name.toLowerCase() === query);
    const only = exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : null;
    if (only) {
      onAdd({
        id: only.id,
        name: only.name,
        image: only.image,
        accentHex: only.accentHex,
        guest: false,
      });
      setSearch("");
    } else addGuest();
  };

  return (
    <Surface variant="tile" padding="sm" className="flex flex-col gap-1.5">
      <SearchInput
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Member or any name…"
        aria-label="Add a player"
        aria-controls={listId}
        autoFocus
      />
      <ul id={listId} className="flex flex-col gap-0.5">
        {matches.map((p) => (
          <li key={p.id}>
            <SelectableCard
              variant="row"
              padding="sm"
              aria-label={p.name}
              onClick={() =>
                onAdd({
                  id: p.id,
                  name: p.name,
                  image: p.image,
                  accentHex: p.accentHex,
                  guest: false,
                })
              }
            >
              <Avatar name={p.name} image={p.image} accentHex={p.accentHex} size="xs" />
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-fg-primary">
                {p.name}
              </span>
            </SelectableCard>
          </li>
        ))}
        {playersQuery.isPending && <li className="px-2 py-1 text-xs text-fg-muted">Loading…</li>}
        {guestName && (
          <li>
            <SelectableCard
              variant="row"
              padding="sm"
              aria-label={`Add “${guestName}”`}
              onClick={addGuest}
            >
              <PlusIcon className="h-4 w-4 shrink-0 text-fg-muted" />
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-fg-primary">
                Add “{guestName}”{" "}
                <span className="text-fg-muted">· not on the site, rated as average</span>
              </span>
            </SelectableCard>
          </li>
        )}
      </ul>
      <Button variant="ghost" size="xs" onClick={onClose} className="self-end">
        Done
      </Button>
    </Surface>
  );
}
