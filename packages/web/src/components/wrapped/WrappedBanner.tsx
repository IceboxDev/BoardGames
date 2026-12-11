// "Your 2026 Wrapped" on the member's own profile: once an edition is
// published, the way back into the story (the greeting only comes a few times).

import "./fonts.ts";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { qk } from "../../lib/query-keys.ts";
import { fetchWrappedIndex } from "../../lib/wrapped.ts";
import { Button } from "../ui/Button.tsx";
import { Surface } from "../ui/Surface.tsx";
import "./wrapped.css";
import { chapterVars } from "./wrapped-theme.ts";

export function WrappedBanner() {
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: qk.wrappedIndex(),
    queryFn: ({ signal }) => fetchWrappedIndex(signal),
  });
  const latest = query.data?.editions[0];
  if (!latest) return null;
  return (
    <Surface
      as="section"
      variant="raised"
      padding="none"
      className="wr-root wr-table relative overflow-hidden border-line-strong px-5 py-5 sm:px-7"
      style={chapterVars("intro")}
    >
      <div aria-hidden className="wr-grain pointer-events-none absolute inset-0" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span className="font-headline text-5xl font-bold leading-none text-fg-strong">
            {latest.year}
          </span>
          <div>
            <div className="text-xs font-semibold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)]">
              Board Games Wrapped
            </div>
            <div className="font-headline text-xl text-fg-strong">
              {latest.finished ? "Your year at the table" : "Your year at the table is ready"}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            shape="pill"
            onClick={() => navigate(`/wrapped/${latest.year}`)}
          >
            {latest.finished ? "Watch again" : "Watch it"}
          </Button>
          <Button
            variant="ghost"
            shape="pill"
            onClick={() => navigate(`/wrapped/${latest.year}/group`)}
          >
            The group's year
          </Button>
        </div>
      </div>
    </Surface>
  );
}
