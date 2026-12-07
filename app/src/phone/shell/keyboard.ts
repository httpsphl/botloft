// The phone's keyboard. Chrome on Android shrinks the page for it (the
// `interactive-widget` in index.html), but an iPhone lays it over the page:
// there `--kb` holds how much of the page's bottom it covers, so the chat's
// box can sit above it. While a field has the focus, `data-typing` on the
// page hides the tabs, which would otherwise ride on top of the keyboard.

/** Fields that bring the keyboard up. */
const TYPES = new Set(["text", "search", "email", "url", "tel", "password", "number"]);

export function typesText(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) {
    return !target.readOnly;
  }
  if (target instanceof HTMLInputElement) {
    return !target.readOnly && TYPES.has(target.type);
  }
  return target instanceof HTMLElement && target.isContentEditable === true;
}

/** How much of the page's bottom the keyboard covers, in whole pixels. */
export function covered(innerHeight: number, view: { height: number; offsetTop: number }): number {
  return Math.max(0, Math.round(innerHeight - view.height - view.offsetTop));
}

/** Starts following the keyboard; the returned function stops it. */
export function followKeyboard(page: Window = window): () => void {
  const root = page.document.documentElement;
  const view = page.visualViewport;
  const measure = () => {
    if (!view) {
      return;
    }
    const kb = covered(page.innerHeight, view);
    root.style.setProperty("--kb", `${kb}px`);
  };
  const focused = (event: FocusEvent) => {
    if (typesText(event.target)) {
      root.dataset.typing = "";
    }
  };
  const left = (event: FocusEvent) => {
    if (!typesText(event.relatedTarget)) {
      delete root.dataset.typing;
    }
  };
  measure();
  view?.addEventListener("resize", measure);
  view?.addEventListener("scroll", measure);
  page.document.addEventListener("focusin", focused);
  page.document.addEventListener("focusout", left);
  return () => {
    view?.removeEventListener("resize", measure);
    view?.removeEventListener("scroll", measure);
    page.document.removeEventListener("focusin", focused);
    page.document.removeEventListener("focusout", left);
    root.style.removeProperty("--kb");
    delete root.dataset.typing;
  };
}
