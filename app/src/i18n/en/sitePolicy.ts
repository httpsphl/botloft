// The site's privacy policy (spec 39.7), one page per language. Google's
// sign-in screen links to it, so it says what the Google sign-in reads and
// what Botloft does with it (spec 47.3, 47.8). In a paragraph,
// `[words](https://...)` is a link.

export type PolicyKey =
  | "who"
  | "computer"
  | "account"
  | "sealed"
  | "google"
  | "phone"
  | "others"
  | "keep"
  | "site"
  | "choices"
  | "changes"
  | "contact";

export interface PolicySection {
  title: string;
  /** Paragraphs, in order. */
  body: string[];
  /** A list after the first paragraph. */
  list?: string[];
}

const sections: Record<PolicyKey, PolicySection> = {
  who: {
    title: "Who we are",
    body: [
      "Botloft is an independent project by Phelipe Lorran, with its code public on [GitHub](https://github.com/httpsphl/botloft). “We” on this page means the project and the account server it runs at botloft.comitium.com.br. Botloft is not affiliated with Anthropic, Google or OpenAI.",
    ],
  },
  computer: {
    title: "On your computer",
    body: [
      "Your agents, their chats, files, memory and keys live in Botloft’s folder on your computer. Botloft has no telemetry, no ads and no tracking.",
      "Besides your account, it uses the network to check for updates (on GitHub) and for your agents’ own work: what they send to the engine you chose (Claude Code, Antigravity or Codex), under that provider’s own terms, and the websites and tools they use.",
      "A problem report or a message to support leaves your computer only when you click Send, and you can read the whole text first. It carries Botloft’s version, your system, your language, the app’s theme, Claude Code’s version, the kind of page you had open (never its name), the time, what broke (technical text), what you wrote and your account’s e-mail, so we can answer. Botloft adds no conversation, file or key to it; the technical text of an error may, rarely, repeat something that was on your screen, which is why you can read it all before sending.",
    ],
  },
  account: {
    title: "Your account",
    body: [
      "Botloft asks you to sign in, with Google or with a link sent by e-mail, so your agents can come back on any computer you use. The server keeps:",
      "It never keeps a password: there is none.",
    ],
    list: [
      "your e-mail address, and the name and picture you give the account (with Google, your Google name and picture to start with);",
      "with Google, the number that tells Google accounts apart, so the same person always signs in to the same account;",
      "the computers and phones you signed in, with their names and when each was last used;",
      "light copies of your crews, agents, settings, routines, logos and memory, sealed on your computer, with their size, date and the computer that sent them (chats and files are not in them);",
      "a short fingerprint of your copy key, never the key, and, if you made a recovery code, your copy key sealed with that code;",
      "while a new computer asks one of yours for the copy key, the request and its sealed answer, for at most 10 minutes.",
    ],
  },
  sealed: {
    title: "What the server cannot see",
    body: [
      "Each copy is sealed on your computer with your account’s copy key before it is sent. That key stays on your computers, in a hidden folder of your own Google Drive (if you sign in with Google), or in a recovery code only you keep. The server never receives it, so it cannot open your copies, and neither could anyone who took the server.",
      "When a new computer asks for the key, both computers show the same six-digit code. A request forged or changed on the way would show a code that does not match.",
    ],
  },
  google: {
    title: "Signing in with Google",
    body: [
      "If you choose Google, Botloft asks Google for your name, e-mail address and picture, and for permission to keep files in a hidden folder of your Google Drive that only Botloft can use (the app data folder). It cannot see any other file in your Drive.",
      "Botloft keeps your copy key there, so a new computer you sign in can open your copies. Your name and picture show in Botloft and on your other computers; your e-mail address identifies your account.",
      "If you ask for a full backup, it goes to a hidden folder like that one: your agents, their conversations, files and memory, sealed on your computer with your copy key before they leave. Each backup carries the name of the computer that made it and the date. On Google’s page you choose which Google account keeps the backups. It can be one other than your Botloft account, and an account made with an e-mail address can use it too; from that Google account Botloft asks only for its e-mail address and that folder.",
      "Your computer talks to Google directly. Our server receives only Google’s signed proof of who you are and checks it. It never sees your Drive, your full backups, or the access Google gives your computer. That access stays only in your computer’s memory, for an hour at most, and is never saved.",
      "Botloft’s use and transfer to any other app of information received from Google APIs will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. We do not sell it, use it for ads, or let anyone read it.",
      "You can remove Botloft’s access at any time in [your Google Account](https://myaccount.google.com/connections). Each full backup can be deleted in Botloft, in Settings, under History and copies. To erase the key and every backup at once, choose “Delete hidden app data” for Botloft in Google Drive’s settings, under “Manage apps”.",
    ],
  },
  phone: {
    title: "Your phone",
    body: [
      "If you connect a phone, what it and your computer say to each other passes through the server sealed end to end: the server cannot read it, only when they talk and how much. Files your phone sends wait on the server, sealed, until your computer takes them, for at most 2 hours. Alerts reach your phone through its browser’s push service and carry no content.",
    ],
  },
  others: {
    title: "Who else takes part",
    body: [
      "Each of these sees only what it needs for its part, under its own privacy terms:",
      "We share nothing else with anyone, and never sell data.",
    ],
    list: [
      "Hostinger runs the machine the server is on;",
      "Cloudflare carries the site’s traffic and stores the sealed copies and phone files;",
      "Resend delivers the sign-in and confirmation e-mails, and carries the problem reports and messages to support that you send us to our e-mail inbox;",
      "Google, if you sign in with Google or make a full backup in your Drive, and because our e-mail inbox, where the problem reports and messages to support arrive, is at Gmail;",
      "GitHub hosts the code, the downloads and the updates.",
    ],
  },
  keep: {
    title: "How long we keep it",
    body: [
      "Your account stays until you delete it. It keeps its 5 newest copies: each new one removes the oldest. Your Drive keeps the 3 newest full backups: each new one removes the oldest. They are yours and stay there until you delete them, even if you delete the account. The proxy in front of the server keeps visitors’ IP addresses for 7 days, to stop abuse.",
      "Deleting the account, in Botloft’s Settings, under Account, sends a confirmation to your e-mail. Confirming removes the account, its computers and phones and every copy at once. Signing out of a computer removes only that computer’s access; its agents stay on it.",
      "A problem report or a message to support is not stored on the server: it goes by e-mail to the Botloft team’s inbox, at Gmail, where it stays so we can answer you. The server keeps only a count of how many were sent, without the text, for about a day.",
    ],
  },
  site: {
    title: "This site",
    body: [
      "This site has no cookies, no visitor counter and nothing from other companies. Your browser only remembers the language you picked.",
    ],
  },
  choices: {
    title: "Your choices",
    body: [
      "In Botloft you can change your name and picture, see the computers and phones in your account and remove any of them, and delete the account with everything in it. You can also ask us what we keep about you, for a copy of it, or to correct or delete it, wherever you live.",
    ],
  },
  changes: {
    title: "Changes",
    body: [
      "When this page changes, the date at the top changes too. A change in what we keep is also told in the release notes.",
    ],
  },
  contact: {
    title: "Contact",
    body: [
      "Write to us in an [issue on GitHub](https://github.com/httpsphl/botloft/issues) or, for anything private, in a [private report](https://github.com/httpsphl/botloft/security/advisories/new). You can also write to us from the app, in Settings > Support.",
    ],
  },
};

export const sitePolicy = {
  meta: {
    title: "Privacy policy · Botloft",
    description:
      "What Botloft keeps, what its server can and cannot see, and what it does with a Google sign-in.",
  },
  title: "Privacy policy",
  updated: "Last updated on December 18, 2026",
  lead: "Botloft runs on your computer. This page says what leaves it, what our server keeps, what the server cannot see and how to remove it all.",
  sections,
  back: "Back to Botloft",
};

export type SitePolicyMessages = typeof sitePolicy;
