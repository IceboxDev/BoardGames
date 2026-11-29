// A member's own Wrapped, loaded and played: the story from the server, the
// resume point, and every slide change reported back (debounced — only the
// furthest slide matters). Used by the greeting and by /wrapped/:year.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { ApiError } from "../../lib/api-fetch.ts";
import { reportPageView } from "../../lib/page-views.ts";
import { qk } from "../../lib/query-keys.ts";
import { fetchWrappedStory, saveWrappedProgress } from "../../lib/wrapped.ts";
import { Button } from "../ui/Button.tsx";
import { Spinner } from "../ui/Spinner.tsx";
import { StoryPlayer } from "./StoryPlayer.tsx";
import { groupOnly } from "./story-parts.ts";

const SAVE_EVERY_MS = 1500;

export function WrappedExperience({
  year,
  onClose,
  group = false,
}: {
  year: number;
  onClose: () => void;
  /** Play the group chapter only. */
  group?: boolean;
}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: qk.wrappedStory(year),
    queryFn: ({ signal }) => fetchWrappedStory(year, signal),
    staleTime: Number.POSITIVE_INFINITY,
  });

  useEffect(() => {
    reportPageView(group ? "wrapped-group" : "wrapped", String(year));
  }, [group, year]);

  // Only the furthest slide is worth saving: opening (marks it seen) and
  // finishing are saved at once, the steps between at most every 1.5 s.
  const furthest = useRef(0);
  const finished = useRef(false);
  const opened = useRef(false);
  const timer = useRef<number | null>(null);
  const flush = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    void saveWrappedProgress(year, {
      slide: furthest.current,
      ...(finished.current ? { finished: true } : {}),
    });
  }, [year]);
  useEffect(
    () => () => {
      if (timer.current !== null) flush();
      void queryClient.invalidateQueries({ queryKey: qk.wrappedIndex() });
      void queryClient.invalidateQueries({ queryKey: qk.wrappedStory(year) });
      void queryClient.invalidateQueries({ queryKey: qk.greetings() });
    },
    [flush, queryClient, year],
  );

  const onProgress = useCallback(
    (slide: number, last: boolean) => {
      if (group) return;
      const advanced = slide > furthest.current;
      furthest.current = Math.max(furthest.current, slide);
      if (!opened.current || (last && !finished.current)) {
        opened.current = true;
        if (last) finished.current = true;
        flush();
      } else if (advanced && timer.current === null) {
        timer.current = window.setTimeout(flush, SAVE_EVERY_MS);
      }
    },
    [flush, group],
  );

  if (query.isPending) {
    return (
      <div className="fixed inset-0 z-takeover flex items-center justify-center bg-surface-950">
        <Spinner />
      </div>
    );
  }
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="fixed inset-0 z-takeover flex flex-col items-center justify-center gap-4 bg-surface-950 px-6 text-center">
        <p className="text-lg text-fg-primary">
          {missing ? `There's no Wrapped for you in ${year}.` : "Your Wrapped couldn't be loaded."}
        </p>
        <div className="flex gap-2">
          {!missing && (
            <Button variant="primary" onClick={() => void query.refetch()}>
              Try again
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  const { story, lastSlide, finished: done } = query.data;
  const played = group ? groupOnly(story) : story;
  return (
    <StoryPlayer
      story={played}
      // A finished story starts over; an unfinished one picks up where it was left.
      startAt={group || done ? 0 : lastSlide}
      onClose={onClose}
      onProgress={onProgress}
      onShared={() => void saveWrappedProgress(year, { slide: furthest.current, shared: true })}
    />
  );
}
