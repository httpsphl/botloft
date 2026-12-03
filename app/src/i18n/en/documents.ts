// Documents an agent shows the owner to read (spec 48): a plan, a decision,
// a report, opened in a reading panel. What the agent writes in them is
// data and never passes through here.

export const documents = {
  /** The name of each kind, on top of the document. */
  kinds: {
    plan: "Plan",
    decision: "Decision",
    report: "Report",
    proposal: "Proposal",
    research: "Research",
    form: "Form",
    other: "Document",
  },
  /** The chat card's region, for screen readers. */
  label: (bot: string, title: string) => `${bot}'s document: ${title}`,
  open: "Open document",
  /** On the chat card while a button, an option or the form waits. */
  awaiting: "Waiting for your answer",
  /** The reading panel's region. */
  panel: (bot: string) => `${bot}'s document`,
  close: "Close",
  wide: "Make wider",
  narrow: "Make narrower",
  /** Under the title: who wrote it and when. */
  byline: (bot: string, time: string) => `By ${bot} · ${time}`,
  contents: "In this document",
  /** What a highlight's tone means, for screen readers. */
  tones: {
    info: "Note",
    success: "Good news",
    warning: "Warning",
    danger: "Risk",
  },
  recommended: "Recommended",
  choose: "Choose this",
  pros: "For",
  cons: "Against",
  steps: {
    todo: "To do",
    doing: "In progress",
    done: "Done",
  },
  /** A checklist item, for screen readers. */
  checked: (text: string) => `Done: ${text}`,
  unchecked: (text: string) => `Not done: ${text}`,
  /** The conversation-list line for a document. */
  activity: (title: string) => `Document: ${title}`,
  /** On a saved page, the option the owner chose. */
  chosen: "Chosen",
  /** Saving a document as a file (spec 48.6). */
  save: "Save",
  saving: "Saving…",
  asHtml: "Web page (HTML)",
  asPdf: "PDF",
  saveFailed: "Could not save the document",
  noBrowser:
    "Botloft makes the PDF with Microsoft Edge or Google Chrome, and found neither on this computer. Save it as a web page instead.",
  /** The last line of a saved page. */
  madeBy: (bot: string, date: string) => `Made by ${bot} in Botloft · ${date}`,
  /** The documents of an agent, to find one again (spec 48.5). */
  show: "Show documents",
  hide: "Hide documents",
  heading: "Documents",
  all: "All documents",
  empty: (bot: string) => `${bot} has not shown you any document yet`,
  emptyHint: "Plans, decisions and reports it puts together for you show up here, to read again.",
  loadFailed: "Could not load the documents",
  /** A picture whose file cannot be read any more. */
  imageGone: (name: string) => `${name} is not there any more`,
};
