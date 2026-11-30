import { type MouseEvent, type PointerEvent, useCallback, useEffect, useRef } from "react";

/** First repeat after this long held, then one every `REPEAT_MS`. */
export const HOLD_DELAY_MS = 380;
export const REPEAT_MS = 125;
/** Held this long, the button jumps to the end in its direction. */
export const HOLD_JUMP_MS = 1600;

/**
 * A step button you can hold: a press steps once, holding repeats ~8 a
 * second, and holding on past `HOLD_JUMP_MS` jumps to the end (`onJump`).
 * Keyboard presses (Enter / Space, a click with `detail === 0`) step once.
 */
export function useHoldRepeat(
  onFire: () => void,
  onJump?: () => void,
): {
  onPointerDown: (e: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: () => void;
  onPointerLeave: () => void;
  onPointerCancel: () => void;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  onContextMenu: (e: MouseEvent<HTMLButtonElement>) => void;
} {
  const fire = useRef(onFire);
  const jump = useRef(onJump);
  fire.current = onFire;
  jump.current = onJump;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const repeat = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = useCallback(() => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
    if (repeat.current !== null) clearInterval(repeat.current);
    repeat.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      stop();
      fire.current();
      timers.current.push(
        setTimeout(() => {
          repeat.current = setInterval(() => fire.current(), REPEAT_MS);
        }, HOLD_DELAY_MS),
      );
      if (jump.current) {
        timers.current.push(
          setTimeout(() => {
            stop();
            jump.current?.();
          }, HOLD_JUMP_MS),
        );
      }
    },
    [stop],
  );

  return {
    onPointerDown,
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    // Pointer presses already fired on pointerdown; only a keyboard "click"
    // (detail 0) steps here.
    onClick: (e) => {
      if (e.detail === 0) fire.current();
    },
    // A long press must not open the phone's context menu.
    onContextMenu: (e) => e.preventDefault(),
  };
}
