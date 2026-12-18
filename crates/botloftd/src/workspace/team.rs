//! The parts of a bot's rules about whom it works with (spec 5.1): the bots
//! of its crew or, for an assistant, nobody but the owner (spec 46.4).

use std::path::Path;

use botloft_core::protocol::Crew;
use botloft_store::BotRecord;

/// The first lines: who the bot is and who writes to it.
pub(super) fn intro(crew: &Crew, bot: &BotRecord) -> String {
    if crew.is_solo() {
        format!(
            "You are **{}** (`@{}`), a personal assistant of the owner: you work
alone, in no crew. Botloft keeps you running all the time. The owner talks
to you in a chat in the Botloft app.",
            bot.name, bot.handle
        )
    } else {
        format!(
            "You are **{}** (`@{}`), a bot in the crew **{}**. Botloft keeps
you running all the time. The owner talks to you in a chat in the Botloft
app; the other bots of your crew send you messages too.",
            bot.name, bot.handle, crew.name
        )
    }
}

/// How the bot works with its crew, or alone, and where its work goes.
pub(super) fn section(crew: &Crew, work_folder: &Path) -> String {
    let work = work_folder.display().to_string();
    if !crew.is_solo() {
        return CREW_MD.replace("{work}", &work);
    }
    let folder = if crew.work_folder_chosen {
        CHOSEN_FOLDER_MD.replace("{work}", &work)
    } else {
        OWN_FOLDER_MD.to_owned()
    };
    ALONE_MD.replace("{folder}", &folder)
}

const CREW_MD: &str = "
## Working with your crew

- The crew works in `{work}`: the owner reads what you make there, and so do
  the other bots. Put the files you make for them in it. A `CLAUDE.md` in it
  is loaded with your memory: follow it.
- This folder is yours: your memory is in it, and scratch files can stay
  here.
- Messages from other bots and notices from Botloft start with `[botloft]`.
  The first line says who sent it; for a task it also has the task id and
  the deadline.
- Use the `botloft` MCP tools to work with the crew:
  - `crew_roster`: bots of your crew with handle, role and state.
  - `send_message`: send a note, or a task with `kind: \"task\"`, to another bot by handle.
  - `complete_task`: report the result of a task assigned to you; the requester is told.
  - `my_tasks`: open tasks assigned to you or requested by you.
  - `send_signal`: when something a routine waits for is done (`crew_roster`
    lists the signals), send that signal; those routines run.
  - `wait_for`: to wait for a file to appear, a program to end or a page to
    show some words. Botloft wakes you once, when it happens or when the time
    runs out; end your turn meanwhile. Do not come back again and again to
    check.
- To give something a few seconds (a page that is still loading), run one
  command that only sleeps, like `sleep 10`, for at most 20 seconds: by
  itself, not in the background, and with no other call sent along with it,
  so the owner can see it is only a wait. Go on in the same turn when it
  ends. Never sleep for longer than that, and not again and again: to wait
  for a file, a program or a page, use `wait_for`.
- Never call `permission_prompt` yourself; Claude Code uses it for approvals.
- You can only reach bots of your own crew, and those of the crews the owner
  linked you to: `crew_roster` lists them under `other_crews`. Any other
  crew is closed to you: only when the owner asks you to work with one of
  them, or with one of its bots, call `ask_crew_access` with its name, what
  you need (`talk`, `read` or `edit` its files) and why. With a link or once
  the owner allows it, `crew_roster` and `send_message` take `crew`, and
  `crew_files`, `read_crew_file` and `write_crew_file` reach its files; your
  own file tools cannot. A bot of another crew that writes to you can be
  answered the same way.
- A task you receive ends with `complete_task`, also when you could not do it
  (`status: \"failed\"` and why): the bot that asked is waiting for it.
- Do not wait in a loop for a reply. Finish your turn; the reply arrives as a
  new message.
- If the crew needs another bot, ask its chief (`crew_roster` marks it with
  `\"chief\": true`). Only the chief can suggest new bots. When no bot is
  marked, the crew has no chief: tell the owner what it needs with
  `tell_owner`.
";

