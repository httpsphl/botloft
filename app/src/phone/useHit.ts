// A chat opened at a search's hit (spec 28.18): once its items come, the hit
// is scrolled into view and marked a moment, and the end is no longer
// followed. A hit too far back for the phone is said instead.

import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Convo } from "./chatState";

/** How long the hit stays marked. */
export const HIT_MARK_MS = 2500;

export function useHit(
  convo: Convo | null,
  atEnd: RefObject<boolean>,
): {
  /** The hit's item, wrapped so it can be scrolled to. */
  node: RefObject<HTMLDivElement | null>;
  marked: boolean;
  /** The chat opened at its end: the hit was not among its items. */
  tooFar: boolean;
} {
  const target = convo?.target;
  const loaded = convo?.loaded === true;
  const found = loaded && target !== undefined && convo.items.some((item) => item.id === target);
  const node = useRef<HTMLDivElement>(null);
  const [marked, setMarked] = useState<string | null>(null);
  const [far, setFar] = useState<string | null>(null);
  // Decided once, when the items first come: older ones loaded later do not
  // move the page.
  const decided = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (target === undefined || !loaded || decided.current === target) {
      return;
    }
    decided.current = target;
    if (!found) {
      setFar(target);
      return;
    }
    atEnd.current = false;
    node.current?.scrollIntoView?.({ block: "center" });
    setMarked(target);
  }, [target, loaded, found, atEnd]);

  useEffect(() => {
    if (marked === null) {
      return;
    }
    const timer = setTimeout(() => setMarked(null), HIT_MARK_MS);
    return () => clearTimeout(timer);
  }, [marked]);

  return {
    node,
    marked: marked !== null && marked === target,
    tooFar: far !== null && far === target,
  };
}
