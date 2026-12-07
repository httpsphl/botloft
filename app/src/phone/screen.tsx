// The frame every phone screen sits in, and the little things they share.

/** Safari on an iPhone gives notices only to a page on the Home Screen. */
export function needsHomeScreen(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone && !window.matchMedia?.("(display-mode: standalone)").matches;
}

/** `tabs`: the tabs run along the bottom, so the page leaves room for them. */
export function Shell({ children, tabs = false }: { children: React.ReactNode; tabs?: boolean }) {
  return (
    <main
      className={`mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 pt-[max(1rem,env(safe-area-inset-top))] ${tabs ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))]" : "pb-[max(2rem,env(safe-area-inset-bottom))]"}`}
    >
      {children}
    </main>
  );
}

/** The app's icon in the middle, as index.html shows it while the page starts. */
export function Splash() {
  return (
    <div className="phone-splash" aria-hidden>
      <img src="/m/icon-192.png" alt="" width={72} height={72} />
    </div>
  );
}
