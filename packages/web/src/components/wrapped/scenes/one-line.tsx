import { type ReactNode, useLayoutEffect, useRef } from "react";

/**
 * Text that always stays on one line: set at `max` px, it steps down (to no
 * less than `min`) until it fits its box. Re-measures when the box resizes and
 * once the web fonts load. Used for a member's name on the closing card.
 */
export function OneLine({
  children,
  max,
  min,
  className,
}: {
  children: ReactNode;
  max: number;
  min: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the text is what is measured.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const shrink = () => {
      let size = max;
      el.style.fontSize = `${size}px`;
      while (size > min && el.scrollWidth > el.clientWidth + 0.5) {
        size -= 0.5;
        el.style.fontSize = `${size}px`;
      }
    };
    shrink();
    let live = true;
    void document.fonts?.ready.then(() => live && shrink());
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      shrink();
    });
    observer.observe(el);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [children, max, min]);
  return (
    <div
      ref={ref}
      className={`overflow-hidden whitespace-nowrap ${className ?? ""}`}
      style={{ fontSize: max }}
    >
      {children}
    </div>
  );
}
