// What a guest sees in a word-card room's options: the options are the host's
// and reach the server only at start (`start-room`), so a guest's screen could
// only show defaults, never the host's choice — it says so instead.

export function HostPicks({ what }: { what: string }) {
  return <p className="w-full text-center text-sm text-fg-secondary">The host picks {what}.</p>;
}
