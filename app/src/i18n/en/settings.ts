// Settings (spec 15.1): the page's groups and parts, and every option
// on them, with what each does.

export const settings = {
  title: "Settings",
  background: "In the background",
  keepWorking: "Keep working after you close Botloft",
  keepWorkingOn: "Your agents go on working and answering after you close this window.",
  keepWorkingOff:
    "Closing Botloft stops every agent. They pick up where they left off when you open it again.",
  tray: "Show Botloft near the clock",
  trayOn:
    "With the window closed, its icon stays near the clock: a click opens Botloft, and it tells you when an agent needs you.",
  trayOff:
    "Closing the window closes Botloft. The agents keep working, with no icon or notifications.",
  startWithSystem: (system: string) => `Start with ${system}`,
  startWithSystemOn: (system: string) =>
    `When you sign in to ${system}, your agents get back to work on their own, without opening this window.`,
  startWithSystemOff: "After you restart the computer, the agents wait until you open Botloft.",
  openAtSignIn: (system: string) => `Open the window when you sign in to ${system}`,
  openAtSignInOn: (system: string) => `Botloft's window opens when you sign in to ${system}.`,
  openAtSignInNearClock: "Botloft starts near the clock, without opening the window.",
  openAtSignInOff: "The window opens only when you open Botloft.",
  alerts: "Notifications",
  notifyNeeds: "When an agent needs you",
  notifyNeedsHint: (system: string) =>
    `A ${system} notification when an agent asks for permission or needs you to sign in, if Botloft is not in front.`,
  notifyDone: "When an agent finishes",
  notifyDoneHint:
    "A notification when an agent finishes what it was doing, once the work it gave other agents is back. Each agent's menu can change this for that agent.",
  notifyRoutineFailed: "When a routine fails",
  notifyRoutineFailedHint:
    "A notification with the agent and the routine. A connected phone is told too, without what it is about.",
  markReplies: "Mark the icon when an agent replies",
  markRepliesHint: "A dot on the Botloft icon in the taskbar while a conversation is unread.",
  sound: "Play a sound",
  soundHint: "A short sound with each notification, also with Botloft in front.",
  appSounds: "App sounds",
  appSoundsHint:
    "Soft sounds while Botloft is in front: a message sent, a reply or a file in the open chat, a new agent or crew.",
  alertsNeedTray:
    "With the window closed, notifications only come with Botloft near the clock (in General).",
  keepAwake: "Keep the computer awake while agents work",
  keepAwakeHint: "It still sleeps when you close the lid or choose Sleep.",
  sleepAfter: "Idle agents sleep after",
  sleepAfterHint:
    "A sleeping agent uses no memory and wakes by itself when a message, a routine or a signal comes. Its first reply then takes a few seconds more.",
  sleepAfterChoices: { 15: "15 minutes", 30: "30 minutes", 60: "1 hour", 0: "Never" },
  history: "History",
  historyKeep: "Keep the chats for",
  historyHint:
    "Older chats, messages and routine runs are deleted from Botloft for good. What still waits for you stays, and so do the agents' memory and the files in their folders.",
  historyChoices: { 0: "Always", 30: "30 days", 90: "90 days", 365: "1 year" },
  historyDaysCustom: (days: number) => `${days} days`,
  historyConfirmTitle: "Delete the older chats now?",
  historyConfirmBody: (kept: string) =>
    `Chats, messages and routine runs older than ${kept} are deleted from Botloft for good, now and from then on. The agents keep their memory, and the files in their folders stay.`,
  historyConfirm: "Delete older chats",
  saveFailed: "Could not change the setting",
  pages: "Parts of Settings",
  general: "General",
  defaultAgent: "New agents run on",
  experimentalAgents: "Experimental agents",
  showExperimental: "Let me choose Antigravity and Codex",
  showExperimentalOff: "Off: new agents always run on Claude Code.",
  showExperimentalOn:
    "Still being tested. An agent that runs on Codex can read any file on this computer, and one that runs on Antigravity cannot ask you before it acts. Agents already made on them keep working either way.",
  defaultAgentHint:
    "Used for new agents, the chief of a new crew and the agents a template adds. Each agent keeps the engine it was made with.",
  programFound: (version: string, path: string) => `Found: ${path} (${version})`,
  programFoundNoVersion: (path: string) => `Found: ${path}`,
  programMissing: (name: string) =>
    `${name} was not found on this computer. Install it, or say below where it is.`,
  programPath: (name: string) => `Where ${name} is`,
  programPlaceholder: "Full path to the program",
  programSave: "Save",
  programFailed: "Could not save the path",
  programHint:
    "Leave it alone if the agent was found. If you installed it with a manager like mise or npm, paste the full path of its program.",
  chat: "Chat",
  enterSends: "Enter sends the message",
  enterSendsOn: "Shift+Enter starts a new line.",
  enterSendsOff: "Enter starts a new line, and Ctrl+Enter sends.",
  followBot: "Open the browser and screens when an agent starts using them",
  followBotOn: "The panel opens beside the chat, so you see what the agent does.",
  followBotOff: "A notice shows under the agent's name, and you open the panel when you want.",
  approvalWait: "How long a request for permission waits for you",
  approvalWaitHint:
    "With no answer by then, the agent's request is denied and it goes on without it.",
  waitFor: (minutes: number) =>
    minutes < 60 || minutes % 60 !== 0
      ? `${minutes} min`
      : minutes === 60
        ? "1 hour"
        : `${minutes / 60} hours`,
  lessMotion: "Less motion",
  lessMotionHint: (system: string) =>
    `A still window, as when the ${system} animation effects are off.`,
  appearance: "Appearance",
  theme: "Theme",
  themes: { system: "System", light: "Light", dark: "Dark", black: "Black" },
  size: "Size",
  sizeHint: "Ctrl+= and Ctrl+- change the size too, and Ctrl+0 goes back to the default.",
  language: "Language",
  archived: "Archived",
  security: "Pasted keys",
  archivedIntro:
    "Agents and crews you archived are stopped and out of sight, and Botloft still keeps their conversations. Restore one to bring it back and start it again, or delete it to remove it for good.",
  archivedEmpty: "Nothing is archived.",
  archivedLoadFailed: "Could not load what is archived",
  /** `when` is relative, like "2 days ago". */
  archivedCrew: (bots: number, when: string) =>
    `Crew · ${bots === 1 ? "1 agent" : `${bots} agents`} · archived ${when}`,
  archivedBot: (crew: string, when: string) => `Agent in ${crew} · archived ${when}`,
  deleteArchived: "Delete",
  deleteArchivedOne: (name: string) => `Delete ${name}`,
  restoreArchived: "Restore",
  restoreArchivedOne: (name: string) => `Restore ${name}`,
  restoreFailed: (name: string) => `Could not restore ${name}`,
  about: "About",
  support: "Support",
  /** Other words the search takes to Support. */
  supportWords: ["help", "contact", "feedback", "report a problem", "bug", "question"],
  backup: "History and copies",
  storage: "Disk space",
  tools: "Tools",
  logins: "Logins",
  skills: "Skills",
  plugins: "Plugins",
  keys: "Agents' keys",
  permissions: "Permissions",
  account: "Account",
  phone: "Phone",
  groupApp: "App",
  groupAgents: "Agents",
  groupSafety: "Safety and data",
  groupAccount: "Account",
  agents: "Agents",
  usage: "Usage and costs",
  server: "Server and devices",
  /** On Agents: how they behave while they work, and when they sleep. */
  agentsWork: "While they work",
  /** The rail's button, with its shortcut. */
  open: "Settings (Ctrl+,)",
  search: "Search settings",
  searchNone: (query: string) => `Nothing in Settings matches "${query}".`,
  searchIn: (page: string) => `In ${page}`,
  backupNeedsAccount: "Copies in the cloud need your account.",
  goToAccount: "Go to Account",
  copiesTitle: "Copies in the cloud",
  claudeCode: (version: string) => `Claude Code ${version}`,
  botloft: (version: string) => `Botloft ${version}`,
  checkUpdates: "Check for updates",
  checking: "Checking…",
  upToDate: "You have the latest version.",
  updateFound: (version: string) => `Botloft ${version} is out.`,
  seeUpdate: "See the update",
  checkFailed: "Could not check for updates. Try again later.",
  licenseNote:
    "Botloft is free for personal use. To use it at work or in a business, ask us first.",
  license: "License",
  thirdParty: "Third-party licenses",
  openFailed: "Could not open the page",
};
