// Questions the bots ask the owner (spec 23) and notes they leave them
// (23.10): the card in a bot's chat and on the home. What the
// bots ask or tell is data and never passes through here.

export const questions = {
  card: {
    asks: (bot: string) => `${bot} asks`,
    /** The card's head on the home, under the bot's name. */
    question: "Question",
    pick: "Pick an answer",
    answerLabel: (bot: string) => `Your answer to ${bot}`,
    placeholder: "Write your answer",
    /** Under the ready answers. */
    otherPlaceholder: "Or write another answer",
    send: "Answer",
    /** Under the question: how things stay until the owner answers. */
    meanwhile: "Meanwhile:",
    recommended: "recommended",
    recommendedBy: (bot: string) => `${bot} would pick this one`,
    /** Teaching the bot with the answer (spec 23.11). */
    teach: "Don't ask me this again",
    teachHint: (bot: string) =>
      `Then just answer: ${bot} keeps it all in its memory and, next time, decides without asking.`,
    lessonLabel: (bot: string) => `What ${bot} needs to know to decide without asking`,
    lessonPlaceholder:
      "Anything it needs to know? For example: casual on Instagram, formal by e-mail",
    sendAndTeach: "Answer and teach",
    teachFailed: (bot: string) =>
      `Your answer went through, but ${bot} could not keep it in its memory`,
    answeredAndTaught: "You answered and taught",
    taught: "Kept in its memory, so it does not ask this again.",
    dismiss: "Dismiss",
    dismissHint: (bot: string) =>
      `Closes the question without telling ${bot}. To let it know, answer instead.`,
    dismissHintWaiting: (bot: string) =>
      `Closes the question without telling ${bot}. The step it asked about stays undone; to let it go on, answer.`,
    answered: "You answered",
    dismissed: "Dismissed without an answer",
    answerFailed: "Could not send the answer",
    dismissFailed: "Could not dismiss the question",
    /** A note the bot left (spec 23.10): it asks nothing. */
    tells: (bot: string) => `${bot} left you a note`,
    /** The note card's head on the home, under the bot's name. */
    note: "Note",
    replyLabel: (bot: string) => `Your reply to ${bot}`,
    replyPlaceholder: "Reply, if you want",
    reply: "Reply",
    seen: "Seen",
    seenHint: (bot: string) => `Closes the note. Writing to ${bot} in its chat closes it too.`,
    replied: "You replied",
    wasSeen: "Seen",
    seenFailed: "Could not close the note",
  },
  /** Who asked and from which crew, on the home (spec 23.5). */
  entry: {
    openChat: (bot: string) => `Open the chat with ${bot}`,
    inCrew: (crew: string) => `in ${crew}`,
  },
  /** The conversation-list line for a question the bot asked. */
  activity: (text: string) => `Question: ${text}`,
  /** The conversation-list line for a note the bot left. */
  noteActivity: (text: string) => `Note: ${text}`,
};
