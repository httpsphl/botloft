// A bot's screen: its states, header and actions, the create and edit
// dialog and the details panel. Names, roles and instructions are the
// owner's own text and are never translated.

export const bots = {
  /** One entry per bot state, keyed like the protocol's `BotState`. */
  states: {
    offline: { label: "Offline", hint: "Not running." },
    launching: { label: "Starting", hint: "The agent is starting." },
    idle: { label: "Idle", hint: "Ready for work." },
    sleeping: {
      label: "Sleeping",
      hint: "Uses no memory and wakes by itself when a message, a routine or a signal comes. The first reply takes a few seconds more.",
    },
    busy: { label: "Working", hint: "Working on something." },
    needs_approval: {
      label: "Needs approval",
      hint: "Waiting for you to allow or deny a tool in its chat.",
    },
    rate_limited: {
      label: "Usage limit",
      hint: "The plan this agent runs on hit its usage limit; messages wait until it resets.",
    },
    auth_error: {
      label: "Sign-in needed",
      hint: "The AI this agent runs on is not signed in, or the account can't be used. Sign in and the agent starts again by itself. Already signed in? Check your plan, then restart the agent.",
    },
    backoff: {
      label: "Restarting",
      hint: "It stopped unexpectedly; Botloft starts it again shortly.",
    },
    archived: { label: "Archived", hint: "Archived." },
    /** Paused (the bot or its crew) and not running. */
    paused: { label: "Paused", hint: "Paused; resume to start it." },
  },
  chief: {
    badge: "Chief",
    hint: (crew: string) => `Leads ${crew}: plans the work and suggests new agents`,
  },
  header: {
    noRole: "No role",
    pause: "Pause",
    resume: "Resume",
    restart: "Restart",
    panels: "Panels",
    /** The button's name while a panel is open beside the chat. */
    panelsOpen: (panel: string) => `Panels, showing ${panel}`,
    closePanel: "Close the panel",
    /** What a panel has for the owner, under the agent's name (spec 15.1). */
    signal: {
      help: "Needs you in the browser",
      drawing: "Drawing a screen",
      browsing: "Using the browser",
      /** Beside the panel's name, in the list of panels. */
      note: { help: "needs you", drawing: "drawing now", browsing: "in use" },
    },
    more: "More agent actions",
    menuOf: (name: string) => `Actions for ${name}`,
    edit: "Edit",
    restartFresh: "Restart with a new conversation",
    openFolder: "Open folder",
    makeChief: "Make crew chief",
    stopChief: "Stop being chief",
    markUnread: "Mark as unread",
    /** Over the switch for all in Settings > Notifications (spec 15.1). */
    doneOn: (bot: string) => `Tell me when ${bot} finishes`,
    doneOff: (bot: string) => `Don't tell me when ${bot} finishes`,
    markRead: "Mark as read",
    archive: "Archive agent",
    delete: "Delete agent",
    failed: {
      pause: "Could not pause the agent",
      resume: "Could not resume the agent",
      restart: "Could not restart the agent",
      openFolder: "Could not open the folder",
      chief: "Could not change the chief",
      archive: "Could not archive the agent",
      delete: "Could not delete the agent",
    },
    fresh: {
      title: "Start a new conversation?",
      confirm: "Restart",
      body: (name: string) =>
        `${name} restarts without its current conversation. Its folder and its CLAUDE.md stay as they are.`,
    },
    archiveConfirm: {
      title: (name: string) => `Archive ${name}?`,
      confirm: "Archive agent",
      body: "The agent stops and leaves the crew. Messages still waiting for it are not delivered.",
    },
    deleteConfirm: {
      title: (name: string) => `Delete ${name}?`,
      confirm: "Delete agent",
      /** `running` is false for an archived bot, which stopped long ago. */
      removed: (name: string, running: boolean) =>
        `${name} ${running ? "stops now and leaves" : "leaves"} Botloft for good, with its conversation, its routines and the tasks it was part of. This can't be undone.`,
      chief: (crew: string) => `${crew} will be left without a chief.`,
      kept: (name: string) => `${name}'s folder stays on your computer, with everything in it:`,
      recycle: "Move this folder to the Recycle Bin",
      recycled: (name: string) =>
        `${name}'s folder goes to the Recycle Bin, where you can still get it back:`,
    },
  },
  dialog: {
    newTitle: "New agent",
    editTitle: (name: string) => `Edit ${name}`,
    create: "Create agent",
    save: "Save",
    name: "Name",
    namePlaceholder: "Reviewer",
    nameHint: "Other agents reach it by the handle made from this name.",
    role: "Role",
    rolePlaceholder: "Reviews pull requests before they merge",
    instructions: "Instructions",
    instructionsPlaceholder: "How this agent works, what it may do on its own and when to ask.",
    instructionsHint:
      "Saved to the agent's rules now; the agent reads them the next time it starts.",
    /** The crew's new chief, made from its menu (spec 10.2). */
    newChief: {
      title: "New chief",
      instructionsPlaceholder:
        "What the crew is for: the chief reads this, plans the work and hands it out.",
      replaces: (name: string) => `${name} stops being the chief and stays in the crew.`,
    },
    planFirst: {
      title: "Show the plan before long tasks",
      hint: (bot: string) =>
        `${bot} says what it will do before long work and waits 20 seconds, so you can change or cancel it.`,
    },
    fullAccess: {
      title: "Run any command without asking",
      off: "Off: it asks you before it runs a command that is not on the list below.",
      on: "On: it runs any command without asking you, and a command can read or change anything you can. Only for an agent you trust.",
    },
    commands: {
      title: "Commands it runs without asking",
      placeholder: "git status\nnpm test",
      hint: "One command per line; it runs these and anything that starts with them without asking you. For everything else it asks you first. A single * lets it run anything. The agent restarts to use the list.",
    },
    agent: {
      title: "Runs on",
      /** The engines in a sentence. */
      engine: { claude: "Claude Code", agy: "Antigravity", codex: "Codex" },
      names: {
        claude: "Claude Code",
        agy: "Antigravity (experimental)",
        codex: "Codex",
      },
      experimental:
        "Experimental. This agent asks you before it changes a file or runs a command, like Claude Code.",
      experimentalCodex:
        "Experimental. This agent asks you before it changes a file or runs a command, like Claude Code. It can still read any file.",
      /** Changing an agent's engine (spec 30.5). */
      changes: (name: string) =>
        `${name} keeps its memory, chat and routines. The next message in each conversation takes the last ones along, so ${name} goes on from there and searches the chat for what came before.`,
      /** Whose the other engine is: the talk goes there (spec 30.5). */
      goesTo: (company: string) =>
        `Those messages go to ${company}, and from now on what it uses comes out of your plan there.`,
      working: (name: string) => `${name} is working. You can change this when it is done.`,
    },
    color: "Color",
    swatch: (color: string) => `Color ${color}`,
    spark: "Botloft's spark",
    sparkNote: "Botloft's own toy: it has no shape or accessories to choose.",
    logoColors: "The crew's logo colors",
    colorUnset: "Left unset, the agent gets the crew's next color.",
    custom: "Pick any color",
    picker: {
      area: "Saturation and brightness",
      areaValue: (saturation: string, brightness: string) =>
        `Saturation ${saturation}, brightness ${brightness}`,
      hue: "Hue",
      hex: "Hex",
      channels: { r: "R", g: "G", b: "B" },
    },
  },
  notices: {
    programStuck: (name: string) => `${name} is not working on this computer`,
    engineSignedOut: (engine: string) =>
      `${engine} is not signed in to your account. Sign in and the agent starts again by itself.`,
    crewPaused: (crew: string) => `${crew} is paused`,
    crewPausedBody: "Its agents stay stopped until you resume the crew.",
    /** An agent whose engine is not Claude Code and has no sign-in. */
    /** In `auth_error` with a key in the environment (spec 7.4). */
    apiKey: "A key saved in Windows is in the way",
    apiKeyBody:
      "Your agents use ANTHROPIC_API_KEY, saved in the Windows environment variables, instead of your Claude account, and it does not work. Remove it (or fix it), then restart the agent.",
  },
  details: {
    title: (name: string) => `About ${name}`,
    heading: "Details",
    edit: (name: string) => `Edit ${name}`,
    about: "About",
    engine: "Runs on",
    model: "Model",
    showAll: "Show all",
    showLess: "Show less",
    write: "Write instructions",
    shortcuts: {
      title: "Set in Settings",
      desktop: "Your desktop",
      desktopCount: (count: number) =>
        count === 0 ? "No apps yet" : count === 1 ? "1 app" : `${count} apps`,
      chromeOn: "Can use it",
      chromeOff: "Not given",
      keys: "Keys",
      keysCount: (count: number) =>
        count === 0 ? "None yet" : count === 1 ? "1 key" : `${count} keys`,
      tools: "Tools",
      skills: "Skills",
      none: "None yet",
    },
    close: "Close details",
    noRole: "No role yet.",
    folder: "Folder",
    process: "Process",
    notStarted: "not started",
    generation: (generation: number) => `generation ${generation}`,
    instructions: "Instructions",
    noInstructions: "None yet.",
    always: "Allowed without asking",
    alwaysFailed: "Could not load what it may do without asking",
    alwaysNone: (bot: string) =>
      `Nothing yet. When ${bot} asks for something, "Always allow" puts it here.`,
    alwaysRemove: (what: string) => `Ask again: ${what}`,
    alwaysRemoveFailed: "Could not remove it",
    crews: "Other crews",
    crewsFailed: "Could not load the other crews it may reach",
    crewsNone: (bot: string) =>
      `${bot} reaches only its own crew. When it asks for another one, "Always" puts it here.`,
    crewsWhole: (crew: string) => `The whole crew ${crew}`,
    crewsBot: (bot: string, crew: string) => `${bot}, of the crew ${crew}`,
    crewsRemove: (what: string) => `Take back: ${what}`,
    crewsRemoveFailed: "Could not take it back",
    crewsKinds: { talk: "talk", read: "read files", edit: "edit files" },
  },
  wear: {
    title: "Accessories",
    sameAsCrew: "The crew's",
    own: "Its own",
    hat: "Hat",
    hats: { none: "None", beret: "Beret", beanie: "Beanie", party: "Party hat" },
    glasses: "Glasses",
    glassesKinds: { none: "None", round: "Round", square: "Square", shades: "Shades" },
    headphones: "Headphones",
    off: "Off",
    on: "On",
    chiefCrown: "As the crew's chief, it wears the crown.",
    crewTitle: "The crew's accessories",
    crewHint:
      "Every agent of the crew wears them, unless it has its own. The chief wears the crown.",
    shape: "Shape",
    shapes: {
      flame: "Flame",
      circle: "Circle",
      clover: "Clover",
      flower: "Flower",
      star: "Star",
      ghost: "Ghost",
      square: "Square",
      drop: "Drop",
      cloud: "Cloud",
      pill: "Pill",
      hexagon: "Hexagon",
      triangle: "Triangle",
      blob: "Blob",
      cat: "Cat",
      pebble: "Pebble",
      puddle: "Puddle",
    },
    shapeNote: "An agent a chief or the Maker creates gets the shape of its work.",
    chiefStar: "As the crew's chief, it is the star.",
  },
};
