import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { fitScale, type Size } from "./geometry";

interface Props {
  canvas: Size;
  /**
   * `box` — fill the box the parent gives (wide screens). `width` — as wide
   * as the parent, as tall as the canvas' aspect (phones: the page scrolls).
   */
  fit?: "box" | "width";
  className?: string;
  /** Drawn in canvas coordinates. */
  children: ReactNode;
  /** Drawn in screen coordinates over the canvas (previews, popovers). */
  overlay?: ReactNode;
  testId?: string;
}

/**
 * A fixed design canvas scaled uniformly into its box, centred, so the same
 * picture reads on a phone, a laptop and a 4K monitor. jsdom reports 0×0 →
 * scale 1.
 */
export function ScaledTable({ canvas, fit = "box", className, children, overlay, testId }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = fitScale(box, canvas);
  const offset = {
    x: Math.max(0, (box.w - canvas.w * scale) / 2),
    y: Math.max(0, (box.h - canvas.h * scale) / 2),
  };
  return (
    <div
      ref={boxRef}
      data-testid={testId}
      className={cn(
        "relative overflow-hidden",
        fit === "box" ? "min-h-0 flex-1" : "w-full shrink-0",
        className,
      )}
      style={fit === "width" ? { aspectRatio: `${canvas.w} / ${canvas.h}` } : undefined}
    >
      <div
        className="absolute left-0 top-0"
        style={{
          width: canvas.w,
          height: canvas.h,
          transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          transformOrigin: "0 0",
        }}
      >
        {children}
      </div>
      {overlay}
    </div>
  );
}
