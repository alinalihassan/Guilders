import { type PointerEvent, useRef } from "react";

const HOLD_MS = 420;
/** How far a finger may drift before it counts as scrolling. */
const SLOP = 8;

/** Pressing and holding with a finger, the way phones select things in a list. */
export function useHold(onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const touch = useRef(false);
  const held = useRef(false);
  const stop = () => clearTimeout(timer.current);

  const handlers = {
    onPointerDown: (event: PointerEvent) => {
      held.current = false;
      touch.current = event.pointerType === "touch";
      if (!touch.current) return;
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = setTimeout(() => {
        held.current = true;
        navigator.vibrate?.(10);
        onHold();
      }, HOLD_MS);
    },
    onPointerMove: (event: PointerEvent) => {
      const { x, y } = start.current;
      if (Math.hypot(event.clientX - x, event.clientY - y) > SLOP) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onContextMenu: (event: { preventDefault: () => void }) => {
      if (touch.current) event.preventDefault();
    },
  };
  return {
    handlers,
    isTouch: () => touch.current,
    /** Letting go after holding also counts as a click, which should do nothing. */
    wasHeld: () => held.current,
  };
}
