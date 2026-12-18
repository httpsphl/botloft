// Sending a report of a problem, or a message, to the people who make
// Botloft (spec 52). The owner can read everything that goes before it goes.

export const support = {
  /** The button on the screens that broke. */
  sendReport: "Send report",
  /** The box's title, by what it sends. */
  title: { problem: "Report this problem", message: "Message to support" },
  /** One line under the title of the report on a screen that broke. */
  problemIntro:
    "Botloft ran into a problem. Send it to the people who fix it. Nothing is sent until you click Send.",
  /** The Settings page (spec 52.4). */
  settings: {
    name: "Support",
    title: "Talk to support",
    intro: "Write to the people who make Botloft.",
    answerAt: (email: string) => `If there is an answer, it arrives by e-mail, at ${email}.`,
    /** When the account's e-mail is not known. */
    answerByMail: "If there is an answer, it arrives by e-mail, at your account's address.",
  },
  /** The sentence that opens Details on the screens that broke. */
  detailsNote: "Technical text, in English, for whoever fixes it.",
  box: {
    noteProblem: "What were you doing?",
    noteProblemHint: "Optional. A few words help whoever fixes it.",
    noteMessage: "Your message",
    noteMessageHint: "A question, an idea or a problem: write what you need.",
    includeDetails: "Include technical details",
    whatGoes: "What goes along",
    nothingTechnical: "Only your message and your language go, with no technical details.",
    emailNote:
      "Your account's e-mail goes along, so the answer can reach you. Botloft adds no conversation, file or key; an error's text may, rarely, repeat something that was on screen, which is why you can read it all before sending.",
    send: "Send",
    sending: "Sending…",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Could not copy. Select the text under “What goes along” and copy it yourself.",
    /** When copying failed and no technical text is shown: only the note is there. */
    copyFailedNote: "Could not copy. Select your message and copy it yourself.",
    sent: "Sent. If there is an answer, it arrives in your account's e-mail.",
  },
  /** Why a send failed, by the reason the service gave; `other` for any not listed. */
  failures: {
    offline: "Could not reach your account's server. Check the internet and try again.",
    rate_limited:
      "Too many sends in a short time. Try again later; use Copy so you do not lose the text.",
    mail_failed: "The server could not pass your message on. Try again in a moment.",
    no_support:
      "Sending to support is not available in this Botloft. Use Copy so you do not lose the text.",
    not_signed_in: "Sign in to your Botloft account, then send again.",
    signed_out: "Your account signed out of this computer. Sign in again, then send again.",
    no_server:
      "This Botloft is not linked to an account, so there is nowhere to send it. Use Copy so you do not lose the text.",
    cloud_error:
      "Sending is not available right now. Try again later; use Copy so you do not lose the text.",
    too_big: "This is too long to send. Shorten your note and try again.",
    bad_report: "There is nothing to send yet. Write your message first.",
    unreachable:
      "Could not connect to Botloft to send this. Copy the text, reload the window and try again.",
    other: "It could not be sent. Try again, or copy the text.",
  },
};
