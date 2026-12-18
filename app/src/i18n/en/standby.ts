// An agent that waits for something it left running (spec 7.11): its line
// at the end of the chat, its sign in the lists and a wait inside a turn.

export const standby = {
  /** Its name and what it means, as a state of `bots.states`. */
  state: {
    label: "Waiting",
    hint: "Waiting a moment for something. It goes on by itself when the time is up.",
  },
  /** The chat's line while the time left is known: "Waiting 8 s". */
  timed: (time: string) => `Waiting ${time}`,
  /** The time is up and it is not back yet. */
  due: "Waiting",
  goesOn: (bot: string) => `${bot} goes on by itself`,
  /**
   * What it left running when nothing says for how long: it may be a wait
   * (a build) or something meant to stay (a preview server), so the words
   * promise no end.
   */
  running: {
    command: "A command is running",
    agent: "A subagent is running",
    remote: "A remote agent is running",
    other: "A task is running",
  },
  since: (time: string) => `since ${time}`,
  whenDone: (bot: string) => `${bot} goes on when it ends`,
  /** A step of a turn that only waits: "Waiting 10 s". */
  step: (time: string) => `Waiting ${time}`,
  stepDone: (time: string) => `Waited ${time}`,
};
