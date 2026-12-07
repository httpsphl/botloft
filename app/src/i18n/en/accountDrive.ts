// Settings, "Backup": the full backup in the owner's Google Drive (spec 47.11).

export const drive = {
  title: "Full backup in Google Drive",
  intro:
    "Saves everything: conversations, documents, memory, routines, settings and the files in the agents' folders. It stays in a hidden folder of your own Google Drive, locked with your account's key, so neither Google nor Botloft's server can read it. It can be big and take a while.",
  unavailable: "The full backup in Google Drive is not available in this Botloft.",
  chooseAccount:
    "When Google's page opens, choose the Google account that will keep the backups. Any one works, even a Gmail other than your account's e-mail.",
  account: (email: string) => `Backups go to the Google Drive of ${email}.`,
  switchAccount: "Change account",
  switchFailed: "Could not change the account",
  backUp: "Back up now",
  backingUp: "Backing up…",
  preparing: "Preparing…",
  sendingLabel: "Sending the backup",
  sending: (sent: string, total: string) => `Sending… ${sent} of ${total}`,
  done: (size: string) => `Backed up: ${size}.`,
  failed: "Could not make the backup",
  openList: "Restore a backup",
  listTitle: "Backups in your Google Drive",
  loading: "Looking in your Google Drive…",
  none: "No backups in your Google Drive yet.",
  restoreNote:
    "Restoring replaces everything on this computer with the backup. On the other computer the agents keep running: pause them there so routines don't run twice.",
  row: (when: string, size: string) => `${when} · ${size}`,
  rowFromDevice: (device: string, when: string, size: string) => `${device} · ${when} · ${size}`,
  fromHere: "from this computer",
  restore: "Restore",
  bringingLabel: "Bringing the backup down",
  bringing: "Bringing it down…",
  received: (sent: string, total: string) => `Bringing it down… ${sent} of ${total}`,
  remove: "Delete",
  removeTitle: "Delete this backup?",
  removeText:
    "It is deleted from your Google Drive and cannot be brought back. Botloft on this computer stays as it is.",
  googleWaiting: "Finish on Google's page, in your browser. Botloft notices by itself.",
  googleOpenAgain: "Open the page again",
  cancel: "Cancel",
  problem: "Something went wrong",
  reasons: {
    needs_google: "Google did not give access to your Drive. Try again.",
    no_google: "Signing in with Google is not available in this Botloft.",
    no_drive:
      "Botloft cannot use your Google Drive. Drive must stay ticked on Google's page. Try again.",
    no_key: "This computer does not have the key of your copies yet.",
    drive_full: "Your Google Drive is full. Free some space there and try again.",
    offline: "Could not reach Google. Check your connection and try again.",
    google_failed: "Google did not finish. Try again.",
    google_refused: "It was cancelled on Google's page.",
    not_found: "That backup is no longer there.",
  } as Record<string, string>,
};
