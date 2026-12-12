// What the phone's page shows when it broke while drawn (spec 28.7): one
// line and a way to load it again. Nothing of the page's own pieces, since
// any of them may be what broke.

import { useT } from "../i18n";
import { page } from "../ui/crash";

export function Crashed() {
  const t = useT().phone.crash;
  return (
    <main
      role="alert"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 text-center"
    >
      <p className="font-semibold text-lg">{t.title}</p>
      <p className="text-ink-soft">{t.body}</p>
      <button
        type="button"
        onClick={() => page.reload()}
        className="mt-2 h-11 rounded-xl bg-ink px-5 font-medium text-canvas"
      >
        {t.reload}
      </button>
    </main>
  );
}
