// A menu that opens upward from a button inside a scrolling box (a dialog's
// body) can have its top cut off by that box. This scrolls only that box,
// just enough to show the menu whole: `scrollIntoView` would move the
// window's own layout too.

/** Room left between the menu and the box's top edge, in CSS pixels. */
const MARGIN_PX = 8;

function scroller(from: HTMLElement): HTMLElement | null {
  for (let box = from.parentElement; box; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box);
    if (overflowY === "auto" || overflowY === "scroll") {
      return box;
    }
  }
  return null;
}

/**
 * Shows the whole of `menu`, which opens upward, once its opening animation
 * has ended (until then its scale makes it look shorter than it is).
 */
export function revealAbove(menu: HTMLElement) {
  const box = scroller(menu);
  if (!box) {
    return;
  }
  const show = () => {
    if (!menu.isConnected) {
      return;
    }
    const outer = box.getBoundingClientRect();
    // The page's zoom: the box's measures on screen against its own.
    const zoom = box.offsetHeight > 0 ? outer.height / box.offsetHeight : 1;
    const room = (menu.getBoundingClientRect().top - outer.top) / zoom - MARGIN_PX;
    if (room < 0) {
      box.scrollTop += room;
    }
  };
  const opening = menu.getAnimations?.() ?? [];
  if (opening.length === 0) {
    show();
    return;
  }
  // A menu closed before its animation ended has nothing left to show.
  Promise.all(opening.map((animation) => animation.finished)).then(show, () => undefined);
}
