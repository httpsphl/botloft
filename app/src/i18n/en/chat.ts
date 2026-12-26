// A bot's chat: the messages, what the bot did in each turn, approvals,
// files and the composer. Bot names, tool names and what the bots write
// are data and never pass through here.

import { startPlan } from "./startPlan";

/** A turn's tokens, already written as numbers. */
export interface TurnTokens {
  read: string;
  wrote: string;
}

export const chat = {
  view: {
    label: (bot: string) => `Chat with ${bot}`,
    loadFailed: "Could not load the chat",
    loadEarlier: "Load earlier messages",
    loading: "Loading the chat…",
    emptyTitle: (bot: string) => `Start a conversation with ${bot}`,
    emptyBody: "Ask for anything its folder and tools can do. You can attach files and images too.",
    messages: "Messages",
    dropToAttach: "Drop to attach to your message",
    /** Over the chat's end, when a request for the owner is out of view. */
    waiting: (count: number) =>
      count === 1 ? "1 request waiting for you" : `${count} requests waiting for you`,
    showWaiting: "Show it",
  },
  composer: {
    paused: (bot: string) => `${bot} is paused. What you send waits until it runs again.`,
    filesToSend: "Files to send",
    remove: (file: string) => `Remove ${file}`,
    label: (bot: string) => `Message to ${bot}`,
    placeholder: (bot: string) => `Message ${bot}`,
    attach: "Attach files",
    attachHint: "Attach files (or paste, or drop them on the chat)",
    tooLong: (length: number, max: number) => `${length}/${max} characters`,
    keys: "Enter to send, Shift+Enter for a new line",
    keysWithCtrl: "Ctrl+Enter to send, Enter for a new line",
    send: "Send",
    stop: (bot: string) => `Stop ${bot}`,
    stopHint: (bot: string) =>
      `Stops what ${bot} is doing now. A message still waiting in line comes after.`,
    stopFailed: "Could not stop",
  },
  slash: {
    label: "Skills and commands",
    looking: "Looking for skills…",
    failed: "Could not load the skills. Delete the / and type it again.",
    none: (bot: string) =>
      `${bot} has no skills to run by name yet. Give it some in Settings > Skills.`,
    noMatch: (query: string) => `No skill has "${query}" in its name.`,
    from: { owner: "Yours", plugin: "Plugin", agent: "Its own", claude_code: "Claude Code" },
  },
  files: {
    tooMany: (max: number) => `A message can carry up to ${max} files.`,
    tooBig: (size: string) => `Files in one message can add up to ${size}. Send them in parts.`,
    unreadable: (file: string) => `could not read ${file}`,
  },
  attachments: {
    label: "Attachments",
    file: "File",
    showInFolder: (file: string) => `Show ${file} in its folder`,
    showInFolderHint: "Show in folder",
    openFolderFailed: "Could not open the folder",
    missing: "No longer in the agent's folder",
    loading: (file: string) => `Loading ${file}`,
  },
  inbound: {
    task: "Task",
    result: "Result",
    goneBot: "An agent no longer in the crew",
    routine: "Show what the routine asks",
  },
  run: {
    working: "Working",
    done: (time: string, spent: string | null) =>
      `Done in ${time}${spent === null ? "" : ` · ${spent}`}`,
    tokens: (count: string) => `${count} tokens`,
    took: (time: string, tokens: TurnTokens | null, cost: string | null) =>
      `Took ${time}.${
        tokens === null ? "" : ` Read ${tokens.read} tokens and wrote ${tokens.wrote}.`
      }${cost === null ? "" : ` At API prices: ${cost}, included in your plan.`}`,
    stoppedByOwner: (time: string, spent: string | null) =>
      `Stopped by you after ${time}${spent === null ? "" : ` · ${spent}`}`,
    stoppedByBotloft: (time: string, spent: string | null) =>
      `Stopped by Botloft after ${time}${spent === null ? "" : ` · ${spent}`}`,
    stopped: (reason: string) => `The agent stopped working on this: ${reason}`,
  },
  tools: {
    label: "Tool calls",
    running: "Running",
    done: "Done",
    failed: "Failed",
    input: "Input",
    output: "Output",
    error: "Error",
    command: "Command",
    commandCut: "This command is too long to show in full.",
    /** What an edit changed, line by line (spec 15.3). */
    changes: "Changes",
    changesCut: "This change is too long to show here.",
    added: (n: number) => (n === 1 ? "1 line added" : `${n} lines added`),
    removed: (n: number) => (n === 1 ? "1 line removed" : `${n} lines removed`),
    /** A finished group of calls in one line: "Ran 4 commands, read 2 files". */
    group: {
      command: (n: number) => (n === 1 ? "ran 1 command" : `ran ${n} commands`),
      read: (n: number) => (n === 1 ? "read 1 file" : `read ${n} files`),
      edit: (n: number) => (n === 1 ? "edited 1 file" : `edited ${n} files`),
      search: (n: number) =>
        n === 1 ? "searched the files once" : `searched the files ${n} times`,
      web: (n: number) => (n === 1 ? "read 1 web page" : `read ${n} web pages`),
      browser: (n: number) =>
        n === 1 ? "took 1 step in the browser" : `took ${n} steps in the browser`,
      message: (n: number) => (n === 1 ? "sent 1 message" : `sent ${n} messages`),
      other: (n: number) => (n === 1 ? "used 1 tool" : `used ${n} tools`),
      failed: (n: number) => `${n} failed`,
    },
    /** The same call made again and again in one turn (spec 15.3). */
    repeat: (n: number) => `Same call ${n}×`,
    repeatHint: (bot: string, n: number, what: string) =>
      `${bot} made the same call ${n} times in this turn (${what}). It may be going in circles.`,
  },
  /** A bot wrote down what it learned (spec 15.3), before the name. */
  memory: {
    bot: "Updated memory for",
    crew: "Updated crew memory for",
    file: "memory",
    changed: "What changed",
    now: "The memory now says:",
  },
  /** Replying to something in the chat (spec 9.3). */
  reply: {
    action: "Reply",
    to: (who: string) => `Reply to ${who}`,
    replyingTo: (who: string) => `Replying to ${who}`,
    cancel: "Cancel the reply",
    jump: "Show what this replies to",
    /** The choices a reply left for the owner, as buttons. */
    choices: "Answer with a click",
    choiceFailed: "Could not send the answer",
    yes: "Yes",
    no: "No",
  },
  /** The owner's reactions to the bot's replies (spec 8.9). */
  react: {
    action: "React",
    to: (bot: string) => `React to what ${bot} wrote`,
    remove: "Take the reaction off",
    waiting: (bot: string) => `${bot} sees it with your next message`,
    seen: (bot: string) => `${bot} saw it`,
    answerHint: "👍 or 👎 answers the question now",
    answerYes: "Answer yes now",
    answerNo: "Answer no now",
    answered: (bot: string) => `Sent to ${bot} as your answer`,
    failed: "Could not save the reaction",
  },
  approval: {
    asks: (bot: string, action: string) => `${bot} asks to ${action}`,
    wants: (bot: string, action: string) => `${bot} wants to ${action}`,
    explainedBy: (bot: string) => `${bot} wrote this. What actually runs is the command below.`,
    unexplained: (bot: string) =>
      `${bot} did not say what this command is for. If you are not sure, deny it and ask.`,
    command: "See the command",
    noteLabel: (bot: string) => `Why you deny it, for ${bot}`,
    notePlaceholder: "Why not? The agent reads this (optional)",
    allow: "Allow",
    /** A desktop app or a site, until the agent ends its turn (spec 24.2, 21.5). */
    once: "Only this time",
    deny: "Deny",
    back: "Back",
    /** "Allow always" (spec 10.1), by what it covers. */
    always: {
      command: "Always allow this command",
      site: (site: string) => `Always allow ${site}`,
      file: "Always allow this file",
      tool: "Always allow",
      hint: (bot: string) =>
        `${bot} will not ask for this again. You can undo it in ${bot}'s details.`,
    },
    allowFailed: "Could not allow it",
    denyFailed: "Could not deny it",
    allowed: (action: string) => `Allowed: ${action}`,
    denied: (action: string) => `Denied: ${action}`,
    expired: (action: string) => `Not answered in time: ${action}`,
  },
  mode: {
    title: "Mode",
    button: (mode: string) => `Mode: ${mode}`,
    names: {
      auto: "Auto",
      default: "Manual",
      accept_edits: "Accept edits",
      plan: "Plan",
      bypass_permissions: "Bypass permissions",
    },
    hints: {
      auto: (bot: string) => `${bot} decides what needs your OK`,
      default: (bot: string) => `${bot} always asks before making changes`,
      accept_edits: (bot: string) => `${bot} edits files without asking`,
      plan: (bot: string) => `${bot} makes a plan before making changes`,
      bypass_permissions: (bot: string) => `${bot} does everything without asking`,
    },
    turnOn: "Turn on",
    failed: "Could not change the mode",
    later: (bot: string, mode: string) =>
      `${bot} switches to ${mode} when it finishes what it's doing.`,
    bypassTitle: (bot: string) => `Let ${bot} do anything without asking?`,
    bypassBody: (bot: string) =>
      `${bot} will edit files, run commands and use the internet on this computer without asking you first.`,
    bypassRisk:
      "It is not limited to its folder: it can read and change your other files, other agents' files and Botloft's own files. A message from someone else could get it to do something you did not want.",
    bypassChief: (bot: string) =>
      `${bot} leads its crew, so it will also create new agents without asking you.`,
    bypassAdvice:
      "Turn this on only for an agent you trust with everything, and only while you need it.",
    badge: "Asks nothing",
    badgeHint:
      "This agent does everything without asking. Change it in the mode picker below the chat.",
  },
  model: {
    title: "Model",
    button: (model: string) => `Model: ${model}`,
    planDefault: "Plan default",
    older: "Previous versions",
    short: "Default",
    hints: {
      default: (bot: string, inUse: string | null) =>
        inUse
          ? `${bot} uses your plan's default model, now ${inUse}`
          : `${bot} uses your plan's default model`,
      /** It follows the default, which became another model since. */
      defaultStayed: (bot: string, version: string, now: string) =>
        `${bot} stays on ${version}. Your plan's default is now ${now}: pick it again to move.`,
      version: (bot: string) => `${bot} stays on this version until you change it`,
      other: (bot: string, model: string) => `${bot} runs on ${model}`,
      families: {
        fable: (bot: string) => `${bot} is at its most capable, for the hardest work`,
        opus: (bot: string) => `${bot} handles long, complex tasks well`,
        sonnet: (bot: string) => `${bot} is fast and capable, good for most work`,
        haiku: (bot: string) => `${bot} is quickest and uses less of your plan, for simple tasks`,
      },
    },
    cost: "More capable models use up your plan's limit faster.",
    failed: "Could not change the model",
    later: (bot: string, model: string) =>
      `${bot} switches to ${model} when it finishes what it's doing.`,
  },
  agentModel: {
    short: "Default",
    loading: "Loading the models…",
    listFailed: "Could not load the list of models",
    defaultHint: (bot: string) => `${bot} uses the engine's own default model`,
    /** It stays on the one it first ran on (spec 53.8). */
    defaultHeld: (bot: string, model: string) =>
      `${bot} stays on ${model}, the default when it started. Pick this again for today's default.`,
    gone: "Not on the list any more",
  },
  /** The engines in the model menu, and going on with another one (spec 30.5). */
  engines: {
    runsOn: (engine: string) => `Runs on ${engine}`,
    moving: "Switching…",
    /** What each family is for, as its maker says (spec 53.8). */
    purposes: {
      orchestrator: (bot: string) =>
        `${bot} plans with one model and does the work with a faster one`,
      carbon: (bot: string) => `${bot} thinks the deepest, for long and hard projects`,
      neon: (bot: string) => `${bot} handles work of many steps well, good for most of it`,
      helium: (bot: string) => `${bot} is fast and light on your plan, for focused tasks`,
      hydrogen: (bot: string) => `${bot} answers fast, for everyday tasks`,
      astra: (bot: string) => `${bot} is at its most capable, for the hardest work`,
      sol: (bot: string) => `${bot} does everyday work well: code, reports and plans`,
      terra: (bot: string) => `${bot} is fast, good at writing, reading images and using apps`,
      luna: (bot: string) => `${bot} uses the least of your plan, for simple and repeated tasks`,
      gpt: (bot: string) => `${bot} stays on an older model, made for coding`,
    },
    /** A family the app has no words for, and the engine says nothing. */
    other: (bot: string, model: string) => `${bot} runs on ${model}`,
    setUp: "Set it up in Settings",
    changeTitle: (bot: string, engine: string) => `Move ${bot} to ${engine}?`,
    change: "Move",
    once: (engine: string) => `You only see this the first time you pick ${engine}.`,
  },
  effort: {
    title: "Effort",
    button: (level: string) => `Effort: ${level}`,
    short: "Effort",
    faster: "Faster",
    smarter: "Smarter",
    names: {
      low: "Low",
      medium: "Medium",
      high: "High",
      xhigh: "Extra high",
      max: "Max",
    },
    hints: {
      low: (bot: string) => `${bot} answers fastest and thinks the least, for simple tasks`,
      medium: (bot: string) => `${bot} balances speed and thinking, good for most work`,
      high: (bot: string) => `${bot} thinks more before answering, for harder tasks`,
      xhigh: (bot: string) => `${bot} thinks a lot more, for long and complex work`,
      max: (bot: string) =>
        `${bot} thinks as much as it can: slowest, and uses the most of your plan`,
    },
    recommended: "Recommended",
    recommendedFor: (model: string) => `Recommended for ${model}`,
    useRecommended: "Use recommended",
    unknown: (bot: string) => `${bot} uses the level recommended for its model`,
    unavailable: "Not available",
    none: (bot: string, model: string) =>
      `${model} has no effort levels: ${bot} always answers at the same pace.`,
    thisModel: "This model",
    cost: "More effort uses up your plan's limit faster.",
    failed: "Could not change the effort",
    later: (bot: string, level: string) =>
      `${bot} switches to ${level} effort when it finishes what it's doing.`,
  },
  context: {
    title: "Conversation space",
    button: (used: string, total: string, percent: number) =>
      `Conversation space: ${used} of ${total} used (${percent}%)`,
    used: (used: string, total: string, percent: number) => `${used} / ${total} (${percent}%)`,
    about: (bot: string) =>
      `Everything ${bot} read and wrote in this conversation takes up space. The fuller it is, the more of your plan each message uses.`,
    autoLeft: (left: string, at: string) => `${left} left before it compacts by itself, at ${at}.`,
    autoNow: "It is full enough to compact by itself on the next message.",
    noAuto: "It does not compact by itself.",
    byItself: (engine: string) => `${engine} compacts it by itself when it gets close to full.`,
    compact: "Compact now",
    compactHint: (bot: string) =>
      `Replaces what came before with a summary, so ${bot} has room again and each message uses less.`,
    compacting: "Compacting…",
    later: (bot: string) => `${bot} compacts the conversation when it finishes what it's doing.`,
    notRunning: (bot: string) => `${bot} is not running, so it cannot compact now.`,
    asleep: (bot: string) => `${bot} is asleep: it wakes up first, then compacts.`,
    waking: (bot: string) => `${bot} wakes up and compacts the conversation.`,
    fresh: "Start fresh",
    freshHint: (bot: string) =>
      `Forgets this conversation without using your plan. ${bot}'s memory (CLAUDE.md) stays.`,
    freshConfirm: "Start fresh",
    freshFailed: "Could not start a new conversation",
    failed: "Could not compact the conversation",
  },
  suggestion: {
    title: (bot: string) => `${bot} suggests a new agent`,
    why: "Why",
    name: "Name",
    role: "Role",
    model: "Model",
    instructions: "Instructions",
    startsNow: (bot: string) => `It starts right away and gets its work from ${bot}.`,
    noteLabel: (bot: string) => `What to tell ${bot} if you say no`,
    notePlaceholder: (bot: string) => `If you say no, tell ${bot} why (optional)`,
    create: "Create agent",
    decline: "Not now",
    createFailed: "Could not create the agent",
    declineFailed: "Could not send the answer",
    created: (name: string) => `You created ${name}`,
    declined: (name: string) => `You said no to ${name}`,
    expired: (name: string) => `${name} was not answered in time`,
  },
  routineRequest: {
    title: (bot: string) => `${bot} wants to set up a routine`,
    titleFor: (bot: string, runner: string) => `${bot} wants to set up a routine for ${runner}`,
    explain: (runner: string) =>
      `A routine makes ${runner} work on its own at set times. It shows in the Routines tab, where you can pause or delete it.`,
    noteLabel: (bot: string) => `What to tell ${bot} if you say no`,
    notePlaceholder: (bot: string) => `If you say no, tell ${bot} why (optional)`,
    create: "Create routine",
    decline: "Not now",
    createFailed: "Could not create the routine",
    declineFailed: "Could not send the answer",
    created: (name: string) => `You created the routine ${name}`,
    declined: (name: string) => `You said no to the routine ${name}`,
    expired: (name: string) => `The routine ${name} was not answered in time`,
  },
  /** A bot asking to change one of its routines (spec 20.12). */
  routineChange: {
    title: (bot: string, name: string) => `${bot} wants to change the routine ${name}`,
    timezone: "Time zone",
    state: "On",
    options: "More options",
    optionsBefore: "as they were",
    optionsAfter: "changed",
    on: "On",
    off: "Off",
    newPrompt: "See the new request",
    adjust: "Adjust before allowing",
    apply: "Change routine",
    decline: "Not now",
    noteLabel: (bot: string) => `What to tell ${bot} if you say no`,
    notePlaceholder: (bot: string) => `If you say no, tell ${bot} why (optional)`,
    applyFailed: "Could not change the routine",
    declineFailed: "Could not send the answer",
    done: (name: string) => `You changed the routine ${name}`,
    declined: (name: string) => `You kept the routine ${name} as it was`,
    expired: (name: string) => `The change to ${name} was not answered in time`,
  },
  /** A bot asking to delete one of its routines (spec 20.12). */
  routineDelete: {
    title: (bot: string, name: string) => `${bot} wants to delete the routine ${name}`,
    reason: (bot: string) => `Why, says ${bot}:`,
    explain: "Deleted, it will not run again. You can pause it in the Routines tab instead.",
    delete: "Delete routine",
    keep: "Keep it",
    noteLabel: (bot: string) => `What to tell ${bot} if you keep it`,
    notePlaceholder: (bot: string) => `If you keep it, tell ${bot} why (optional)`,
    failed: "Could not send the answer",
    done: (name: string) => `You deleted the routine ${name}`,
    declined: (name: string) => `You kept the routine ${name}`,
    expired: (name: string) => `Deleting ${name} was not answered in time`,
  },
  /** A bot asking to reach another crew, or one bot of it (spec 10.4). */
  crewAccess: {
    titleCrew: (bot: string, crew: string) => `${bot} wants to reach the crew ${crew}`,
    titleBot: (bot: string, other: string, crew: string) =>
      `${bot} wants to reach ${other}, of the crew ${crew}`,
    talk: (whom: string) => `Talk with ${whom}: see who is there and send messages and tasks`,
    read: (whom: string) => `Read the files of ${whom} and of its work folder`,
    edit: (whom: string) => `Change and add files of ${whom} and of its work folder`,
    why: (bot: string) => `Why, says ${bot}:`,
    explain: "Crews do not see each other. Only now lasts until the agent ends this turn.",
    once: "Only now",
    alwaysBot: (other: string) => `Always ${other}`,
    alwaysCrew: (crew: string) => `Always the crew ${crew}`,
    decline: "Deny",
    noteLabel: (bot: string) => `What to tell ${bot} if you deny it`,
    notePlaceholder: (bot: string) => `If you deny it, tell ${bot} why (optional)`,
    failed: "Could not send the answer",
    doneOnce: (bot: string, crew: string) => `You let ${bot} reach ${crew} only now`,
    doneBot: (bot: string, other: string, crew: string) =>
      `You let ${bot} always reach ${other}, of ${crew}`,
    doneCrew: (bot: string, crew: string) => `You let ${bot} always reach the crew ${crew}`,
    declined: (bot: string, crew: string) => `You did not let ${bot} reach ${crew}`,
    expired: (crew: string) => `The request to reach ${crew} was not answered in time`,
  },
  /** A bot asking to rename or change itself, or the chief another bot (spec 10.3). */
  botChange: {
    titleSelf: (bot: string) => `${bot} wants to change how it is set up`,
    titleOther: (bot: string, other: string) => `${bot} wants to change ${other}`,
    reason: (bot: string) => `Why, says ${bot}:`,
    newInstructions: "See the new instructions",
    explain:
      "The new role, instructions, model and effort count from the agent's next start, once it finishes what it's doing.",
    apply: "Change",
    decline: "Not now",
    noteLabel: (bot: string) => `What to tell ${bot} if you say no`,
    notePlaceholder: (bot: string) => `If you say no, tell ${bot} why (optional)`,
    failed: "Could not send the answer",
    done: (name: string) => `You changed ${name}`,
    declined: (name: string) => `You kept ${name} as it was`,
    expired: (name: string) => `The change to ${name} was not answered in time`,
  },
  startPlan,
  plan: {
    ready: (bot: string) => `${bot} made a plan and wants to go ahead`,
    noteLabel: (bot: string) => `What ${bot} should change in the plan`,
    notePlaceholder: "What should change? Sent to the agent if you keep planning (optional)",
    approve: "Approve plan",
    keepPlanning: "Keep planning",
    approveFailed: "Could not approve the plan",
    keepFailed: "Could not send it back",
    approved: "You approved the plan",
    sentBack: "You asked for changes to the plan",
    expired: "The plan was not approved in time",
  },
  markdown: {
    image: "image",
    openLinkFailed: "Could not open the link",
  },
  notice: {
    /** A key saved in Windows was used instead of the Claude account, and failed. */
    apiKeyFailed:
      "This agent used a key saved in Windows, ANTHROPIC_API_KEY, instead of your Claude account, and the key did not work. Remove it from the Windows environment variables (or fix it), then restart the agent. Signing in to Claude again does not help while it is there.",
    signedOut:
      "Claude Code is not signed in, or the account can't be used right now. Sign in to Claude, or check your Claude plan.",
    usageLimit:
      "Your Claude plan reached its usage limit. Messages wait until it resets, and then the agent carries on where it stopped.",
    engineSignedOut:
      "The engine this agent runs on is not signed in to your account. Messages wait until you sign in to it.",
    engineLimit:
      "The account of the engine this agent runs on reached its usage limit. Messages wait until it resets, and then the agent carries on where it stopped.",
    modelUnavailable:
      "This agent's model isn't available: it may not be on your Claude plan. Pick another model below the chat.",
    turnFailed: (detail: string) => `The agent couldn't finish this: ${detail}`,
    compacted:
      "The conversation was compacted: what came before is now a summary, and there is room again.",
    autoCompacted:
      "The conversation was full, so it was compacted: what came before is now a summary.",
    freshStart: "A new conversation started here: what came before is not remembered.",
    /** The agent goes on with this conversation on another engine. */
    engineChanged: (engine: string) =>
      `On ${engine} from here on. The last messages go along, and the agent searches the chat for the rest.`,
    stuckTurn:
      "Nothing happened in this turn for 30 minutes, so Botloft stopped it. Write to the agent to try again.",
    compactFailed: (detail: string) => `The conversation could not be compacted: ${detail}`,
  },
};
