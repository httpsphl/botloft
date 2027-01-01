// The public site (spec 39), one page per language made when it is built.
// It speaks to people who have not met Botloft yet: plain words, each
// agent is an "agent" and what runs it is the "engine". What the agents say
// in the page's demos is in siteDemos.ts.

import { siteDemos } from "./siteDemos";
import { sitePolicy } from "./sitePolicy";

export const site = {
  meta: {
    title: "Botloft: your AI agents, always on, working together",
    description:
      "A desktop app, free for personal use, that keeps a crew of AI agents running on your computer, on Claude Code, Antigravity or Codex. They pass work to each other, keep going after you close the window and ask before they act.",
  },
  skip: "Skip to the content",
  nav: {
    label: "Sections",
    features: "Features",
    how: "Get started",
    privacy: "Privacy",
    faq: "Questions",
    github: "GitHub",
    language: "Language",
  },
  download: {
    windows: "Download for Windows",
    macos: "Download for macOS",
    linux: "Download for Linux",
    phone: "Get it on your computer",
    short: "Download",
    all: "All downloads",
    windowsFile: "Windows 10 or 11",
    macosFile: "macOS, Apple Silicon (preview)",
    debFile: "Linux .deb (preview)",
    appImageFile: "Linux AppImage (preview)",
  },
  hero: {
    badge: "Free for personal use · Windows, Linux and macOS",
    title: "Your AI agents, always on, working together.",
    lead: "Botloft keeps a crew of agents running on your computer, each on the AI you choose: Claude Code, Antigravity or Codex. They pass work to each other, keep going after you close the window and ask you before they act.",
    needs: "Botloft installs the AI you choose. You sign in with your own plan.",
    needsLink: "How it works",
    demo: "A crew at work in Botloft: Scout asks to use a website, finds sources and hands them to Writer",
  },
  facts: {
    label: "In short",
    items: [
      "Runs on your computer",
      "Keeps going when you close it",
      "Asks before it acts",
      "Claude Code, Antigravity, Codex",
      "Free for personal use",
    ],
  },
  cards: {
    title: "A crew that works while you do something else",
    lead: "Each agent has its own folder, memory and conversation. You talk to each one like in a chat app, and you decide what they may do.",
    browser: {
      title: "Watch them work",
      body: "See every page an agent opens, live, and take control to sign in for it.",
    },
    ask: {
      title: "You decide what they may do",
      body: "A command, a file edit, a new website: a card asks you first, unless you told that agent it may.",
    },
    handoff: {
      title: "They hand work to each other",
      body: "Agents send each other messages and tasks. Every one is saved before it goes and retried until it arrives.",
    },
    routines: {
      title: "Routines on a schedule",
      body: "Weekday mornings, every two hours or any schedule. Or a shortcut you run with one click.",
    },
    phone: {
      title: "From your phone",
      body: "Approve, answer and chat from anywhere, sealed end to end between the phone and your computer.",
    },
    maker: {
      title: "The Maker builds for you",
      body: "Ask for crews, agents and routines in your own words. You see the whole plan before anything is made, and Undo takes it back.",
    },
    sleep: {
      title: "Always on, never in the way",
      body: "Agents keep working after you close Botloft. Idle ones sleep, using no memory, and wake with the same conversation.",
    },
  },
  demos: siteDemos,
  policy: sitePolicy,
  also: {
    title: "And more",
    lead: "Small things that make a big difference day to day.",
    items: {
      conversations: {
        title: "Conversations",
        body: "Start a new subject with an agent without losing the old one, and pick up any of them later.",
      },
      tasks: {
        title: "A live checklist",
        body: "While an agent works, you see its steps being ticked off, as it goes.",
      },
      assistants: {
        title: "Assistants on their own",
        body: "An agent doesn't need a crew. Keep a personal assistant for your own tasks.",
      },
      connections: {
        title: "Who talks to whom",
        body: "A map of your agents. Drag to connect them, and choose who may send messages or files to whom.",
      },
      setup: {
        title: "No setup",
        body: "No terminal, no settings file. Botloft installs what it needs and explains in plain words.",
      },
      server: {
        title: "On your own server, too",
        body: "Prefer it running day and night? Install Botloft on a Linux server and use it from the app and your phone.",
      },
    },
  },
  steps: {
    title: "Up and running in three steps",
    items: {
      app: {
        title: "Download Botloft",
        body: "Open it and it sets itself up: there is nothing to configure. It updates itself, too.",
      },
      engine: {
        title: "Choose what your agents run on",
        body: "Claude Code, Antigravity, Codex or a mix. One click installs each one; then sign in once, and your agents run on your plan.",
        byHand: "Or install them by hand:",
      },
      crew: {
        title: "Create your first crew",
        body: "Say what it is for, in your own words, and meet the agents it suggests.",
      },
    },
  },
  engines: {
    title: "Choose the engine",
    lead: "Each agent runs on the AI coding engine you pick for it, installed on your computer and signed in with your own account.",
    claude: {
      title: "Claude Code",
      tag: "Full experience",
      body: "Every feature: asks before each tool, with “always allow”, the live browser, routines and how much of your plan is left.",
    },
    others: {
      title: "Antigravity and Codex",
      tag: "Experimental",
      body: "Turn them on along with Claude Code, or in its place. They chat, ask before they act, take tasks and work in the same crew; some features are not checked on them yet.",
    },
  },
  privacy: {
    title: "Yours, on your computer",
    lead: "Botloft runs on your computer. Your account brings your agents back on any computer, and our server cannot open what it keeps.",
    policy: "Read the privacy policy",
    items: {
      local: {
        title: "No telemetry",
        body: "No ads and no tracking. Besides your account, Botloft uses the network only for updates, your agents' own work and the problem reports and messages to support you choose to send us.",
      },
      sealed: {
        title: "Sealed copies",
        body: "Your agents' copies are sealed with your account's key, which stays on your computers, in your own Google Drive or in a recovery code. The server cannot open them.",
      },
      keys: {
        title: "Keys stay out of the chat",
        body: "When an agent needs a password or a token, you type it in a hidden field. It never goes into the chat.",
      },
      updates: {
        title: "Signed updates",
        body: "Every update is signed with Botloft's own key, and the app checks it before installing anything.",
      },
    },
  },
  faq: {
    title: "Questions",
    items: {
      cost: {
        q: "Does Botloft cost anything?",
        a: "For personal use, no: at home, Botloft is free. To use it at work or in a business, ask us first at euphelipelorran@gmail.com. The agents run on the engine you choose with your own account, so they use your plan's limits, and Botloft shows how much of each one is left.",
      },
      window: {
        q: "Do I need to keep the window open?",
        a: "No. The agents run in the background, even after you close Botloft, and start when you sign in to your computer.",
      },
      systems: {
        q: "Which computers does it run on?",
        a: "Windows 10 and 11 (64-bit). Linux (64-bit, .deb or AppImage) and macOS on Apple Silicon run it as a preview; Intel Macs are not supported yet.",
      },
      warning: {
        q: "Why does my computer warn me when I install it?",
        a: "The Windows installer is not code-signed yet, so SmartScreen does not know its publisher: choose “More info”, then “Run anyway”. Apple has not notarized the macOS app either: allow it once in System Settings, Privacy & Security. Updates are signed and checked before they install, and each release lists the SHA-256 of every file.",
      },
      anthropic: {
        q: "Is Botloft made by Anthropic?",
        a: "No. Botloft is an independent project. It uses Claude Code, Antigravity and Codex as installed on your computer and is not affiliated with or endorsed by Anthropic, Google or OpenAI. Their names and logos belong to them and only show what each agent runs on. If one of them is yours and you want it changed or removed, write to us at github.com/httpsphl/botloft/issues.",
      },
    },
  },
  closing: {
    title: "Give your agents a place to work.",
    body: "Free for personal use, and ready in a couple of minutes.",
  },
  missing: {
    title: "This page does not exist",
    body: "The address may be mistyped, or the page has moved.",
    back: "Go to the start",
    meta: "Botloft: page not found",
  },
  footer: {
    links: "Links",
    tagline: "Your AI agents, always on, working together.",
    releases: "Releases",
    license: "License",
    signing: "Code signing policy",
    security: "Security",
    privacy: "Privacy policy",
    notAffiliated: "Not affiliated with Anthropic, Google or OpenAI.",
  },
};

export type SiteMessages = typeof site;
