/**
 * The trainer opening, in the view row: one status line at its right
 * ("Downloading your White tree · 2.1 of 7.3 MB · about 3 s") and a 2 px bar
 * along its foot. Both sit in space the row always has, so nothing moves
 * when the Home arrives. A failed download says so and offers Try again.
 * On the board only the bar shows: its row keeps the board's tools.
 */
import { useRef } from "react";
import { Button } from "../../../../components/ui";
import { cn } from "../../../../lib/cn";
import type { LoadStatus } from "./load-status";

export function LoadLine({
  status,
  onRetry,
  barOnly = false,
}: {
  status: LoadStatus;
  onRetry: () => void;
  /** Just the bar (the board's row has its own tools on the right). */
  barOnly?: boolean;
}) {
  // The bar never runs backwards (a colour switch or a retry restarts a stage).
  const furthest = useRef(0);
  furthest.current = Math.max(furthest.current, status.fraction);
  return (
    <>
      <div
        className={cn(
          "flex min-w-0 items-center gap-2 text-sm",
          barOnly && !status.failed && "hidden",
        )}
      >
        <p
          className={cn(
            "m-0 min-w-0 truncate tabular-nums",
            status.failed ? "text-amber-300" : "text-fg-secondary",
          )}
        >
          <span role="status" className="sr-only">
            {status.line}
          </span>
          <span aria-hidden="true" className="sm:hidden">
            {status.short}
          </span>
          <span aria-hidden="true" className="hidden sm:inline">
            {status.line}
            {status.detail && <span className="text-fg-muted"> · {status.detail}</span>}
          </span>
        </p>
        {status.failed && (
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0 whitespace-nowrap"
            onClick={onRetry}
          >
            Try again
          </Button>
        )}
      </div>
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-fill">
        <div
          className={cn(
            "h-full transition-[width] duration-200 ease-linear motion-reduce:transition-none",
            status.failed ? "bg-amber-400" : "bg-accent-400",
          )}
          style={{ width: `${Math.round(furthest.current * 100)}%` }}
        />
      </div>
    </>
  );
}
