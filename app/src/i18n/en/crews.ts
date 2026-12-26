// Crews: the sidebar with its conversation list, a crew's page, creating
// and renaming a crew, and the tasks its bots give each other.

export const crews = {
  newCrew: "New crew",
  newBot: "New agent",
  /** The crew menu's item that opens the crew's name, color and logo. */
  edit: "Edit crew",
  save: "Save",
  /** The crew's automatic mode (spec 7.4): a switch in the new-crew form and in the crew's header. */
  autoMode: {
    label: "Automatic mode",
    short: "Automatic",
    hint: "Every agent in this crew works without asking at each step, including the ones you add later. Anything risky still comes to you.",
    failed: "Could not change the automatic mode",
  },
  paused: "Paused",
  sidebar: {
    /** The right-click menu of a crew in the list. */
    menuOf: (crew: string) => `Actions for ${crew}`,
    label: "Crews",
    noMessages: "No messages yet",
    /** The conversation-list line for what the owner wrote. */
    fromOwner: (text: string) => `You: ${text}`,
    /** The conversation-list line for an approval the bot is waiting on. */
    awaitingApproval: (text: string) => `Waiting for approval: ${text}`,
    showedPlan: (text: string) => `Plan: ${text}`,
    unread: "unread",
    /** Beside a crew's name: how many of its bots are unread. */
    unreadCount: (count: number) => `${count} unread`,
    moveUp: "Move up",
    moveDown: "Move down",
    showAll: "See all crews",
    collapseAll: "Fold all crews",
    expandAll: "Unfold all crews",
    /** The arrow beside a crew's name, which hides or shows its bots. */
    collapse: (crew: string) => `Fold ${crew}`,
    expand: (crew: string) => `Unfold ${crew}`,
    /** Beside a folded crew's name, when one of its bots needs the owner. */
    waiting: "an agent needs you",
    filters: {
      label: "Filter conversations",
      all: "All",
      needs: "Needs you",
      working: "Working",
      unread: "Unread",
    },
  },
  /** The page of all crews, opened from "Crews" on the left. */
  overview: {
    count: (count: number) => (count === 1 ? "1 crew" : `${count} crews`),
    working: (count: number) => `${count} working`,
    waiting: (count: number) => (count === 1 ? "1 needs you" : `${count} need you`),
    calm: "All quiet",
    noBots: "No agents yet",
  },
  /** The crew's logo (spec 43), in the crew dialog. */
  logo: {
    label: "Logo",
    hint: "Your company's or project's mark, or an icon, to find this crew at a glance.",
    choose: "Choose image…",
    remove: "Remove",
    /** Opens the icons a crew can show in place of its initial (spec 43.8). */
    icon: "Icon",
    icons: "Icons",
    drop: "Drop or paste an image",
    background: "Background",
    backgrounds: {
      auto: "Automatic",
      light: "Light",
      dark: "Dark",
      crew: "Crew color",
    },
    site: {
      open: "Find on website",
      label: "Company website",
      placeholder: "example.com",
      search: "Find",
      searching: "Looking…",
      found: "Pictures found on the website",
      use: (size: string) => `Use this one (${size})`,
      errors: {
        logo_site_address: "Type a website address, like example.com.",
        logo_site_unreachable: "Could not open that website. Check the address and try again.",
        logo_site_nothing:
          "No logo found on that website. Save the image from the site and choose it here.",
      },
    },
    errors: {
      logo_too_big: "This image is larger than 5 MB.",
      logo_svg: "This SVG could not be read. Save it as a PNG and try again.",
      logo_not_a_picture:
        "This is not an image Botloft reads. Use PNG, JPEG, WebP, GIF, ICO or SVG.",
      logo_empty: "This image has nothing to show: it is all see-through.",
    },
    failed: "Could not save the logo",
  },
  /** Who leads the crew (spec 10.2): one of its agents, nobody, or a new agent. */
  chief: {
    open: "Chief…",
    title: "Crew chief",
    field: "Chief",
    hint: "The chief plans the work, hands it out and suggests new agents.",
    none: "No chief",
    noneHint: "The crew keeps working, and what the chief did comes to you.",
    createNew: "A new agent as chief…",
    newHint: "After saving, you write who the new chief is.",
    failed: "Could not change the chief",
    /** Asked before the crew is left without a chief. */
    lose: {
      title: (crew: string) => `${crew} will be left without a chief`,
      intro: "The crew keeps working, but without a chief:",
      plan: "Nobody plans or hands out the work: each agent does what you or another agent asks.",
      failures:
        "When an agent fails, only you hear of it, in its chat and in the notifications. Nobody has it try again.",
      newAgents:
        "No agent suggests new agents or changes another agent or the crew's logo: that is up to you.",
      summary: "The daily summary stops until the crew has a chief again.",
      autoMode:
        "Automatic mode stays on: the agents still work without asking, but nobody coordinates them.",
      back: "You can give the crew a chief again whenever you want, from its menu.",
      confirm: "Leave without a chief",
      delete: "Delete anyway",
      archive: "Archive anyway",
    },
  },
  agentColors: {
    title: "Agents' colors",
    colors: "Colors from the logo",
    keep: "As they are",
    logo: "Logo colors",
    varied: "Varied colors",
    hint: "New agents of this crew get the logo's colors. The ones already here change only from here.",
    hintPlain: "Paint all of the crew's agents at once.",
    willPaint: "On save, the agents look like this.",
    willPaintNew: "On save, the agents get the new logo's colors.",
    none: "This logo has only white, black or gray: the agents keep the usual colors.",
  },
  dialog: {
    color: "Color",
    noColor: "No color",
    swatch: (color: string) => `Color ${color}`,
    folder: "Work folder",
    folderHint: "Where the agents put what they make. It can be a folder you already use.",
    folderDefault: "A new folder inside Botloft",
    chooseFolder: "Choose folder…",
    pickTitle: "Choose where the crew works",
    useDefault: "Use a new folder",
    goal: "What is this crew for?",
    goalPlaceholder: "Build and keep up my bakery's website",
    goalHint:
      "The crew starts with a chief, who reads this, plans the work and suggests the agents it needs.",
    chiefModel: "Chief's model",
    chiefRunsOn: "Chief runs on",
    /** The agents a template brings besides the chief. */
    teamRunsOn: "The others run on",
    chiefName: "Chief",
    chiefRole: "Leads the crew: plans the work, suggests new agents and hands out tasks",
    editTitle: "Edit crew",
    create: "Create crew",
    name: "Name",
    namePlaceholder: "Research",
    createHint: "Agents in a crew can message each other and share a folder.",
    renameHint: (slug: string) => `The folder keeps its name (${slug}).`,
  },
  view: {
    bots: (count: number) => (count === 1 ? "1 agent" : `${count} agents`),
    pausedNote: "paused: its agents stay stopped until you resume it",
    pause: "Pause crew",
    resume: "Resume crew",
    moreActions: "More crew actions",
    folder: (path: string) => `Works in ${path}`,
    openFolder: "Open work folder",
    openFolderHint: "Click to open it",
    changeFolder: "Change work folder…",
    moveTitle: (crew: string) => `Move ${crew} to another folder?`,
    moveBody: (path: string) =>
      `The agents will work in ${path}. Each one restarts when it finishes what it's doing. Files already made stay where they are.`,
    move: "Move",
    archive: "Archive crew",
    delete: "Delete crew",
    tabs: {
      label: "Crew views",
      bots: "Agents",
      timeline: "Timeline",
      tasks: "Tasks",
    },
    timelineEmpty:
      "No messages yet. Write to an agent below; what the agents send each other shows up here too.",
    archiveTitle: (crew: string) => `Archive ${crew}?`,
    archiveBody: (bots: number) =>
      bots === 0
        ? "The crew leaves the app."
        : `The crew leaves the app. ${bots === 1 ? "Its agent stops" : `Its ${bots} agents stop`}, and messages still waiting for them are not delivered.`,
    deleteTitle: (crew: string) => `Delete ${crew}?`,
    /** `running` is false for an archived crew, which stopped long ago. */
    deleteBody: (crew: string, bots: number, running: boolean) =>
      bots === 0
        ? `${crew} leaves Botloft for good. This can't be undone.`
        : `${crew} and ${bots === 1 ? "its agent" : `its ${bots} agents`} ${running ? "stop now and leave" : "leave"} Botloft for good, with their conversations, routines and tasks. This can't be undone.`,
    deleteKept:
      "The folders stay on your computer, with everything in them: each agent's own folder and the crew's work folder:",
    deleteRecycle: "Move the crew's folders to the Recycle Bin",
    deleteRecycled:
      "The crew's folder goes to the Recycle Bin, with each agent's folder and the work folder in it. You can still get it back from there:",
    deleteRecycledChosen:
      "Each agent's own folder goes to the Recycle Bin, where you can still get it back. The work folder you chose stays where it is:",
    failed: {
      pause: "Could not pause the crew",
      resume: "Could not resume the crew",
      changeFolder: "Could not change the folder",
      openFolder: "Could not open the folder",
      archive: "Could not archive the crew",
      delete: "Could not delete the crew",
    },
  },
  bots: {
    empty: (crew: string) => `No agents in ${crew} yet.`,
    emptyHint:
      "An agent is a Claude Code session that keeps running, with its own folder and role.",
    noRole: "No role yet.",
    /** Under a free agent's card, where a busy one shows its state. */
    lastActive: (when: string) => `Last active: ${when}`,
    nothingYet: "Nothing done yet",
  },
  tasks: {
    show: "Show",
    open: "Open",
    all: "All",
    list: "Tasks",
    noOpen: "No open tasks. Agents create tasks for each other with send_message.",
    none: "No tasks yet. Agents create tasks for each other with send_message.",
    status: {
      open: "Open",
      done: "Done",
      failed: "Failed",
      cancelled: "Cancelled",
      expired: "Expired",
    },
    archivedBot: "an archived agent",
    /** Read between the requester and the assignee. */
    asked: "asked",
    hop: (hops: number) => `hop ${hops}`,
    hopHint: "Position in a chain of delegations",
    /** `time` is relative, like "in 5 min" or "2 hr ago". */
    due: (time: string) => `due ${time}`,
    overdue: (time: string) => `overdue, was due ${time}`,
    /** `status` is the status label; `time` is when it ended. */
    ended: (status: string, time: string) => `${status.toLowerCase()} ${time}`,
  },
};
