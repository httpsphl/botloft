// The owner's skills in the agents (spec 38): Settings > Skills, a skill's
// dialog with who may use it, the agent's request in the chat and the
// agent's details.

export const skills = {
  title: "Skills",
  intro:
    "Your own skills: from the folders your Claude Code, Codex and Antigravity use, and from your claude.ai account. Choose which agents use each one: an agent gets a copy in its folder.",
  none: "No skills found. A skill is a folder with a SKILL.md in .claude\\skills or .agents\\skills, in your user folder.",
  failed: "Could not load your skills",
  source: {
    personal: "Yours",
    claude_ai: "claude.ai",
    kept: "Kept by Botloft",
  },
  kept: "The original is gone. Botloft keeps its copy for the agents that have it.",
  agents: (count: number) =>
    count === 0 ? "No agent yet" : count === 1 ? "1 agent" : `${count} agents`,
  noDescription: "No description.",
  warnings: {
    title: "Before you give it",
    tools: (tools: string) =>
      `In an agent on Claude Code, it runs these without asking you while it is used: ${tools}`,
    commands: "In an agent on Claude Code, it runs commands by itself when it is used.",
    files: "It brings other files, such as scripts.",
  },
  who: "Who can use",
  canUse: (bot: string) => `${bot} can use it`,
  noAgents: "No agent yet.",
  shareFailed: "Could not change who uses this skill.",
  search: "Search skills",
  nothingFound: (query: string) => `No skill matches "${query}".`,
  everyone: {
    all: "Every skill for every agent",
    allHint:
      "Your agents use all your skills, the ones you add later too, and so do the agents you make later.",
    allAsk: (count: number) => `Give all ${count} skills to every agent?`,
    allBody:
      "Each agent gets a copy of every one and starts again once it finishes what it is doing, in the same conversation. Each agent reads a short summary of every skill in every conversation, which uses a little more of your plan.",
    allRisky: (count: number) =>
      count === 1
        ? "In agents on Claude Code, 1 of them runs tools without asking you, or commands by itself."
        : `In agents on Claude Code, ${count} of them run tools without asking you, or commands by themselves.`,
    allGive: "Give to every agent",
    one: "Every agent",
    oneHint: "The agents you make later too.",
    byAll: "Every skill is on for every agent, at the top of Skills.",
    failed: "Could not change who uses your skills.",
    allTooBig: (count: number) =>
      count === 1
        ? "1 is too big to give and stays out."
        : `${count} are too big to give and stay out.`,
  },
  tooBig: {
    card: "Too big to give",
    title: "Too big to give to agents",
    body: "Each agent gets its own copy of a skill, of up to 2,000 files and 50 MB, and this one is bigger. A folder of downloaded packages inside it, such as node_modules, is often why.",
  },
  request: {
    asks: (bot: string, name: string) => `${bot} asks for the skill ${name}`,
    wants: (bot: string, name: string) => `${bot} wants to use your skill ${name}`,
    give: "Give the skill",
    given: (name: string, bot: string) => `You gave ${name} to ${bot}`,
    declined: (name: string) => `You did not give ${name}`,
    expired: (name: string) => `The request for ${name} expired`,
  },
};
