// The screen that says what an update brought (spec 15.8). The news
// themselves are in `releases.ts`.

export const whatsNew = {
  title: "What's new in Botloft",
  /** The button in Settings > About, and what the search finds it by. */
  open: "See what's new",
  version: (version: string) => `Version ${version}`,
  earlier: "Earlier versions",
  showMe: "Show me",
  /** `about` is what the button shows, for who hears it without the row. */
  showMeLabel: (about: string) => `Show me: ${about}`,
  done: "Got it",
  /** In the dialog that updates, before the list. */
  brings: "What it brings:",
};