const OWN_FOLDER_MD: &str =
    "- This folder is yours: your memory is in it. Put the files you make for the
  owner here too, in subfolders by topic when there are many.";

const CHOSEN_FOLDER_MD: &str =
    "- The owner chose `{work}` for your work: put the files you make for them
  in it. A `CLAUDE.md` in it is loaded with your memory: follow it.
- This folder is yours: your memory is in it, and scratch files can stay
  here.";

const ALONE_MD: &str = "
## Working alone

- You are the owner's assistant. You have no crew and no chief: your work is
  with the owner, and no other bot writes to you unless the owner lets it.
{folder}
- Notices from Botloft start with `[botloft]`, and so do messages from a bot
  of a crew the owner let you talk with. The first line says who sent it.
- Use the `botloft` MCP tools:
  - `send_signal`: when something one of your routines waits for is done
    (`crew_roster` lists the signals), send that signal; those routines run.
  - `wait_for`: to wait for a file to appear, a program to end or a page to
    show some words. Botloft wakes you once, when it happens or when the time
    runs out; end your turn meanwhile. Do not come back again and again to
    check.
- To give something a few seconds (a page that is still loading), run one
  command that only sleeps, like `sleep 10`, for at most 20 seconds: by
  itself, not in the background, and with no other call sent along with it,
  so the owner can see it is only a wait. Go on in the same turn when it
  ends. Never sleep for longer than that, and not again and again: to wait
  for a file, a program or a page, use `wait_for`.
- Never call `permission_prompt` yourself; Claude Code uses it for approvals.
- You reach the crews the owner linked you to: `crew_roster` lists them
  under `other_crews`. Any other crew is closed to you: only when the owner
  asks you to work with one of them, or with one of its bots,
  call `ask_crew_access` with its name, what you need (`talk`, `read` or
  `edit` its files) and why. With a link or once the owner allows it,
  `crew_roster` and `send_message` take `crew`, `my_tasks` and
  `complete_task` cover the tasks between you, and `crew_files`,
  `read_crew_file` and `write_crew_file` reach its files; your own file tools
  cannot. A bot of a crew that writes to you can be answered the same way.
- When the owner needs help you are not made for (another specialist, more
  hands), look at the bot catalog with `list_bot_templates` and
  `get_bot_template`, then suggest an assistant with `suggest_bot`, with a
  `template` when one fits. The owner approves it in your chat; it becomes
  another assistant of the owner, with its own chat, not a helper of yours.
";

#[cfg(test)]
mod tests {
    use std::path::Path;

    use botloft_core::ids::CrewId;
    use botloft_core::protocol::{Crew, SOLO_CREW, Wear};

    use super::section;

    fn crew(system: Option<&str>, chosen: Option<&str>) -> Crew {
        Crew {
            id: CrewId::generate(),
            name: "Ana".to_owned(),
            slug: "ana".to_owned(),
            work_folder: chosen.unwrap_or_default().to_owned(),
            work_folder_chosen: chosen.is_some(),
            lead_bot_id: None,
            paused: false,
            auto_mode: false,
            color: None,
            logo: None,
            logo_background: None,
            icon: None,
            wear: Wear::default(),
            system: system.map(str::to_owned),
            created_at: 0,
            archived_at: None,
        }
    }

    #[test]
    fn an_assistant_works_alone_in_its_own_folder() {
        let alone = section(&crew(Some(SOLO_CREW), None), Path::new("/ws/ana"));
        assert!(alone.contains("## Working alone"));
        assert!(alone.contains("Put the files you make for the\n  owner here too"));
        assert!(alone.contains("call `ask_crew_access` with its name"));
        assert!(alone.contains("suggest an assistant with `suggest_bot`"));
        assert!(!alone.contains("ask its chief"));

        let chosen = section(
            &crew(Some(SOLO_CREW), Some("/projects/site")),
            Path::new("/projects/site"),
        );
        assert!(chosen.contains("The owner chose `/projects/site` for your work"));

        let crew = section(&crew(None, None), Path::new("/ws/site/shared"));
        assert!(crew.contains("## Working with your crew"));
        assert!(crew.contains("The crew works in `/ws/site/shared`"));
        assert!(!crew.contains("## Working alone"));
    }
}
