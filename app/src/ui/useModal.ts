import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import {
  allowedIn,
  dropHandOver,
  handedBack,
  type ModalLayer,
  pushLayer,
  removeLayer,
  resumeIn,
  topLayer,
} from "./modalStack";

/**
 * Makes `root`, a backdrop on the body, a modal layer (modalStack.ts) while
 * it is mounted. It takes the keyboard: a field with `autoFocus` keeps it,
 * else the first `[data-autofocus]` inside, else `panel`. When it closes,
 * the keyboard goes back where it was, unless something else took it.
 */
export function useModal(
  root: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  // Read when Escape comes: an `onClose` made anew at each render must not
  // join the layer again (that is what mixed up the order of the layers).
  const close = useRef(onClose);
  close.current = onClose;
  // Taken while rendering: an `autoFocus` field inside has the keyboard by
  // the time any effect runs.
  const [opener] = useState(() => document.activeElement);

  // biome-ignore lint/correctness/useExhaustiveDependencies: joins once, for as long as it is mounted
  useLayoutEffect(() => {
    const node = root.current;
    const box = panel.current ?? node;
    if (!node || !box) {
      return;
    }
    // A menu item that opened it is gone by now; the keyboard went back to
    // what opened the menu, which is where it should return. A button of a
    // dialog this one took the place of is gone too: it returns where that
    // dialog would have. The page itself never counts.
    const back = outside(opener, node) ?? outside(document.activeElement, node) ?? handedBack();
    const layer: ModalLayer = { node, panel: box, close, last: null, back };
    pushLayer(layer);
    if (!node.contains(document.activeElement)) {
      (node.querySelector<HTMLElement>("[data-autofocus]") ?? box).focus();
    }
    if (node.contains(document.activeElement)) {
      layer.last = document.activeElement as HTMLElement;
    }
    return () => {
      removeLayer(layer);
      giveBack(node, back);
    };
  }, []);
}

/** `element`, if it is still on the page, outside `node`, and not the page itself. */
function outside(element: Element | null, node: HTMLElement): Element | null {
  return element?.isConnected && element !== document.body && !node.contains(element)
    ? element
    : null;
}

/**
 * Once `node` is out of the page (not just mounted again by React's strict
 * mode in dev), the keyboard goes back to `opener`, or into the layer now
 * on top; never when something else has taken it meanwhile.
 */
function giveBack(node: HTMLElement, opener: Element | null): void {
  queueMicrotask(() => {
    dropHandOver(opener);
    if (node.isConnected) {
      return;
    }
    const active = document.activeElement;
    if (active && active !== document.body) {
      return;
    }
    const top = topLayer();
    if (opener instanceof HTMLElement && opener.isConnected && (!top || allowedIn(top, opener))) {
      opener.focus();
    } else if (top) {
      resumeIn(top);
    }
  });
}
