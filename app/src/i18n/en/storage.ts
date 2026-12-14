// Settings > Disk space: how much room Botloft takes, by kind of data, and
// freeing what is safe to free. The words are neutral on purpose: connected to
// a server, the page measures the server's disk, not this computer's.

export const storage = {
  measuring: "Measuring… this can take a minute.",
  loadFailed: "Could not measure the space Botloft takes",
  tooOld:
    "The Botloft you are connected to cannot measure its space yet. Update it to see this page.",
  overview: "Overview",
  takes: (size: string) => `Botloft takes ${size}.`,
  diskFree: (free: string, total: string) => `Free on the disk: ${free} of ${total}.`,
  /** `ago` is relative, like "3 min ago". */
  measured: (ago: string) => `Measured ${ago}`,
  measureAgain: "Measure again",
  measuringAgain: "Measuring…",
  partsTitle: "What takes room",
  /** A part's share of all Botloft takes, read aloud with its bar. */
  share: (percent: number) => `${percent}% of what Botloft takes`,
  parts: {
    browsers: {
      name: "Agents' browsers",
      about:
        "Each agent's own browser: its logins, what sites keep, and temporary files from sites.",
    },
    folders: {
      name: "Agents' folders",
      about:
        "The files your agents make and keep. Work folders you picked elsewhere are yours and are not counted here.",
    },
    database: {
      name: "Conversations and records",
      about: "Every chat, message, task and routine run that Botloft keeps.",
    },
    copies: {
      name: "Copies",
      about:
        "What Botloft kept before each update, the copies you saved, and the ones brought from the cloud.",
    },
    restores: {
      name: "Kept from before a restore",
      about:
        "When you restored a copy, Botloft kept what was here before, next to the agents' folder and inside Botloft's own folder. It stays there until you delete it yourself.",
    },
    other: {
      name: "Botloft itself",
      about: "Its programs, activity records, skills, plugins and other files it needs to run.",
    },
  },
  browsers: {
    offer: (size: string) =>
      `Temporary files from sites: ${size}. Clearing them keeps every login.`,
    clear: "Clear temporary files",
    confirmTitle: "Clear the temporary files from sites?",
    confirmBody:
      "Sites open a little slower the first time after this. Logins, what sites keep and the agents' history all stay. A browser that is open now is left as it is.",
    skipped: (count: number) =>
      count === 1
        ? "1 browser was not fully cleared: it was in use or a file could not be removed."
        : `${count} browsers were not fully cleared: they were in use or a file could not be removed.`,
  },
  database: {
    offer: (size: string) =>
      `Tidying up frees about ${size}. It takes a few seconds and your agents wait meanwhile.`,
    tidy: "Tidy up",
    /** In place of the offer when the disk has too little free room for it. */
    noRoom: (size: string) =>
      `There is not enough free space on the disk to tidy up now: it needs about ${size} free.`,
    confirmTitle: "Tidy up conversations and records?",
    confirmBody:
      "Nothing is deleted: Botloft only gives back the room it no longer uses. Your agents wait for those few seconds.",
  },
  freed: (size: string) => `Freed ${size}.`,
  /** Shown when a cleaning fails, whatever the reason. */
  cleanFailed: "Could not finish now. Try again in a moment.",
  byAgent: "By agent",
  byAgentHint:
    "Each line adds the agent's folder and its browser, so it can be more than the row Agents' folders.",
  agentSplit: (folder: string, browser: string) => `Folder ${folder} · Browser ${browser}`,
  archived: "archived",
  more: (count: number) => `and ${count} more`,
  leftovers: {
    title: "Folders of agents that no longer exist",
    hint: "Botloft does not delete these. Look inside, and delete a folder yourself when you no longer need it.",
    open: "Open",
    openOne: (path: string) => `Open ${path}`,
    openFailed: "Could not open the folder",
  },
  historyHint: "Conversations take less room when you choose how long to keep them.",
  historyLink: "Choose in History and copies",
};
