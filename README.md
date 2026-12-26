<p align="center">
  <img src="docs/assets/mark.png" width="120" alt="The Botloft mark: a small white sparkle in mid-jump, leaning back and looking up">
</p>

<h1 align="center">Botloft</h1>

<p align="center">
  <b>Your AI agents, always on, working together.</b><br>
  A crew of AI agents on your own computer. They hand work to each other, keep going after you
  close the window and ask before they act.
</p>

<p align="center">
  <a href="https://github.com/httpsphl/botloft/releases/latest"><img src="https://img.shields.io/github/v/release/httpsphl/botloft?label=release&color=ff7a59" alt="Latest release"></a>
  <a href="https://github.com/httpsphl/botloft/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/httpsphl/botloft/ci.yml?branch=main&label=CI" alt="CI status"></a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20Linux%20%7C%20macOS-0078d4" alt="Windows, Linux and macOS">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-3b3b38" alt="FSL-1.1-ALv2 license"></a>
</p>

<p align="center">
  <a href="https://botloft.comitium.com.br"><b>Website</b></a>
  &nbsp;·&nbsp;
  <a href="#download"><b>Download</b></a>
  &nbsp;·&nbsp;
  <a href="#highlights">Highlights</a>
  &nbsp;·&nbsp;
  <a href="#why-botloft">Why Botloft</a>
  &nbsp;·&nbsp;
  <a href="#everything-it-does">Everything it does</a>
  &nbsp;·&nbsp;
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <img src="docs/assets/demo-crew.gif" width="880" alt="A crew at work: Scout is asked for three sources on sourdough starters, asks to use the browser on a site, is allowed, reports what it found and sends Writer a task, while the crew watches from the top of the window">
</p>

