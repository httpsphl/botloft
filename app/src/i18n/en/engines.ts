// The engines agents run on (spec 30.6): which are on, what was found of
// each, and the help to install one and sign in to it.

export const engines = {
  title: "What your agents run on",
  intro:
    "Turn on the ones you use. Each works with your own account there, and a crew can mix them.",
  maker: {
    claude: "From Anthropic",
    agy: "From Google",
    codex: "From OpenAI",
  },
  trial: "In testing",
  codexReads: "An agent on Codex can read any file on this computer.",
  lastOne: "At least one stays on.",
  stuck: (name: string) => `The agents on ${name} wait until this is solved.`,
  /** What a card says it found. */
  stage: {
    looking: "Looking for it on this computer…",
    missing: "Not found on this computer.",
    missingThere: "Not found on the computer where Botloft runs.",
    broken: "Found, but it did not open.",
    old: (version: string, needs: string) =>
      `Version ${version} is too old: Botloft needs ${needs} or later.`,
    signedOut: (version: string) => `Installed, version ${version}. You still have to sign in.`,
    found: "Installed on this computer.",
    foundVersion: (version: string) => `Installed, version ${version}.`,
    ready: (version: string) => `Ready: version ${version}, signed in.`,
  },
  setup: {
    install: (name: string) => `Install ${name}`,
    installing: "Installing…",
    installingNote: "A window opened with the installer. Leave it open; it closes when it is done.",
    installFailed: "The install didn't finish",
    installFailedBody: "Try again. If it fails again, the guide shows how to install it by hand.",
    update: (name: string) => `Update ${name}`,
    updating: "Updating…",
    updatingNote: "A window opened with the update. Leave it open; it closes when it is done.",
    updateFailed: "The update didn't finish",
    updateFailedBody: "Try again. If it fails again, install it again from the guide.",
    signIn: (name: string) => `Sign in to ${name}`,
    signingIn: "Waiting for you to sign in…",
    signingInNote: (name: string) =>
      `A window opened with ${name}'s sign-in. Finish it in your browser; Botloft continues by itself.`,
    signInFailed: "The sign-in didn't finish",
    signInFailedBody: "Try again, and finish the sign-in in the browser before closing its window.",
    guide: "Install it by hand",
    openFailed: "Could not open the link",
    lookAgain: "Look again",
    lookFailed: "Could not look again",
    inTerminal: "In the terminal of the computer where Botloft runs, run:",
  },
  /** What an engine is called where someone signs in to it. */
  account: { claude: "Claude", agy: "Antigravity", codex: "Codex" },
  more: "More options",
  elsewhere: "It is installed somewhere else",
  path: (name: string) => `Where ${name} is`,
  pathPlaceholder: "Full path to the program",
  pathSave: "Save",
  pathForget: "Look for it in the usual places",
  pathFailed: "Could not save the path",
  pathFound: (path: string) => `Found at ${path}`,
  pathHint:
    "Leave it alone if it was found. If you installed it with a manager like mise or npm, paste the full path of its program.",
  /** Turning off one that agents run on. */
  off: {
    title: (name: string) => `Turn off ${name}?`,
    body: (count: number, name: string) =>
      count === 1 ? `One agent runs on ${name}:` : `${count} agents run on ${name}:`,
    others: (count: number) => (count === 1 ? "and one more" : `and ${count} more`),
    question: "What happens to them",
    move: (name: string) => `Move to ${name}`,
    keep: "Leave them as they are",
    moveNote: (name: string) =>
      `They keep their memory, chat and routines, and go on with the last messages of each conversation on ${name}. Whoever is working now stays, and you can move it later in Edit.`,
    keepNote: (name: string) => `They go on working on ${name}. Only new agents can't choose it.`,
    notReady: (name: string) => `${name} is not ready on this computer yet.`,
    confirm: "Turn off",
    moved: (count: number, name: string) =>
      count === 1 ? `One agent moved to ${name}.` : `${count} agents moved to ${name}.`,
    stayed: (names: string, name: string) => `Still on ${name}: ${names}`,
  },
  marks: {
    title: "Names and logos",
    body: "Claude is from Anthropic, Antigravity is from Google, and Codex is from OpenAI. Their names and logos belong to them and are here only to show what each agent runs on. Botloft is not made, sponsored or endorsed by any of them.",
    contact:
      "Do you speak for one of these companies and want a name or logo changed or removed? Write to us and we will do it.",
    write: "Write about a name or logo",
  },
};
