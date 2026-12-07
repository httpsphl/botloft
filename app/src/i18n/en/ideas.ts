// Ideas (spec 49.3): things to ask the main assistant for, each one a
// message that starts the talk in its chat.

export const ideas = {
  tab: "Ideas",
  intro:
    "Things you can ask for. Pick one and it starts in the chat, where the details are settled.",
  suggestions: "Some ideas to start",
  uses: "Uses",
  go: "Let's go",
  sendFailed: "The idea could not be sent",
  /** Ends every starting message: the assistant asks before it works. */
  before: "Before you start, ask me what you need to know.",
  groups: {
    day: "My day",
    computer: "My computer",
    web: "On the internet",
    money: "Bills and papers",
    learn: "Learning and habits",
  },
  kinds: {
    ask: { tag: "Once", how: "It asks you the details in the chat, then does it." },
    routine: {
      tag: "Repeats",
      how: "It asks you the details in the chat, then suggests a routine for you to approve.",
    },
    watch: {
      tag: "Keeps watch",
      how: "It asks you the details in the chat, then suggests how often to check, for you to approve.",
    },
  },
  needs: {
    browser: "its own browser",
    chrome: "your Chrome, with you signed in",
    files: "the folders you point it to",
    desktop: "the programs on this computer, with your permission",
    tools: "a service you turned on in Tools, such as e-mail or calendar",
  },
  items: {
    morningBrief: {
      title: "A summary every morning",
      how: "Your calendar for the day and the e-mails that matter, in a few lines.",
      start:
        "I want a short summary every morning: what is on my calendar and which e-mails need me.",
    },
    inboxSort: {
      title: "Sort my e-mail",
      how: "It separates what needs an answer and drafts the replies for you to review.",
      start:
        "Help me sort my e-mail: show me what needs an answer and draft the replies for me to review.",
    },
    meetingPrep: {
      title: "Get me ready for a meeting",
      how: "Who will be there, what was said before and what to bring, in one document.",
      start:
        "I have a meeting coming and want to arrive ready: who will be there, what was said before and what I should bring.",
    },
    weekPlan: {
      title: "Plan my week",
      how: "Every Monday, a plan with the deadlines and what comes first.",
      start: "I want a plan for my week every Monday, with my deadlines and what comes first.",
    },
    remindMe: {
      title: "Remind me of something",
      how: "A message in the chat at the time you choose.",
      start: "I want you to remind me of something at a set time.",
    },
    tidyFolder: {
      title: "Tidy a folder",
      how: "It shows the plan first, then sorts the files by kind and date.",
      start: "I want to tidy a folder on this computer. Show me the plan before you move anything.",
    },
    findFile: {
      title: "Find a file",
      how: "Tell it what you remember: it looks through the folders you point it to.",
      start: "I am looking for a file and only remember part of it. Help me find it.",
    },
    renameBatch: {
      title: "Rename many files at once",
      how: "Photos, scans, downloads: one naming rule, shown before it is applied.",
      start:
        "I have many files to rename by one rule. Show me how the names will look before you change them.",
    },
    folderCheck: {
      title: "Check a folder every week",
      how: "What came in, what changed and what is taking space.",
      start:
        "I want a check of one folder every week: what came in, what changed and what takes the most space.",
    },
    appChore: {
      title: "A repeated chore in a program",
      how: "Explain it once: it does the steps in the program while you watch.",
      start:
        "There is a repeated chore I do in a program on this computer and I want you to do it for me.",
    },
    research: {
      title: "Research a subject",
      how: "It reads several sources and writes a report with the links.",
      start: "I want you to research a subject and write me a report with the sources.",
    },
    priceWatch: {
      title: "Watch a price",
      how: "It checks the page from time to time and tells you when the price drops.",
      start: "I want you to keep an eye on the price of something and tell me when it drops.",
    },
    pageWatch: {
      title: "Tell me when a page changes",
      how: "A job opening, a notice, tickets: it looks again and tells you what is new.",
      start:
        "I want to know when a page changes. Look at it from time to time and tell me what is new.",
    },
    compare: {
      title: "Compare before I buy",
      how: "A table with the options, the prices and what sets them apart.",
      start:
        "I am about to buy something and want a comparison of the options, with prices and what sets them apart.",
    },
    tripPlan: {
      title: "Plan a trip",
      how: "An itinerary with times, places and what it should cost.",
      start: "Help me plan a trip: an itinerary with times, places and what it should cost.",
    },
    invoices: {
      title: "Gather the month's invoices",
      how: "It collects them in one folder and lists them in a spreadsheet.",
      start:
        "I want the month's invoices and receipts gathered in one folder and listed in a spreadsheet.",
    },
    billsDue: {
      title: "Bills about to be due",
      how: "Every week, what is due in the next days and how much.",
      start:
        "I want a list every week of the bills that are about to be due, with dates and amounts.",
    },
    statement: {
      title: "Understand a statement",
      how: "Give it the file: it groups the spending and shows where the money went.",
      start: "I have a bank or card statement and want to understand where the money went.",
    },
    subscriptions: {
      title: "List my subscriptions",
      how: "What you pay every month, how much it adds up to and what could go.",
      start:
        "I want a list of what I pay every month, how much it adds up to and what I could cancel.",
    },
    formFill: {
      title: "Fill in a boring form",
      how: "In your Chrome, with your account. It stops before sending for you to check.",
      start:
        "I have a long form to fill in on a site. Fill it in with me and stop before sending, so I can check.",
    },
    language: {
      title: "Practice a language",
      how: "A short conversation every day, with your mistakes explained at the end.",
      start:
        "I want to practice a language a little every day, with a short conversation and my mistakes explained.",
    },
    studyPlan: {
      title: "A study plan",
      how: "The subject split into weeks, with what to review and when.",
      start: "I want a study plan for a subject, split into weeks, with what to review and when.",
    },
    summarize: {
      title: "Summarize a long text",
      how: "The main points first, then what is worth reading in full.",
      start: "I have a long text and want its main points, and what is worth reading in full.",
    },
    habit: {
      title: "Keep up a habit",
      how: "It asks how it went on the days you choose and keeps the count.",
      start:
        "I want to keep up a habit. Ask me how it went on the days we agree on and keep the count.",
    },
    draft: {
      title: "Write a document",
      how: "A first version for you to read here, change and save.",
      start: "I need to write a document and want a first version from you to review.",
    },
  },
};
