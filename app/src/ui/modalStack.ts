// The modal layers open on the page (dialogs, the picture viewer), the
// last one on top. Only the top one hears the keyboard: Escape closes it
// alone, and Tab walks its controls without leaving it (spec 15.3). The
// page behind is not made inert: the notices (toast.tsx) stay usable, and
// a layer that closed out of order could leave the page dead for good.

import type { RefObject } from "react";

export interface ModalLayer {
  /** The layer's own child of the body: its backdrop. */
  node: HTMLElement;
  /** What takes the keyboard when nothing inside asks for it. */
  panel: HTMLElement;
  /** The owner's latest `onClose`, read when Escape is pressed. */
  close: RefObject<() => void>;
  /** The last thing inside that had the keyboard. */
  last: HTMLElement | null;
  /** Where the keyboard goes back once it closes. */
  back: Element | null;
}

const layers: ModalLayer[] = [];

/**
 * The `back` of the layer that closed last, until its own return has run
 * (useModal.ts): a layer put in its place in the same commit was opened
 * from a button that went with the first, and returns where it would have.
 */
let handedOver: Element | null = null;

export function handedBack(): Element | null {
  return handedOver;
}

/** Forgets `back` once its layer gave the keyboard back. */
export function dropHandOver(back: Element | null): void {
  if (handedOver === back) {
    handedOver = null;
  }
}

/** Whether a dialog is open, so the app's shortcuts wait for it to close. */
export function modalOpen(): boolean {
  return layers.length > 0;
}

export function topLayer(): ModalLayer | undefined {
  return layers.at(-1);
}

export function pushLayer(layer: ModalLayer): void {
  if (layers.length === 0) {
    window.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocusIn);
  }
  layers.push(layer);
}

export function removeLayer(layer: ModalLayer): void {
  const at = layers.indexOf(layer);
  if (at >= 0) {
    layers.splice(at, 1);
  }
  handedOver = layer.back;
  if (layers.length === 0) {
    window.removeEventListener("keydown", onKey);
    document.removeEventListener("focusin", onFocusIn);
  }
}

/**
 * Whether `target` may have the keyboard while `layer` is on top: inside
 * it, or in something put on the page after it (a right-click menu over
 * it, the fading copy of a dialog that closed).
 */
export function allowedIn(layer: ModalLayer, target: Node): boolean {
  if (layer.node.contains(target)) {
    return true;
  }
  let child: Node | null = target;
  while (child && child.parentNode !== document.body) {
    child = child.parentNode;
  }
  return (
    child !== null &&
    (layer.node.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}

/** Where the keyboard goes back to inside `layer`. */
export function resumeIn(layer: ModalLayer): void {
  const last = layer.last;
  (last?.isConnected && layer.node.contains(last) ? last : layer.panel).focus();
}

const FOCUSABLE =
  'a[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable="true"], [tabindex]';

/** The controls inside `root` that Tab stops on, in page order. */
export function tabbables(root: HTMLElement): HTMLElement[] {
  const found = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !(element as HTMLButtonElement).disabled &&
      !(element instanceof HTMLInputElement && element.type === "hidden") &&
      !element.closest("[hidden], [inert]") &&
      !folded(element) &&
      // Hidden by its style, `visibility: hidden` too; jsdom has no layout to ask.
      (typeof element.checkVisibility !== "function" ||
        element.checkVisibility({ visibilityProperty: true })),
  );
  // A set of radio buttons is one stop: the chosen one, or its first.
  return found.filter((element) => {
    if (!(element instanceof HTMLInputElement && element.type === "radio" && element.name)) {
      return true;
    }
    const group = found.filter(
      (other) =>
        other instanceof HTMLInputElement && other.type === "radio" && other.name === element.name,
    ) as HTMLInputElement[];
    const stop = group.find((radio) => radio.checked) ?? group[0];
    return stop === element;
  });
}

/** Inside a closed `<details>`, past its summary. */
function folded(element: HTMLElement): boolean {
  const closed = element.closest("details:not([open])");
  return closed !== null && !(element.tagName === "SUMMARY" && element.parentElement === closed);
}

function onKey(event: KeyboardEvent): void {
  const top = topLayer();
  // Handled already: a menu or a list inside closed itself on this Escape.
  if (!top || event.defaultPrevented || event.isComposing) {
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    top.close.current();
  } else if (event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey) {
    keepTab(event, top);
  }
}

/** Wraps Tab from the last control to the first, and Shift+Tab back. */
function keepTab(event: KeyboardEvent, top: ModalLayer): void {
  const stops = tabbables(top.node);
  const active = document.activeElement;
  if (stops.length === 0) {
    event.preventDefault();
    top.panel.focus();
    return;
  }
  const first = stops[0] as HTMLElement;
  const last = stops.at(-1) as HTMLElement;
  const away =
    !(active instanceof HTMLElement) ||
    !top.node.contains(active) ||
    active === top.panel ||
    active === top.node;
  if (event.shiftKey && (away || active === first)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (away || active === last)) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Brings the keyboard back when it lands behind the top layer, as when a
 * list that closes on Tab lets it go past the last control.
 */
function onFocusIn(event: FocusEvent): void {
  const top = topLayer();
  const target = event.target;
  if (!top || !(target instanceof Node)) {
    return;
  }
  if (top.node.contains(target)) {
    top.last = target instanceof HTMLElement ? target : top.last;
  } else if (!allowedIn(top, target)) {
    resumeIn(top);
  }
}
