// New models (spec 53): the notice that one arrived, who moves to it, and
// keeping Claude Code and Codex up to date.

export const models = {
  news: {
    arrived: (model: string) => `${model} is here`,
    /** The plan's default became a model of another family. */
    newDefault: (model: string) => `Your plan's default is now ${model}`,
    one: (bot: string, from: string) => `${bot} stays on ${from} until you decide.`,
    same: (count: number, from: string) => `${count} agents stay on ${from} until you decide.`,
    mixed: (count: number) => `${count} agents stay on earlier versions until you decide.`,
    moveOne: (bot: string) => `Move ${bot}`,
    moveAll: "Move all",
    choose: "Choose",
    stay: "Leave as is",
    failed: "Could not change the model",
  },
  dialog: {
    title: (model: string) => `Who moves to ${model}?`,
    intro:
      "An agent that is working finishes first. The others stay on the version they are on, and you are not asked about this one again.",
    move: (count: number) => (count === 1 ? "Move 1 agent" : `Move ${count} agents`),
  },
  updates: {
    title: "Claude Code",
    label: "Keep Claude Code up to date",
    on: "Once a day Botloft gets the latest Claude Code, which brings the new models, without interrupting anyone.",
    off: "Off: a new model only shows up here after you update Claude Code yourself.",
    failed: "The last update of Claude Code did not work. Botloft tries again by itself.",
  },
  codexUpdates: {
    label: "Keep Codex up to date",
    on: "Once a day, if any agent uses Codex, Botloft downloads and runs OpenAI's own installer, without interrupting anyone.",
    off: "Off: a new model only shows up here after you update Codex yourself.",
    failed: "The last update of Codex did not work. Botloft tries again by itself.",
  },
};
