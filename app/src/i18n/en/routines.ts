// Routines (spec 20.9): a bot working on its own at set times.

export const routines = {
  tab: "Routines",
  chatTab: "Chat",
  empty: (bot: string) => `${bot} has no routines yet.`,
  emptyHint: (bot: string) =>
    `A routine makes ${bot} work on its own at set times, like "weekdays at 09:00", and the result shows up in the chat.`,
  elsewhere: {
    following: (bot: string) =>
      `What ${bot} follows is also checked at set times: that is in the Following tab.`,
    news: (bot: string) => `The news ${bot} writes also has a set time: that is in the News tab.`,
    both: (bot: string) =>
      `The news ${bot} writes and what it follows also have set times: those are in the News and Following tabs.`,
  },
  crewEmpty: "No agent in this crew has a routine yet.",
  newRoutine: "New routine",
  toggle: (name: string) => `${name} on or off`,
  runNow: "Run now",
  edit: "Edit",
  remove: "Delete",
  more: (name: string) => `More actions for ${name}`,
  next: (time: string) => `Next: ${time}`,
  off: "Off",
  waitsSignal: "Waits for a signal",
  waitsClick: "A shortcut on Home",
  until: (time: string) => `Until ${time}`,
  today: (time: string) => `today at ${time}`,
  tomorrow: (time: string) => `tomorrow at ${time}`,
  onDay: (day: string, time: string) => `${day} at ${time}`,
  /** A routine's past runs (spec 20.9), newest first. */
  runs: {
    open: "Runs",
    title: (name: string) => `Runs of ${name}`,
    empty: "It has not run yet.",
    failedToLoad: "Could not read the runs",
    queued: "Running",
    done: "Went fine",
    nothingNew: "Found nothing new",
    failed: "Failed",
    overlap: "Skipped: the run before hadn't finished",
    bot_paused: "Skipped: the agent was paused",
    too_soon: "Skipped: it came less than 5 minutes after the one before",
    missed: (count: number) =>
      count === 1
        ? "Skipped: the computer was off"
        : `${count} times skipped: the computer was off`,
    again: "Run again",
    openChat: "Open the chat",
    openFailed: "Could not open the chat",
    chatGone: "That part of the chat no longer exists.",
    note: (text: string) => `“${text}”`,
    /** What made each one run. */
    asked: {
      schedule: "At its set time",
      late: (at: string) => `Late (${at}): the computer was off`,
      owner: "You asked",
      ownerSignal: (bot: string | null) =>
        bot ? `You asked, with the signal from ${bot}` : "You asked, with the signal it had",
      signal: (bot: string | null) =>
        bot ? `Signal from ${bot}` : "Signal from an agent that is gone",
      happened: "What it waited for happened",
      timedOut: "The wait ran out of time",
    },
  },
  last: {
    queued: "Running now",
    done: "Last run went fine",
    nothingNew: "Last run found nothing new",
    failed: "Last run failed",
    failedRow: (n: number) => `Failed ${n} times in a row: it waits longer before the next try`,
    overlap: "Last time was skipped: the run before hadn't finished",
    bot_paused: "Last time was skipped: the agent was paused",
    too_soon: "Last signal was skipped: it came less than 5 minutes after the one before",
    signalFrom: (bot: string) => `signal from ${bot}`,
    missed: (count: number) =>
      count === 1
        ? "Last time was skipped: the computer was off"
        : `${count} times were skipped: the computer was off`,
  },
  /** Every routine of every bot, a page of the sidebar. */
  page: {
    title: "Routines",
    lead: "What your agents do on their own, in every crew.",
    upcoming: "Coming up",
    watching: "Keeping watch",
    showMore: (count: number) => `Show ${count} more`,
    showLess: "Show fewer",
    of: (bot: string) => `${bot}'s routines`,
    emptyTitle: "No routines yet",
    emptyBody:
      "A routine makes an agent work on its own at set times. Create one here, or ask an agent in the chat.",
  },
  when: {
    everyDay: (time: string) => `Every day at ${time}`,
    weekdays: (time: string) => `Weekdays at ${time}`,
    weekends: (time: string) => `Weekends at ${time}`,
    days: (days: string, time: string) => `${days} at ${time}`,
    everyMinutes: (count: number) => (count === 1 ? "Every minute" : `Every ${count} minutes`),
    everyHours: (count: number) => (count === 1 ? "Every hour" : `Every ${count} hours`),
    /** A cron expression; the expression itself is in the routine's options. */
    cron: "Custom schedule",
    signal: (name: string) => `When an agent signals “${name}”`,
    manual: "When you click it",
    waitFile: (file: string) => `When ${file} appears`,
    waitProgram: (program: string) => `When ${program} ends`,
    waitPage: (text: string, site: string) => `When “${text}” shows on ${site}`,
    once: (date: string, time: string) => `Once, ${date} at ${time}`,
  },
  tag: (name: string) => `Routine · ${name}`,
  /** Routines that run when the owner clicks them (spec 20.2). */
  shortcuts: {
    title: "Shortcuts",
    run: (name: string, bot: string) => `Run ${name}, by ${bot}`,
    started: (bot: string, name: string) => `${bot} started: ${name}`,
    failed: "Could not run it",
    menu: (bot: string) => `${bot}'s shortcuts`,
  },
  /** An agent's own return to its work (spec 20.12). */
  reminder: {
    list: (bot: string) => `When ${bot} comes back to its work`,
    label: (bot: string, when: string) => `${bot} comes back to it ${when}`,
    cancel: (name: string) => `Cancel: ${name}`,
    failed: "Could not cancel it",
    /** An agent waiting without its model (spec 20.14). */
    wait: {
      file: (file: string) => `${file} to appear`,
      program: (program: string) => `${program} to end`,
      page: (text: string, site: string) => `“${text}” on ${site}`,
      label: (bot: string, what: string, until: string) =>
        `${bot} waits for ${what}, until ${until}`,
    },
  },
  dialog: {
    newTitle: (bot: string) => `New routine for ${bot}`,
    /** Which agent a new routine is for, where it could be any of several. */
    agent: "Agent",
    editTitle: (name: string) => `Edit ${name}`,
    name: "Name",
    namePlaceholder: "Morning summary",
    prompt: (bot: string) => `What should ${bot} do?`,
    promptPlaceholder: "Summarize what arrived in shared/inbox and tell me what needs me.",
    when: "When",
    frequency: {
      daily: "Every day",
      weekdays: "Weekdays",
      days: "Chosen days",
      interval: "Every…",
      signal: "When an agent signals",
      once: "Once",
      manual: "When I click",
    },
    at: "At",
    every: "Every",
    minutes: "minutes",
    hours: "hours",
    more: "More options",
    timezone: "Time zone",
    overlap: "If the last run hasn't finished",
    overlapSkip: "Skip this time",
    overlapQueue: "Wait its turn",
    missed: "If the computer was off at the time",
    missedRunOnce: "Run once when it's back on",
    missedSkip: "Skip it",
    wakeNote: "Botloft doesn't wake the computer to run a routine.",
    advanced: "Use a cron expression",
    cron: "Cron expression",
    signal: "Signal",
    signalPlaceholder: "report-ready",
    signalHint: (bot: string) =>
      `${bot} runs this when an agent of the crew sends this signal. Tell that agent, in its instructions, when to send it, like “send report-ready when the report is saved”.`,
    date: "On",
    onceHint: "Once it has run, it stays as a shortcut you click to run it again.",
    manualHint: (bot: string) =>
      `It becomes a shortcut on Home and by ${bot}'s message field, and runs each time you click it.`,
    cronHint: "Minute, hour, day of the month, month and day of the week. It replaces When.",
    create: "Create routine",
    save: "Save",
    reasons: {
      timezone_unknown: "That time zone isn't known.",
      days_empty: "Pick at least one day.",
      days_range: "Pick days from Monday to Sunday.",
      time_invalid: "Pick a valid time.",
      interval_range: "Pick between 5 minutes and one week.",
      cron_invalid: "That cron expression isn't valid.",
      too_often: "Runs must be at least 5 minutes apart.",
      never_runs: "This schedule never runs.",
      signal_invalid: "A signal needs letters or digits, like report-ready.",
      once_invalid: "Pick a valid date and time.",
      once_past: "That time has already passed.",
    },
  },
  /** The daily summary the chief writes (spec 29.2), a routine made for the owner. */
  summary: {
    title: "Daily summary",
    hint: "Every day the chief tells you what each agent did, what is stuck and what is waiting for you.",
    name: "Daily summary",
    // Sent to the chief every day. It names the tool, which is also how the app
    // recognizes this routine.
    prompt:
      "The day is ending. Use crew_activity (the last 24 hours) and write me a short summary of the day: what each agent finished, what is still open or late, what failed, and what is waiting for me (approvals and questions), the most important first. Plain words, no more than 12 lines. If nothing happened, say so in one line. Do not start new work and do not message other agents for this.",
    time: "Time",
    turnOn: "Turn on",
    turnOff: "Turn off",
    on: (when: string) => `On · ${when}`,
    off: "Off",
    change: "Change",
    failed: "Could not change the daily summary",
  },
  removeTitle: (name: string) => `Delete ${name}?`,
  removeBody: "It stops running. What it already did stays in the chat.",
  failed: {
    toggle: "Could not turn the routine on or off",
    runNow: "Could not run the routine",
    remove: "Could not delete the routine",
  },
};