Botloft keeps a crew of agents running on your computer, each on the AI you choose:
[Claude Code](https://code.claude.com), [Antigravity](https://antigravity.google) or
[Codex](https://developers.openai.com/codex) (the last two are experimental), all in the same crew
if you like. Each agent has its own folder, memory and conversation. You talk to each one like in a
chat app, they pass work to each other, and you decide what they may do.

## Download

<table>
  <tr>
    <th width="33%">Windows 10 and 11</th>
    <th width="33%">macOS (Apple Silicon)</th>
    <th width="33%">Linux</th>
  </tr>
  <tr>
    <td align="center"><a href="https://botloft.comitium.com.br/download/windows"><b>Installer</b></a> · 20 MB</td>
    <td align="center"><a href="https://botloft.comitium.com.br/download/macos"><b>.dmg</b></a> · 13 MB · preview</td>
    <td align="center"><a href="https://botloft.comitium.com.br/download/linux-deb"><b>.deb</b></a> · <a href="https://botloft.comitium.com.br/download/linux-appimage"><b>AppImage</b></a> · preview</td>
  </tr>
</table>

Open Botloft, sign in with Google or your e-mail, and it sets itself up, with nothing to configure,
and it updates itself. You choose what your agents run on: Claude Code, Antigravity, Codex or more
than one. One click installs what is not on your computer yet; then you sign in once with your own
account, and your agents run on your plan. Every file is also on the
[releases page](https://github.com/httpsphl/botloft/releases/latest); [Get started](#get-started)
has the details for each system.

## Highlights

<table>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/assets/demo-browser.gif" width="640" alt="Scout's browser, live: it types sourdough starter in a recipe site's search box and opens the results, with a Take control button below">
      <br><b>Watch them work.</b> See every page an agent opens, live, and take control to sign in for it.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/demo-ask.gif" width="100%" alt="A card in the chat: Writer wants to run npm run build. Allow is pressed, and Writer says the build passed and the draft is ready for review">
      <br><b>You decide what they may do.</b> A command, a file edit, a new website: a card asks you
      first, unless you told that agent it may.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/demo-handoff.gif" width="100%" alt="Scout sends Writer a task, Draft Friday's post, and Writer starts working">
      <br><b>They hand work to each other.</b> Messages and tasks between agents are saved before they
      go and retried until they arrive.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/demo-routines.gif" width="100%" alt="Three routines: Morning summary on weekdays at 8:00 runs and shows Done, next to a link check every 2 hours and weekly numbers on Mondays">
      <br><b>Routines on a schedule.</b> Weekday mornings, every two hours or any schedule, or a
      shortcut you run with one click.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/demo-phone.gif" width="100%" alt="A phone shows Writer needs you, wants to run npm run build; Allow is tapped and it says Allowed">
      <br><b>From your phone.</b> Approve, answer and chat from anywhere, sealed end to end between
      the phone and your computer.
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/assets/demo-maker.gif" width="640" alt="A white sparkle is asked for a crew for a bakery's online shop, fills in the plan line by line (a crew with a Chief, a designer, a clerk and a routine) and builds it, with Undo">
      <br><b>Your assistant builds for you.</b> Ask your main assistant for crews, agents and
      routines in your own words. You see the whole plan before anything is made, and Undo takes it
      back.
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/assets/demo-sleep.gif" width="520" alt="Two agents asleep and one working; a new message wakes one of them and it starts working">
      <br><b>Always on, never in the way.</b> Agents keep working after you close Botloft. Idle ones
      sleep, using no memory, and wake with the same conversation.
    </td>
  </tr>
</table>

## Why Botloft

- **Light.** A 20 MB installer on Windows (13 MB on macOS), built with Rust and Tauri: one small
  program in the background, the app and your engine.
- **Always on, for real.** The agents live in a background service of your user, not in the window.
  Close Botloft or restart the computer and they pick up where they left off.
- **Yours.** Agents, chats and files stay on your disk, and there is no telemetry. Your account
  brings your agents back on any computer, and their copies are sealed with a key that never
  reaches our server. A problem report goes out only if you click Send.
- **No middleman.** Agents run on the Claude Code, Antigravity or Codex you already use, on your own
  plan: no API key to manage, and no service of ours between them and the engine. On Claude Code,
  the tools you connected on claude.ai work as they are.
- **Crews with walls.** Each crew is a space of its own. Its agents talk to each other, and reach
  another crew only when you allow it.
- **You stay in charge.** Commands, file edits and new websites ask first, unless you said they
  may. Keys go in a hidden field and never into the chat.
- **Windows first.** Made and used every day on Windows, with your desktop apps and an installer
  that needs no administrator. Linux and macOS come as a preview.
- **Free, with its code public.** Use it for anything, at home or at work (see [License](#license)).

## Everything it does

Open an area to see all of it. Areas marked (Windows) work on Windows only for now.

<details>
<summary><b>Your main assistant</b></summary>

- **One assistant that is yours.** Botloft starts with a main assistant, first in the list. It
  introduces itself in the chat, lets you pick its name, and asks before acting, with answers you
  tap.
- **Ideas to start from.** A catalog of things to ask for, by group: tap one, read how it goes,
  and its first message goes to the chat.
- **It follows things for you.** Ask it to watch a price, a parcel, a page or a deadline, or to
  help with a goal. You approve once, and the Following tab shows each one's status, what each
  check found, and Check now, Pause and Resume.
- **News it leaves for you.** What it found or what changed lands in the News tab, to read when you
  like: Like it, Talk about it, or tap the button it left to have it done.
- **It builds your crews.** Ask in your own words, or open the Build crews tab. It works by subject
  in separate conversations (crews, schedule, bills and shopping, research).
- **On the phone too.** Its Chat, News, Following and Ideas tabs work on the phone page.

</details>

<details>
<summary><b>Crews and agents</b></summary>

- **Start a crew from a goal.** Say what the crew is for. Its Chief plans the work and suggests the
  agents it needs; you create each one with a click, or say why not.
- **Pick ready-made agents.** The Agent agency has dozens of agents ready for a job, like a
  developer, a designer, a writer, a researcher or customer support. Add one to a crew with a click
  and change anything about it afterwards. The Chief uses the same list when it suggests an agent.
- **Let your main assistant build for you.** It builds crews, agents and routines from what you
  ask. It shows the whole plan as a card you change before anything is made,
  and Undo takes it back. Bring your Claude Code history or your claude.ai export so it knows your
  projects: you choose what goes and read the whole summary first, with keys, e-mails and numbers
  swapped out.
- **Let it change what you have.** Ask it to make a writer's posts shorter, add an agent to
  a crew or turn a routine off: the card shows each change as before and after. Archiving an agent
  or deleting a routine always asks, and Undo puts everything back.
- **Instructions for all your agents.** Write once what every agent should follow, like the
  language to answer in or how to name files, in Settings > Instructions for all. Agents get it
  the next time they are free, without losing their conversation.
- **Choose per agent.** Which engine and model it uses, how hard it thinks and how much it asks
  before acting. Its details read like a profile: role, instructions, folder and what it may do
  without asking.
- **New models come by themselves.** Botloft updates Claude Code once a day, when no agent is
  working, and shows the models your account has. Agents stay on the version they are on until you
  say so: Botloft tells you when a new one arrives, on Codex and Antigravity too. A Codex from
  OpenAI's own installer is updated the same way while an agent uses it (Windows). You can turn each
  update off in Settings > Agents.
- **See the plan first.** Turn on "Show the plan before long tasks" for an agent and it shows its
  steps before long work. It starts by itself unless you change or cancel it.
- **See inside an agent.** The overview, beside the chat when the window has room, shows what fills
  its conversation, what it left running in the background (and a way to stop it), what changed in
  its git folders and its pull requests' checks.
- **A memory that stays useful.** Agents write their memory as one dated note per line that says
  where it came from, and only your notes count as orders. When an agent's memory passes 200 lines,
  the overview says so, with a button that asks the agent to tidy it.
- **Every version kept.** Each change to an agent's memory or instructions is kept, and Undo brings
  an older one back.
- **They remember what was said.** Agents can search their own past conversations, and when an
  agent's turn fails, its crew's chief hears of it and can have it try again.
- **Assistants of your own.** An agent doesn't need a crew: keep a personal assistant for your own
  tasks, and move it into a crew later if you like.
- **Who talks to whom.** The Connections page draws your agents as a map. Drag from one to another
  to link them, and choose whether each link carries messages, files or both.
- **A live checklist.** While an agent works, its task list shows each step and ticks it off as it
  goes, like Claude Code's own.
- **Crews your way.** Give each crew an icon, and run a crew with or without a chief.
- **Documents, not walls of text.** Plans, decisions and reports arrive as a document you read
  beside the chat, with its contents, steps, pictures and options side by side. Pick an option with
  one click, find an agent's documents again later, and save one as a web page or a PDF.
- **A library of what they made.** The Library, on the left bar, finds every document and file
  your agents made, opens it in place and leads back to the conversation it came from.
- **Make things from any screen.** Create, on the left bar, makes an agent, a crew or a routine
  wherever you are; the Agent agency and your tools are one click away there too.
- **Mascots that show the work.** Each agent's mascot holds what its task needs: a laptop to write
  or run things, a lens to search, a book to read, a cursor on your desktop. It rests when there is
  nothing to do.

</details>

<details>
<summary><b>Chat</b></summary>

- **Chat with every agent.** Replies stream in as they are written. Send images and files, or drop
  them on the chat. Ctrl+K searches every chat and takes you to any agent, crew or part of
  Settings.
- **Several conversations per agent.** Open a new conversation with an agent for a separate
  subject. Each one keeps its own context, runs at the same time as the others and gets a title
  written by AI. They are listed under the agent in the sidebar, and a reply always goes back to
  the conversation that asked.
- **Stop an agent.** While an agent works, a Stop button takes the place of Send. The turn ends
  where it was, and a request still waiting for you is denied.
- **Run a skill by name.** Type `/` at the start of a message: a menu lists the agent's skills and
  the commands of its plugins, with what each one does, and narrows as you type.
- **Approve or deny.** When an agent wants to run a command, edit a file or open a website, a card
  asks you first, unless you told that agent it may. Each file edit shows how many lines it added
  and removed, and opens to its diff.
- **Fewer questions, easier answers.** Agents settle what they can by themselves and ask only what
  needs you, in short replies. A question comes with its choices as buttons, the one the agent
  would pick first, and what it does meanwhile, even in a routine at night. Tick "Don't ask me this
  again" and the agent keeps your answer in its memory. Choices written in a reply become buttons
  too, and a 👍 or 👎 answers a yes-or-no question at once.
- **Waiting, not stuck.** When an agent gives a page a few seconds, the chat says so with a
  countdown and its mascot stays awake until it goes on.
- **See what they made.** Sounds, videos and pictures an agent made play and open right in its
  chat. The files panel says what each file is, with thumbnails for pictures.
- **Cards and notes.** Agents can show a table, a chart, buttons or a short form in the chat, and
  your choice goes back to them. They can also leave you a note that needs no answer.
- **Know when it is really done.** "Finished" comes only at the real end of an agent's work, and
  you can turn it on or off per agent. A call an agent makes again and again is marked in its chat.
- **Keep the chats as long as you want.** For good, a year, 90 or 30 days (Settings > General >
  History). Save a conversation as a Markdown file with Export, and delete an archived one for good.
- **Catch up at once.** Mark every new reply as read from the home, all together or one agent at a
  time, without opening each chat.

</details>

<details>
<summary><b>Working together</b></summary>

- **Messages and tasks between agents.** Every message is saved before it is sent and retried until
  it arrives, or marked as failed so you can retry it.
- **Walls between crews.** An agent reaches another crew only when you allow it: once, for that
  agent, or for the whole crew.
- **A main conversation for each agent.** Messages from other agents, routines and Botloft's
  notices reach it there, in order, together with yours.

</details>

<details>
<summary><b>Browser, desktop and your Chrome</b></summary>

- **The agent's own browser, live.** Watch every page an agent opens and take control to sign in for
  it. Sites that refuse to sign in there, like Google, take one click more: sign in in a real window
  of the agent's browser, close it, and the agent keeps the login.
- **Sign in to a site once.** In Settings > Logins, sign in to a site in a Botloft window and choose
  which agents use that login. Nothing is read from your own browser.
- **Give your own Chrome to an agent.** With the Claude in Chrome extension, an agent on Claude Code
  can use your Chrome and its logins, only after a screen that spells out the risks. Settings >
  Permissions > Chrome shows who has it and who acts in it right now, with Stop.
- **Screens.** Watch the pages an agent designs take shape while it writes them, and open the files
  it made.
- **Your desktop apps (Windows).** An agent can read and use the apps open on your computer, like a
  spreadsheet or an old program with no website, but only those you allow. Seeing an app and using
  it are separate permissions, you watch it live, and Ctrl+Alt+Esc stops every agent on your
  desktop. Botloft itself, terminals, password managers and password fields are never shared.

</details>

<details>
<summary><b>Tools, skills and keys</b></summary>

- **Your claude.ai tools.** The tools you connected on claude.ai, like Google Calendar, Gmail, Drive
  or Notion, work in your agents with the login you made there. Choose which agents use each in
  Settings > Tools; an agent that needs one asks for it in the chat.
- **Tools of your own.** Add any MCP server, like a LinkedIn reader or your company's system, or
  bring the ones you set up in Claude Code. Agents still ask you before using them.
- **Your skills.** Settings > Skills lists the skills in your Claude Code, Codex and Antigravity
  folders and in your claude.ai account, says what each one runs before you give it, and has a
  switch for each agent, on any engine. One switch gives a skill to every agent, and another gives
  every skill to every agent, the ones that come later too.
- **Your Claude Code plugins.** Settings > Plugins gives the plugins on in your Claude Code to
  agents on any engine, with their skills, commands and helpers: one agent at a time, or every
  agent. What a plugin runs by itself (its hooks) runs only in agents on Claude Code. A plugin that
  is too big because of its downloaded packages goes without them, and without its hooks. Mods,
  which could approve an agent's commands in your place, stay in your own Claude Code.
- **Keys stay out of the chat.** When an agent needs a token or password for another service, it
  asks for it by name; you type it in a hidden field and the agent gets it as an environment
  variable.

</details>

<details>
<summary><b>Routines</b></summary>

- **On a schedule.** Weekday mornings, every two hours or any cron schedule, with missed runs and
  overlaps handled.
- **On a signal.** A routine can wait for another agent to say its part is done.
- **As a shortcut.** Run one with a click from the home, the chat or your phone.
- **Wait without spending.** A routine can wait for a file to appear, a program to end or a page
  to change before the agent starts, without using your plan while it waits.
- **Quiet when nothing changed.** A run that finds nothing new ends without bothering you, and after
  failures in a row a routine waits longer between tries and tells you when it works again.
- **Every run on record.** The list of runs says who asked for each one (the schedule, you, a
  signal or the end of a wait), opens its part of the chat and runs it again.

</details>

<details>
<summary><b>Always on</b></summary>

- **They keep going.** Agents keep working after you close Botloft. They start when you sign in,
  come back soon after a crash and keep the computer awake while they work.
- **Past the usage limit.** A turn the plan's limit cut short carries on by itself when the limit
  resets, from where it stopped. With paid extra usage on your Claude account, agents keep working.
- **No stuck turns.** A turn that shows nothing for half an hour is stopped, and the agent is
  restarted if that does not work. An agent's list of steps comes back after a restart.
- **Back by itself.** If another program brings down the page inside Botloft's window (some FPS
  counters do), the window opens again on its own (Windows).
- **Room on the disk.** Settings shows what Botloft takes on disk and frees what is safe to free.
- **They sleep when idle.** Agents that sit idle for a while sleep, so they use no memory, and wake
  with the same conversation when work comes. On a computer with little memory, you can also cap how
  many run at once.
- **Botloft near the clock.** It waits there and tells you when an agent needs you.
- **Your plans' usage.** See how much of the plan of each AI you turned on is left, and when it
  resets, from your account menu.
- **What the agents cost.** Each turn shows its price at API rates, and the usage window adds it up
  by agent, model, day and routine. Your plan does not charge it: it shows what the work is worth.

</details>

<details>
<summary><b>Phone</b></summary>

- **Connect a phone.** Choose "Connect a phone" in Settings > Phone and scan the code
  with your phone's camera: Botloft opens there as a web page you can add to the Home Screen.
- **From anywhere.** Approve requests, answer questions, chat with your agents, send them photos and
  files and run your shortcuts, with a notice when one needs you.
- **Like an app.** Tabs, screens that slide in and sheets from below; the files your agents made,
  the steps of what they are doing with Stop, and their conversations by subject.
- **Run things from there.** Pause an agent or change its model, search your chats, see your plan
  usage, turn routines on and off or run one now, answer an agent's cards, and create a new agent
  or routine. Bigger changes, such as an agent's permission mode, ask for the PIN.
- **Sealed end to end.** What passes between the phone and your computer goes through the server,
  which cannot read it. Anyone holding the phone unlocked can do the same, so you can lock the page
  with a PIN. Checked on Android, not yet on iPhone.

</details>

<details>
<summary><b>Backup and the cloud copy</b></summary>

- **A sealed backup file**, saved wherever you want.
- **A full backup in your Google Drive.** Agents, chats, files and memory, sealed on your computer
  and kept in a hidden folder of the Drive you choose; the 3 newest stay. Restore one on any
  computer, a Mac backup on Windows included. Any Google account can keep it, even a Gmail other
  than the one you sign in with, and you can change it later.
- **Your agents on any computer.** Your account keeps a light copy of your crews, the agents'
  memory and the routines, sent by itself when something changed. Sign in on a new computer and
  your agents come back. The server cannot read the copy: its key stays with you (see the
  [FAQ](#faq)).
- **Your name and photo.** Set them in Settings > Account; with Google they come from your Google
  account.

</details>

<details>
<summary><b>On a Linux server</b></summary>

- **One command to install.** Botloft, Claude Code and a browser for the agents, as a service that
  starts with the server and updates itself (see [On a Linux server](#on-a-linux-server)).
- **The same app.** Connect it with a key from the server: it opens its own SSH tunnel, and files
  you open, save or send cross that connection. Each device has its own key, which you can remove.
- **Each agent in a box.** The agents run as their own system user, apart from Botloft's data.
  Each one sees only its crew's folders and a home of its own, and reaches only the public internet.
- **Sized to the server.** Agents wake as the server's memory allows. You can cap the memory,
  processors and agents awake at once with `sudo botloftd limits`.
- **Before the sign-in ends.** The app warns days before Claude's sign-in for the agents runs out,
  with the command to sign in again.
- **Docker.** An image for Intel/AMD and ARM, with or without a browser.

</details>

Botloft speaks English, Portuguese (Brazil) and Spanish, comes in light, dark and black themes (or
follows your system) and updates itself. When something breaks, an error screen offers Send report,
and Settings > Support takes a message to us: you read the whole text before it goes.

## Screenshots

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.png">
  <img src="docs/assets/hero-light.png" alt="Botloft with the Research crew open: seven agents, each a toy of its own color and shape, with its state and job">
</picture>

<table>
  <tr>
    <td width="50%"><img src="docs/assets/chat-browser.png" alt="Scout's chat with a request to use a website and a voice-over it made, next to the live browser where Scout types sourdough in a recipe site's search box"><br><sub><b>Chat and live browser.</b> Scout asks before using a new site, and you watch it browse.</sub></td>
    <td width="50%"><img src="docs/assets/screens.png" alt="Designer writing a bakery landing page that takes shape in the screens area, with its cursor on the part being written"><br><sub><b>Screens.</b> Designer's pages take shape while it writes them.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/routines.png" alt="The Routines page: what comes up next across every crew, then Scout's routines, a morning summary on weekdays, an inbox check run with a click, a one-time recheck, a wait for a file and a link check every two hours"><br><sub><b>Routines.</b> What your agents do on their own, in every crew, with a Run now button.</sub></td>
    <td width="50%"><img src="docs/assets/connections.png" alt="The Connections page: the crews as a map, with arrows for who may talk to whom and send files, and the list of every link"><br><sub><b>Connections.</b> A map of who talks to whom; drag to link two crews.</sub></td>
  </tr>
</table>

The screenshots and animations show sample crews, not real data.

## Engines

You choose what your agents run on: Claude Code, Antigravity, Codex or any mix of them, each with
its own switch in Settings > Agents and on the first screen. Use only Antigravity, only Codex, or
turn Claude Code off: at least one stays on. Each card says whether Botloft found that engine on
your computer, which version it is and whether you are signed in, and has the button that fixes
what is missing. (In `config.toml` it is `engines = ["claude", "agy", "codex"]`.)

A crew can mix them: a chief on Antigravity can lead agents on Claude Code, and the other way
round. Claude Code is the full experience; Antigravity and Codex are experimental.

Claude Code and Antigravity compare like this:

| | Claude Code | Antigravity (experimental) |
|---|---|---|
| Chat, crew messages, tasks, routines, the live browser | yes | yes |
| Asks you before acting | yes: each tool, with "always allow" | yes, the same; commands you list per agent run without asking |
| Images, stopping it midway, its list of steps | yes | yes |
| Cards, documents, using the apps you allow on your computer | yes | yes |
| Pages it designs | drawn while it writes them | shown when written |
| Model | your plan's default, or one you pick | its own list; the effort is part of the name |
| Conversation size, "Compact", plan usage | yes | yes |
| Several conversations | yes | yes |
| Your skills, by themselves or with `/` | yes | yes |
| Your Claude Code plugins | yes | skills, commands, helpers and programs; not hooks |
| Your main assistant, which builds and changes crews | yes | yes |
| Your own Chrome, your claude.ai connectors | yes | no |
| Isolation between crews | yes | folders are fenced for its file tools, not for commands you allow |

Antigravity needs version 1.5.30 or newer, and uses the sign-in you already have on this computer.

An agent can change engines later: pick a model of another one in the menu below its chat. Its
memory, chat and routines stay, and it takes the last messages of each conversation along.

A Codex agent asks you before it changes a file or runs a command, like Claude Code. You can stop it
midway, follow its list of steps, and see its helpers and the commands it leaves running. It shows
the exact size of its conversation and the use of its plan, has its own model list and effort
picker, understands images, uses the skills and plugins you give it, and can be your main assistant;
it can still read any file.
What Antigravity does not do yet, it does not do yet either. See [spec section 30](docs/spec.md) for
what was checked.

## Get started

1. Download Botloft for your computer, from the [Download](#download) links or the
   [latest release](https://github.com/httpsphl/botloft/releases/latest):
   - **Windows 10 or 11 (64-bit):** `Botloft_<version>_x64-setup.exe`. It installs for your Windows
     user only, with no administrator prompt. The installer is not code-signed yet, so Windows
     SmartScreen may ask you to confirm ("More info", then "Run anyway").
   - **Linux (64-bit, preview):** `Botloft_<version>_amd64.deb` for Debian and Ubuntu, or
     `Botloft_<version>_amd64.AppImage` for other distributions (make it executable first).
   - **macOS on Apple Silicon (preview):** `Botloft_<version>_aarch64.dmg`. Drag Botloft to
     Applications and open it once. Apple has not notarized it yet, so macOS blocks it the first
     time: allow it in System Settings > Privacy & Security > Open Anyway.

   The [code signing policy](docs/code-signing-policy.md) says how releases are made and how to
   check your download.
2. Open Botloft and sign in with Google or a link sent to your e-mail. It sets itself up; there is
   nothing to configure. On a new computer, signing in brings your agents back.
3. On the first screen, turn on what your agents will run on: Claude Code, Antigravity, Codex or
   more than one. If it is not on your computer, click **Install**: a window runs its official
   installer and closes, and then its sign-in opens. Sign in once with your own account. (Each card
   also links to the page on installing it by hand; see [Engines](#engines).)
4. Create your first crew and tell it what it is for, or ask your main assistant for one.

When a new version is out, an **Update available** button shows in the title bar.

On Windows, uninstalling (Settings > Apps) removes the app and stops Botloft from running in the
background. On Linux and macOS, stop it first with
`~/.local/share/Botloft/bin/botloftd service uninstall` (Linux) or
`~/"Library/Application Support/Botloft/bin/botloftd" service uninstall` (macOS), then remove the
app. Your agents and their files stay either way (see
[Where are my agents and their files?](#faq)).

### On a Linux server

Your agents can also live on a Linux server of yours, so they keep working with your computer off.
The app on your computer is still where you see and talk to them. It runs on Debian, Ubuntu, Fedora
and Alpine, on 64-bit Intel/AMD or ARM.

1. On the server, as root or with sudo:

   ```sh
   curl -fsSL https://github.com/httpsphl/botloft/releases/latest/download/install.sh | sh
   ```

   It installs Botloft as a service that starts with the server, Claude Code for the agents and a
   browser for them. Botloft then updates itself every hour, and waits while an agent is working.
2. Sign the agents in to Claude: `sudo -u botloft-agents -i claude auth login`.
3. Run `sudo botloftd pair` and copy the key it shows. In the app, open Settings > General > Where
   your agents run, choose **Connect to a server** and paste it. The app opens its own SSH tunnel
   to the server, and Botloft never listens on the network.

To bring your crews along, save a backup on your computer and restore it once the app is connected
to the server. Docker works too: see [deploy/docker](deploy/docker/README.md). To remove Botloft,
run the same command with `| sh -s -- --uninstall`; add `--purge` to remove the data as well.

## How it works

```mermaid
flowchart LR
  app["Botloft app<br/>Tauri + React"] -- "JSON-RPC over WebSocket<br/>127.0.0.1 only" --> daemon["botloftd<br/>Rust daemon"]
  daemon --> db[("SQLite")]
  daemon -- "stdin and stdout<br/>stream-json" --> agents["One process<br/>per agent"]
  agents -- "Botloft's MCP tools<br/>messages, tasks, requests" --> daemon
```

- **The daemon is the source of truth.** Closing the app never stops an agent. `botloftd` runs as a
  scheduled task of your Windows user, a systemd user service on Linux or a launch agent on macOS:
  it starts when you sign in and comes back soon if it dies.
- **Your engine is the runtime.** Each agent is a real session of the engine you chose (`claude -p`
  for Claude Code, `agy acp` for Antigravity and `codex app-server` for Codex) with its own
  workspace, memory and conversation. There is no custom agent SDK and no API key to manage.
- **Conversations.** Each agent has a main conversation, where your messages, messages from other
  agents and notices from the daemon arrive in order, and can have more, each its own session. What
  it does comes back as a chat: replies, tool use and requests you allow or deny.
- **Durable before delivered.** Every message is written to SQLite before it is sent and retried
  until it is delivered or marked as failed, which you can retry.

The full design, from the protocol to the states of an agent, lives in [`docs/spec.md`](docs/spec.md)
(in Portuguese).

## Privacy and security

- **Local first.** The daemon listens on `127.0.0.1`, and there is no telemetry. Botloft asks you
  to sign in (with Google or a link by e-mail) so your agents come back on any computer. The server
  holds only light copies of your crews and agents, sealed with your account's key, which stays on
  your computers, in your own Google Drive or in a recovery code you keep: the server cannot open
  them. It also passes along what a connected phone and your computer say to each other, sealed end
  to end (see the FAQ). Beyond that, Botloft uses the network for updates (its own,
  Claude Code's and Codex's) and your agents' work: what they send to the engine's provider, and the websites
  and connected tools they use. A problem report or a message to support is sent only when you
  click Send: you can read the whole text first, and Botloft adds no chat, file or key to it.
- **You decide what agents may do.** Per agent: ask before anything, accept edits, plan only, or
  decide on its own what needs your OK. Unless it decides on its own, an agent also asks before its
  first visit to each website.
- **Keys stay out of the chat.** The value of a key never goes into the chat, the database, backups
  or the cloud, and Botloft can find keys already pasted in a conversation and scrub them.
- **Tokens stay safe.** The app authenticates with an owner token readable only by your user
  account. Each agent gets its own token per start, and the daemon keeps only its SHA-256 hash.
- **On your computer, Botloft is not a sandbox.** Every agent runs as your user account, so
  isolation between agents is cooperative: an agent can read other agents' folders if it decides
  to. Give agents only the permissions you would give that engine directly. On a Linux server, each
  agent runs in a box of its own instead (see [Everything it does](#everything-it-does)).

What Botloft sends over the network, what it changes on your computer and how to remove it are in
the [code signing policy](docs/code-signing-policy.md).

## FAQ

<details>
<summary><b>Does Botloft cost anything?</b></summary>

No. Botloft is free to use, at home or at work, and its source code is public (see
[License](#license)). The agents run on the engine you chose, with your own account, so they use
your plan's limits, and Botloft shows how much of each one is left.
</details>

<details>
<summary><b>Do I need to keep the window open?</b></summary>

No. The agents run in the background, even after you close Botloft, and start when you sign in if
you want. Settings has a switch to stop them when you close the app instead.
</details>

<details>
<summary><b>Where are my agents and their files?</b></summary>

Each agent has a folder under `Botloft\<crew>\<agent>` in your home folder (`%USERPROFILE%` on
Windows, `~` on Linux and macOS), and each crew a shared work folder that you can point at a project
of yours. Botloft's own data (SQLite, logs, secrets) is in `%LOCALAPPDATA%\Botloft` on Windows,
`~/.local/share/Botloft` on Linux and `~/Library/Application Support/Botloft` on macOS.
</details>

<details>
<summary><b>What does the account keep, and who can read it?</b></summary>

You sign in with Google or with a link sent to your e-mail; there is no account password. With
Google, Botloft sends our server only Google's proof of who you are, never access to your Google
account. Once signed in, Botloft keeps a light copy of your agents on the server: your crews'
structure, the agents' memory and the routines, not the chats or files. It goes at most once an
hour, only when something changed. Botloft seals it on your computer with your account's key before
sending, so the server stores bytes it cannot open. The key stays on your computers, in a hidden
folder of your own Google Drive that only Botloft sees (if you sign in with Google and allow it),
and in a recovery code if you save one; the server never has it. A new computer gets the key from
your Drive, from one of your computers when you approve it there with a code shown on both screens,
or from your recovery code. Lose all of them and the copies cannot be opened. The server also knows
your e-mail, the name and photo you chose, the computers you signed in on, the phones you connected
(and, if you turn on notices, where to send them), and the size and date of each copy. A connected
phone talks to your computer through the server, sealed end to end with keys only the two of them
have: the server sees when and how much passes, never what, and the notices it sends the phone are
empty. A problem report or a message to support that you send is different: it passes through the
server unsealed and goes on by e-mail to the Botloft team, and the server does not store it. You can
delete the copies or the whole account from the app, and disconnect a phone at any time. The server is this repository's
`botloft-cloud` crate: you can [run your own](docs/cloud-deploy.md) and point the app at it.
</details>

<details>
<summary><b>Why does Windows or macOS warn me when I install it?</b></summary>

The Windows installer is not code-signed yet, so SmartScreen does not know its publisher, and Apple
has not notarized the macOS app, so Gatekeeper blocks its first opening until you allow it. Each
release is built by GitHub Actions from this repository, and updates are signed and checked by the
app before they install. The [code signing policy](docs/code-signing-policy.md) says how releases
are made and how to check a download.
</details>

<details>
<summary><b>Does it run on macOS or Linux?</b></summary>

Yes, as a preview since 0.8.0: Linux (64-bit, `.deb` or AppImage) and macOS on Apple Silicon. Intel
Macs are not supported yet. Windows came first and has had the most use; if something does not work
elsewhere, please [open an issue](https://github.com/httpsphl/botloft/issues). Botloft also runs on a
Linux server, with the app on your computer (see [On a Linux server](#on-a-linux-server)).
</details>

<details>
<summary><b>Is Botloft made by Anthropic?</b></summary>

No. Botloft is an independent project. It uses Claude Code, Antigravity and Codex as installed on
your computer and is not made, sponsored or endorsed by Anthropic, Google or OpenAI. Their names
and logos belong to them and only show what each agent runs on. If one of them is yours and you
want it changed or taken out, [write to us](https://github.com/httpsphl/botloft/issues).
</details>

## Status

Botloft is young (version 0.x) and moves fast: the latest release is
[0.27.0](https://github.com/httpsphl/botloft/releases/tag/v0.27.0) (2026-12-18), and the
[releases page](https://github.com/httpsphl/botloft/releases) says what each version brought. Still
open: a code-signed installer, and checking the phone page on an iPhone.

<details>
<summary><b>Development</b></summary>

Requirements: Rust stable (the MSVC toolchain on Windows), Node.js 24 and pnpm. On Linux, the app
also needs the desktop libraries Tauri uses (on Ubuntu: `libwebkit2gtk-4.1-dev`,
`libayatana-appindicator3-dev`, `librsvg2-dev`, `libxdo-dev`). Running real agents also needs an
engine installed and signed in: Claude Code (the native `claude` executable), Antigravity (`agy`)
or Codex.

```powershell
# Daemon and libraries
cargo build -p botloftd
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --all --check

# Desktop app
cd app
pnpm install
pnpm tauri dev
pnpm dev          # the UI alone in a browser, with a fake daemon and sample crews
pnpm dev:site     # the public site, in the same way
pnpm check        # typecheck + Biome + Vitest
pnpm bundle       # this system's packages with the daemon inside: NSIS, .deb and AppImage, or .dmg
```

Set `BOTLOFT_HOME` to an absolute path such as `$PWD\.dev\home` during development so the daemon
never touches a real installation in `%LOCALAPPDATA%\Botloft`.

The daemon manages its own scheduled task (a systemd user service on Linux, a launch agent on
macOS):

```powershell
botloftd service install     # copy botloftd into the data folder, start it now and at every logon
botloftd service status
botloftd service restart
botloftd service uninstall   # stop it and remove the task; agents and data stay
```

Each data folder gets its own task, so a dev daemon installed with `BOTLOFT_HOME` (or `--home`)
never replaces the real one.

```
crates/botloft-core    domain types, IDs, message envelope, protocol types
crates/botloft-store   SQLite storage and migrations
crates/botloftd        the daemon
crates/botloft-cloud   the account server, the phone page and the public site
app/                   Tauri v2 + React desktop app, phone page and public site
docs/                  specification and ADRs
```
</details>

## Contributing

Contributions are welcome: bug reports, ideas, translations and code. Start with
[CONTRIBUTING.md](CONTRIBUTING.md); issues labeled
[`good first issue`](https://github.com/httpsphl/botloft/labels/good%20first%20issue) are a good
first step. Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## License

Botloft is licensed under the [Functional Source License 1.1, Apache 2.0 future license](LICENSE)
(FSL-1.1-ALv2). In short:

- You may use Botloft for anything, including at work, read and change its code, and send
  contributions.
- You may not offer Botloft, or a copy or a change of it, as a commercial product or service that
  competes with it.
- Two years after each version is released, that version also becomes available under the
  [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

Versions up to 0.9.1 were released under the Apache License 2.0 and stay under it. The
[LICENSE](LICENSE) file is what counts; this summary is not legal advice.

The agents' toys are drawn by [bot-avatars](https://libraries.dev/bots) (MIT License, Jakub
Antalik). The mascot's gestures use [GSAP](https://gsap.com), which comes under its own
[Standard "no charge" License](https://gsap.com/standard-license), not the license above.

The icons of the tools on the Tools page (`app/src/assets/tools`) are the logos of their
services. They belong to their owners, are not covered by the license above, and are there only
to show which service each tool connects to.
