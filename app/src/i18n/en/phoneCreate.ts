// Making an agent or a routine from the phone (spec 28.19), with the PIN's
// powers. The fields' own words come from the computer's dialogs.

export const phoneCreate = {
  /** The "+" at the top of Chats and of Routines. */
  newAgent: "New agent",
  newRoutine: "New routine",
  crew: "Crew",
  /** No crew: an assistant with a crew of its own (spec 46.3). */
  noCrew: "None (an assistant)",
  color: "Color",
  colorAuto: "Any",
  create: "Create",
  creating: "Creating…",
  needsPin:
    "With a PIN on this phone, you could create agents and routines from here. Turn on the PIN in More.",
  offHere:
    "Your computer is set so this phone does not create agents or routines. You can change it there.",
  failed: {
    invalid: "Check what you filled in.",
    rate_limited: "Too many at once. Wait a minute and try again.",
    needs_pin: "This needs the PIN's powers. Turn on the PIN in More.",
    failed: "Could not create it. Try again.",
  } as Record<string, string>,
  made: (name: string) => `${name} is ready`,
};
