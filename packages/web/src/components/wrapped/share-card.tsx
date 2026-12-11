// The saved image: the closing card itself (`BoxCoverCard`, the one on
// screen) captured as a PNG on a thin margin of the table's felt, 1080 wide
// and as tall as the card. One card for the screen and the image, so
// they can never drift apart.

import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { ShareFrame } from "./ShareFrame.tsx";

type Summary = Extract<WrappedSlide, { kind: "summary" }>;

/** The image's width in px. */
const IMAGE_W = 1080;

/** The closing card as a PNG, exactly as it is drawn on screen. */
export async function shareCardBlob(story: WrappedStory, slide: Summary): Promise<Blob> {
  const host = document.createElement("div");
  // In the viewport (so nothing lazy waits for a scroll), but never seen.
  host.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none;";
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<ShareFrame story={story} slide={slide} />));
    const frame = host.firstElementChild;
    if (!(frame instanceof HTMLElement)) throw new Error("The share frame did not render");
    await Promise.all([
      document.fonts.ready,
      ...Array.from(frame.querySelectorAll("img"), (img) => img.decode().catch(() => undefined)),
    ]);
    const { domToBlob } = await import("modern-screenshot");
    const blob = await domToBlob(frame, {
      scale: IMAGE_W / frame.offsetWidth,
      type: "image/png",
    });
    if (!blob) throw new Error("The card could not be captured");
    return blob;
  } finally {
    root.unmount();
    host.remove();
  }
}

export function downloadShareCard(blob: Blob, year: number): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `board-games-wrapped-${year}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Whether this browser can hand a PNG to the system share sheet. */
export function shareSupported(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  try {
    const probe = new File([new Uint8Array(1)], "probe.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}
