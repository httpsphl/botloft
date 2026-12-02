// Whether the owner last used the keys or the pointer (spec 15.3), on the
// page's root as `data-input`: a tab switched with the arrow keys swaps at
// once, one clicked fades in (motion-life.css).

export function watchInput(): void {
  const root = document.documentElement;
  window.addEventListener(
    "keydown",
    () => {
      root.dataset.input = "keys";
    },
    true,
  );
  window.addEventListener(
    "pointerdown",
    () => {
      root.dataset.input = "pointer";
    },
    true,
  );
}
