// An image cropped to its frame around a known subject: it measures its own
// box (any shape, any screen) and the picture's shape, and positions the
// crop with `focusPosition`, so the subject is never cut off by a guess.

import { useLayoutEffect, useRef, useState } from "react";
import { focusPosition, type Subject } from "./wrapped-art.ts";

export function FocusImg({
  src,
  subject,
  className,
}: {
  src: string;
  /** What of the image to keep in view (see `focusPosition`). */
  subject: Subject;
  className?: string;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [shape, setShape] = useState<{ box: number; image: number } | null>(null);
  useLayoutEffect(() => {
    const img = ref.current;
    if (!img) return;
    const measure = () => {
      if (!img.clientHeight || !img.naturalHeight) return;
      setShape({
        box: img.clientWidth / img.clientHeight,
        image: img.naturalWidth / img.naturalHeight,
      });
    };
    measure();
    img.addEventListener("load", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(img);
    return () => {
      img.removeEventListener("load", measure);
      observer.disconnect();
    };
  }, []);
  const position = shape
    ? focusPosition(subject, shape.image, shape.box)
    : `50% ${((subject.core[0] + subject.core[1]) / 2) * 100}%`;
  return (
    <img
      ref={ref}
      src={src}
      alt=""
      draggable={false}
      className={`object-cover ${className ?? ""}`}
      style={{ objectPosition: position }}
    />
  );
}
