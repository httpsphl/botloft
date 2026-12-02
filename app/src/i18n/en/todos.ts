// An agent's list of steps (spec 45): the card over the composer while it
// works, the line that ends a turn and its line in the lists.

export const todos = {
  /** The card's name for screen readers. */
  label: (bot: string) => `What ${bot} is working on`,
  title: "Tasks",
  count: (done: number, total: number) => `${done} of ${total} done`,
  fold: "Hide the list",
  unfold: "Show the list",
  states: {
    pending: "to do",
    in_progress: "in progress",
    completed: "done",
  },
  /** A step under way when the turn ended. */
  stopped: "where it stopped",
  /** The line at the end of a turn that changed the list. */
  summary: (done: number, total: number) =>
    done === total
      ? total === 1
        ? "1 task done"
        : `All ${total} tasks done`
      : `${done} of ${total} tasks done`,
  /** In the conversation list and on Home: how many are done, and the step under way. */
  line: (done: number, total: number, text: string) => `${done}/${total} · ${text}`,
};
