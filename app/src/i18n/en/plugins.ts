// The owner's Claude Code plugins in the agents (spec 41): Settings >
// Plugins, and a plugin's dialog with what it brings, what to know before
// giving it and who may use it.

export const plugins = {
  title: "Plugins",
  intro:
    "The plugins turned on in your own Claude Code, installed there or from your claude.ai account. A plugin brings skills, commands and helpers together. Choose which agents use each one: an agent gets a copy in its folder.",
  none: "No plugins found. The plugins you install and turn on in Claude Code show up here.",
  loadFailed: "Could not load the plugins",
  source: {
    claude_code: "Claude Code",
    claude_ai: "claude.ai",
    kept: "Kept by Botloft",
  },
  kept: "The plugin is no longer in your Claude Code. Botloft keeps its copy for the agents that have it.",
  version: (version: string) => `Version ${version}`,
  skills: (count: number) =>
    count === 0 ? "No skills" : count === 1 ? "1 skill" : `${count} skills`,
  agents: (count: number) =>
    count === 0 ? "No agent yet" : count === 1 ? "1 agent" : `${count} agents`,
  noDescription: "No description.",
  brings: {
    title: "What it brings",
    skills: "Skills and commands",
    agents: "Helpers the agent can call",
    nothing: "Nothing Botloft can see.",
  },
  warnings: {
    title: "Before giving it",
    packages:
      "With the packages downloaded inside it, it is too big for each agent to get a copy, so it goes without them. Its skills, commands and helpers go; anything that needs those packages may fail.",
    quiet: "What it runs by itself stays out too, since it may need those packages.",
    mods: "It brings a mod, code that runs inside Claude Code and could approve commands without asking you. The mod stays out of the agents' copy.",
    runs: "It runs commands by itself, without asking you, at moments of the conversation. Only in agents on Claude Code: on Codex and Antigravity this part is left out.",
    detail: (list: string) => `In detail: ${list}`,
    programs:
      "It brings programs the agent can run in its terminal. Each one still asks you, like any other command.",
    tools: (names: string) =>
      `Its connected tools do not come along: ${names}. To give an agent a tool, use Tools.`,
    settings: "It asks for settings Botloft does not pass on, so parts of it may not work.",
  },
  who: "Who may use it",
  canUse: (bot: string) => `${bot} can use it`,
  noAgents: "No agents yet.",
  shareFailed: "Could not change who uses this plugin.",
  search: "Search plugins",
  nothingFound: (query: string) => `No plugin matches "${query}".`,
  everyone: {
    all: "Every plugin for every agent",
    allHint:
      "The agents use all your plugins, the ones you turn on later too, and so do the agents you make later.",
    allAsk: (count: number) =>
      count === 1 ? "Give the plugin to every agent?" : `Give all ${count} plugins to every agent?`,
    allBody:
      "Each agent gets a copy of each one and starts again when it finishes what it is doing, in the same conversation. Each agent reads a summary of the skills of every plugin in every conversation, which uses a little more of your plan.",
    allRisky: (count: number) =>
      count === 1
        ? "1 of them runs commands by itself, without asking you, in agents on Claude Code."
        : `${count} of them run commands by themselves, without asking you, in agents on Claude Code.`,
    allGive: "Give to every agent",
    one: "Every agent",
    oneHint: "The agents you make later too.",
    byAll: "Every plugin is on for every agent, at the top of Plugins.",
    failed: "Could not change who uses your plugins.",
    allTooBig: (count: number) =>
      count === 1
        ? "1 is too big to give and stays out."
        : `${count} are too big to give and stay out.`,
    allOnlyMods: (count: number) =>
      count === 1
        ? "1 is a mod, which only works in your own Claude Code, and stays out."
        : `${count} are mods, which only work in your own Claude Code, and stay out.`,
  },
  onlyMods: {
    card: "Only in your Claude Code",
    title: "It only works in your own Claude Code",
    body: "This plugin is a mod: code that runs inside Claude Code and that, in an agent, could approve commands without asking you. So no agent gets it. In your own Claude Code, nothing changes.",
  },
  tooBig: {
    card: "Too big to give",
    title: "Too big to give to agents",
    body: "Each agent gets its own copy of a plugin, of up to 5,000 files and 100 MB, and this one is bigger even without the packages downloaded inside it.",
  },
};
