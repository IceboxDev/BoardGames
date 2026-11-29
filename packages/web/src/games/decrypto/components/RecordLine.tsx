import { DecryptoRecordSchema } from "@boardgames/core/protocol";
import { useQuery } from "@tanstack/react-query";
import { jsonQuery } from "../../../lib/typed-query";

// The player's own record under the debrief's verdict: their latest games'
// wins, how their clues fared, how their reads did. Quiet while it loads or
// when there is nothing yet.

const pct = (n: number, of: number) => (of > 0 ? `${Math.round((100 * n) / of)}%` : "—");

export function RecordLine() {
  const { data } = useQuery({
    queryKey: ["decrypto", "record"],
    queryFn: jsonQuery("/api/games/decrypto/record", DecryptoRecordSchema),
    staleTime: 30_000,
  });
  if (!data || data.games === 0) return null;
  const parts = [
    `${data.wins}–${data.losses}${data.shared ? `–${data.shared}` : ""} in your last ${data.games}`,
    data.sent > 0 &&
      `your clues decoded ${pct(data.sentDecoded, data.sent)}, intercepted ${pct(data.sentIntercepted, data.sent)}`,
    data.decodes > 0 && `you decoded ${pct(data.decodesExact, data.decodes)}`,
    data.intercepts > 0 && `you intercepted ${pct(data.interceptsExact, data.intercepts)}`,
  ].filter(Boolean);
  return (
    <p className="dc-ps-record" title="Your latest finished Decrypto games">
      <b>Your record.</b> {parts.join(" · ")}.
    </p>
  );
}
