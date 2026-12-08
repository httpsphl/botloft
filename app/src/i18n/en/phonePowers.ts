// What a phone with its PIN on may do more (spec 28.5, 28.13). "Allow
// always" and "Only this time" come from `chat.approval`.

export const phonePowers = {
  /** A request that waits for the computer, with the PIN off here. */
  needsPin: "With a PIN on this phone, you could also allow this from here. Turn it on in More.",
  /** The same, with the PIN on but the computer's switch off. */
  offHere: "Your computer is set so this phone cannot allow this. You can change it there.",
  pinTitle: "Your PIN, to go on",
  pinWhy: "This counts as if you were at the computer, so it asks for your PIN again.",
  confirm: "Go on",
  checking: "Checking…",
  /** The agent's mode, in its sheet, when it cannot change from here. */
  modeNeedsPin:
    "With a PIN on this phone, you could change the mode from here. Turn it on in More.",
  modeOffHere:
    "Your computer is set so this phone cannot change the mode. You can change it there.",
};
