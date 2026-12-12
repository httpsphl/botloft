// After a part of the screen broke, the element that had the keyboard is
// gone with it and the focus falls back to the page. A fallback picks it
// up on its first button, the way back; when something else holds the
// keyboard, it stays there.

import { type RefObject, useEffect, useRef } from "react";

/** Put the returned ref on the fallback's block; its first button takes the lost focus. */
export function useTakeFocus<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) {
      ref.current?.querySelector<HTMLElement>("button")?.focus();
    }
  }, []);
  return ref;
}
