// The account gate (spec 47.7): what Botloft asks before anything else.

export const gate = {
  title: "Sign in to Botloft",
  intro:
    "Your account brings your agents back on any computer you sign in to. Their copies are locked with your account's key, and not even Botloft's server can open them.",
  keyTitle: "Bring the key of your copies",
  keyIntro:
    "Your account already has agents saved. To open them here, this computer needs the key from your other computer, or your recovery code.",
  recoveryTitle: "Keep a recovery code",
  recoveryIntro:
    "With it, a new computer opens your copies even when no other is at hand. Keep it somewhere safe, away from this computer.",
  recoveryIntroNoDrive:
    "Botloft did not get your Google Drive, so the key of your copies is only on this computer. With a recovery code, a new computer opens them even when no other is at hand. Keep it somewhere safe, away from this computer.",
  reading: "Reading your account…",
  next: "Continue",
  later: "Do this later",
  looking: "Looking for your agents…",
  bringing: "Bringing your agents…",
  bringingNote: "Botloft restarts once they are here.",
  restoreTitle: "Your account has agents from another computer",
  restoreIntro: (device: string, when: string) =>
    `${device} saved them ${when}. Bring them here in place of the agents on this computer, or keep these.`,
  anotherComputer: "Another computer",
  bringThem: "Bring them here",
  keepThese: "Keep the ones on this computer",
  restoreFailed: "Could not bring the agents",
  copiesFailed: "Could not load the copies of your agents",
  continueWithout: "Continue without bringing them",
};
