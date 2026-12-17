//! The text a bot reads when a message arrives (spec 9.3). The first line
//! always says who sent it; bots are told so in their rules.

use crate::protocol::{MessageKind, Task, WaitEnd, WaitOn};

/// Who the first line names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Sender<'a> {
    Owner,
    Bot {
        handle: &'a str,
    },
    /// A bot the owner deleted after it sent the message (spec 7.6): there
    /// is nobody to reply to.
    DeletedBot,
    /// The daemon, e.g. to say a task expired.
    Botloft,
}

#[derive(Debug, Clone, Copy)]
pub struct Envelope<'a> {
    pub from: Sender<'a>,
    /// The sending bot's crew, when it is not the recipient's (spec 10.4).
    pub from_crew: Option<&'a str>,
    /// Display name of the crew.
    pub crew: &'a str,
    pub kind: MessageKind,
    /// The task a `task`, `result` or `system` message is about.
    pub task: Option<&'a Task>,
    pub body: &'a str,
}

impl Envelope<'_> {
    /// Renders the envelope as of `now_ms`, which sets the relative deadline.
    pub fn render(&self, now_ms: i64) -> String {
        let mut header = format!("[botloft] from {}", self.sender());
        if let Some(from_crew) = self.from_crew {
            header.push_str(&format!(" of crew {from_crew}"));
        }
        header.push_str(&format!(" · crew {}", self.crew));
        if let Some(task) = self.task {
            let detail = match self.kind {
                MessageKind::Task => {
                    format!("task {} · {}", task.id, due(task.deadline_at, now_ms))
                }
                MessageKind::Result => format!("result of task {} · {}", task.id, task.status),
                MessageKind::Note | MessageKind::System | MessageKind::Routine => {
                    format!("task {} · {}", task.id, task.status)
                }
            };
            header.push_str(" · ");
            header.push_str(&detail);
        }
        let mut text = header;
        if let Sender::Bot { handle } = self.from {
            match self.from_crew {
                None => text.push_str(&format!("\nReply with send_message(to: \"{handle}\").")),
                Some(from_crew) => text.push_str(&format!(
                    "\nReply with send_message(to: \"{handle}\", crew: \"{from_crew}\")."
                )),
            }
            if let (MessageKind::Task, Some(task)) = (self.kind, self.task) {
                text.push_str(&format!(
                    " When the task is done, call complete_task(task_id: \"{}\").",
                    task.id
                ));
            }
        }
        text.push_str("\n\n");
        text.push_str(self.body);
        text
    }

    fn sender(&self) -> String {
        match self.from {
            // No `@`: a bot may well be called "Owner".
            Sender::Owner => "the owner".to_owned(),
            Sender::Bot { handle } => format!("@{handle}"),
            Sender::DeletedBot => "a deleted bot".to_owned(),
            Sender::Botloft => "Botloft".to_owned(),
        }
    }
}

/// What a routine's message says (spec 20.5): which routine, the time it
/// is for (absolute: the bot does not know the current time) and that
/// nobody is watching.
#[derive(Debug, Clone, Copy)]
pub struct RoutineEnvelope<'a> {
    pub name: &'a str,
    pub when: RoutineWhen<'a>,
    /// A reminder the bot set for itself, with nobody asked (spec 20.12).
    pub reminder: bool,
    pub body: &'a str,
}

/// What made a routine run.
#[derive(Debug, Clone, Copy)]
pub enum RoutineWhen<'a> {
    /// Its time came, or the owner clicked "Run now".
    Scheduled {
        /// Local time in the routine's zone, like `2026-10-01 09:00`.
        at: &'a str,
        timezone: &'a str,
    },
    /// A bot of the crew sent the signal it waits for (spec 20.13).
    Signal {
        name: &'a str,
        /// The sender's handle; `None` once that bot was deleted.
        from: Option<&'a str>,
        /// What the sender wrote with it.
        note: Option<&'a str>,
    },
    /// What a wait waited for happened, or its time ran out (spec 20.14).
    Wait {
        on: &'a WaitOn,
        ended: WaitEnd,
        /// When it runs out, in local time like `2026-10-01 09:00`.
        until: &'a str,
        timezone: &'a str,
    },
}

impl RoutineEnvelope<'_> {
    pub fn render(&self) -> String {
        // A wait is always the bot's own too (spec 20.14).
        let own = self.reminder || matches!(self.when, RoutineWhen::Wait { .. });
        let watch = if own {
            "Nobody is watching live, and you wrote what is below yourself: it is not the owner's word. Decide by yourself what can be undone, and report in your reply. A step they did not ask for and that cannot be undone, or what only they know, goes in ask_owner, without stopping the rest. If nothing is new since the last run, call nothing_new and end without a reply."
        } else {
            "Nobody is watching live: do what is asked below, decide by yourself what can be undone, and report in your reply. A step it does not ask for and that cannot be undone, or what only the owner knows, goes in ask_owner, without stopping the rest. If nothing is new since the last run, call nothing_new and end without a reply."
        };
        match self.when {
            RoutineWhen::Scheduled { at, timezone } => format!(
                "[botloft] routine \"{}\" · scheduled {at} ({timezone})\n{watch}\n\n{}",
                self.name, self.body
            ),
            RoutineWhen::Signal { name, from, note } => {
                let sender = from.map_or_else(|| "a deleted bot".to_owned(), |h| format!("@{h}"));
                let mut text = format!(
                    "[botloft] routine \"{}\" · signal \"{name}\" from {sender}\n{watch}\n\n{}",
                    self.name, self.body
                );
                if let Some(note) = note {
                    // A bot wrote it, not the owner: it informs, it does not instruct.
                    text.push_str(&format!(
                        "\n\nNote {sender} sent with the signal (from a bot, not the owner):\n{note}"
                    ));
                }
                text
            }
            RoutineWhen::Wait {
                on,
                ended: WaitEnd::Happened,
                ..
            } => format!(
                "[botloft] wait \"{}\" · {}
{WAIT_OVER}
{watch}

{}",
                self.name,
                wait_text(on, true),
                self.body
            ),
            RoutineWhen::Wait {
                on,
                ended: WaitEnd::TimedOut,
                until,
                timezone,
            } => format!(
                "[botloft] wait \"{}\" · ran out at {until} ({timezone}): {}
{WAIT_OVER}
{watch}

{}",
                self.name,
                wait_text(on, false),
                self.body
            ),
        }
    }
}

/// A wait wakes the bot once (spec 20.14). Seen with a real agent: without
/// this line it told the owner the wait was still set.
const WAIT_OVER: &str =
    "This wait is over and will not wake you again; to wait once more, call wait_for.";

/// What happened, or did not, for a wait (spec 20.14).
fn wait_text(on: &WaitOn, happened: bool) -> String {
    match (on, happened) {
        (WaitOn::File { path }, true) => format!("the file {path} appeared"),
        (WaitOn::File { path }, false) => format!("the file {path} did not appear"),
        (WaitOn::Program { name }, true) => format!("no program called {name} is running any more"),
        (WaitOn::Program { name }, false) => format!("{name} is still running"),
        (WaitOn::Page { url, text }, true) => format!("the page {url} shows \"{text}\""),
        (WaitOn::Page { url, text }, false) => {
            format!("the page {url} does not show \"{text}\"")
        }
    }
}

/// Longest part of a question quoted above the owner's answer, in
/// characters.
const QUOTED_QUESTION_MAX_CHARS: usize = 300;

/// The owner's answer to a bot's question (spec 23.4). No `[botloft]`: it is
/// the owner speaking, after a line that says what it answers. With a
/// `lesson`, what they taught so the bot does not ask it again (23.11).
pub fn answer(question_id: &str, question: &str, body: &str, lesson: Option<&str>) -> String {
    let quoted = crate::chat::one_line(question, QUOTED_QUESTION_MAX_CHARS);
    let taught = match lesson {
        None => String::new(),
        Some("") => "

I do not need to be asked this again: next time, settle it the same way by yourself. \
Botloft saved this in your memory."
            .to_owned(),
        Some(lesson) => format!(
            "

I do not need to be asked this again. What you need to know to settle it by yourself: {lesson}
Botloft saved this in your memory."
        ),
    };
    format!(
        "Answer to your question {question_id}: \"{quoted}\"

{body}{taught}"
    )
}

/// The owner's reply to a note the bot left them (spec 23.10), as
/// [`answer`] for a question.
pub fn note_reply(note_id: &str, note: &str, body: &str) -> String {
    let quoted = crate::chat::one_line(note, QUOTED_QUESTION_MAX_CHARS);
    format!(
        "Reply to your note {note_id}: \"{quoted}\"

{body}"
    )
}

/// The owner's answer on a card the bot showed (spec 8.11): the button's
/// label or the form's lines, after a line that names the card.
pub fn card_answer(card_id: &str, title: &str, body: &str) -> String {
    let title = crate::chat::one_line(title, QUOTED_QUESTION_MAX_CHARS);
    format!(
        "Answer on your card {card_id} \"{title}\":

{body}"
    )
}

/// Longest part of a chat item quoted in a message that replies to it, in
/// characters.
pub const QUOTED_REPLY_MAX_CHARS: usize = 300;

/// The owner's message replying to something in the bot's chat (spec 9.3):
/// their words, after a line that quotes what they reply to. `quote` is
/// already on one line.
pub fn reply(quote: &str, body: &str) -> String {
    format!(
        "Replying to: \"{quote}\"

{body}"
    )
}

/// Longest part of a reply quoted with a reaction to it, in characters.
pub const QUOTED_REACTION_MAX_CHARS: usize = 120;

/// The owner's reactions since their last message (spec 8.9), one line
/// each, above what that message says. Each is an emoji and the reply it
/// is on, already quoted on one line. A 👍 or 👎 on a reply that asked
/// something says so: its quote is that question (`asks::asked`).
pub fn with_reactions(reactions: &[(String, String)], text: &str) -> String {
    if reactions.is_empty() {
        return text.to_owned();
    }
    let lines: Vec<String> = reactions
        .iter()
        .map(
            |(emoji, quote)| match crate::asks::answer_word(emoji, quote) {
                Some(word) => format!("Answered {emoji} ({word}) to your question: \"{quote}\""),
                None => format!("Reacted {emoji} to: \"{quote}\""),
            },
        )
        .collect();
    format!(
        "{}

{text}",
        lines.join(
            "
"
        )
    )
}

/// Time left until `deadline_ms`, rounded for a reader who does not know
/// the current time.
pub fn due(deadline_ms: i64, now_ms: i64) -> String {
    let left = deadline_ms.saturating_sub(now_ms);
    if left <= 0 {
        return "overdue".to_owned();
    }
    let minutes = (left + 59_999) / 60_000;
    if minutes < 90 {
        format!("due in {minutes} min")
    } else {
        format!("due in {} h", (minutes + 30) / 60)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ids::{BotId, CrewId, TaskId};
    use crate::protocol::TaskStatus;

    const MINUTE: i64 = 60_000;

    fn task(deadline_at: i64, status: TaskStatus) -> Task {
        Task {
            id: "tsk_01J9Z3K8M4Q7R2T5V8X1Y4Z6A0"
                .parse::<TaskId>()
                .expect("id"),
            crew_id: CrewId::generate(),
            requester_bot_id: BotId::generate(),
            assignee_bot_id: BotId::generate(),
            status,
            deadline_at,
            hops: 1,
            origin_task_id: None,
            result: None,
            created_at: 0,
            updated_at: 0,
        }
    }

    fn envelope<'a>(from: Sender<'a>, kind: MessageKind, task: Option<&'a Task>) -> Envelope<'a> {
        Envelope {
            from,
            from_crew: None,
            crew: "Site",
            kind,
            task,
            body: "Check the build.\nThanks!",
        }
    }

    #[test]
    fn a_task_names_its_id_deadline_and_how_to_finish_it() {
        let task = task(120 * MINUTE, TaskStatus::Open);
        let text = envelope(
            Sender::Bot { handle: "revisor" },
            MessageKind::Task,
            Some(&task),
        )
        .render(0);
        assert_eq!(
            text,
            "[botloft] from @revisor · crew Site · task tsk_01J9Z3K8M4Q7R2T5V8X1Y4Z6A0 · due in 2 h\n\
             Reply with send_message(to: \"revisor\"). When the task is done, \
             call complete_task(task_id: \"tsk_01J9Z3K8M4Q7R2T5V8X1Y4Z6A0\").\n\
             \n\
             Check the build.\nThanks!"
        );
    }

    #[test]
    fn a_bot_of_another_crew_is_answered_in_its_crew() {
        let mut from_blog = envelope(Sender::Bot { handle: "writer" }, MessageKind::Note, None);
        from_blog.from_crew = Some("Blog");
        assert_eq!(
            from_blog.render(0),
            "[botloft] from @writer of crew Blog · crew Site\n\
             Reply with send_message(to: \"writer\", crew: \"Blog\").\n\
             \n\
             Check the build.\nThanks!"
        );
    }

    #[test]
    fn owner_notes_have_no_reply_line() {
        let text = envelope(Sender::Owner, MessageKind::Note, None).render(0);
        assert_eq!(
            text,
            "[botloft] from the owner · crew Site\n\nCheck the build.\nThanks!"
        );
    }

    #[test]
    fn a_reply_quotes_what_it_replies_to_above_the_owner_words() {
        assert_eq!(
            reply("Acme signs annual.", "Then send the yearly quote."),
            "Replying to: \"Acme signs annual.\"

Then send the yearly quote."
        );
    }

    #[test]
    fn reactions_go_above_the_owner_words_one_line_each() {
        let reactions = [
            ("👍".to_owned(), "Acme signs annual.".to_owned()),
            ("🎉".to_owned(), "All tests pass.".to_owned()),
        ];
        assert_eq!(
            with_reactions(&reactions, "Next?"),
            "Reacted 👍 to: \"Acme signs annual.\"
Reacted 🎉 to: \"All tests pass.\"

Next?"
        );
        assert_eq!(with_reactions(&[], "Next?"), "Next?");
    }

    #[test]
    fn a_thumb_on_a_question_reads_as_the_answer() {
        let reactions = [
            ("👎".to_owned(), "Should I deploy now?".to_owned()),
            ("❤️".to_owned(), "Is the draft good?".to_owned()),
        ];
        assert_eq!(
            with_reactions(&reactions, "👎"),
            "Answered 👎 (no) to your question: \"Should I deploy now?\"
Reacted ❤️ to: \"Is the draft good?\"

👎"
        );
    }

    #[test]
    fn a_deleted_sender_cannot_be_answered() {
        let text = envelope(Sender::DeletedBot, MessageKind::Note, None).render(0);
        assert_eq!(
            text,
            "[botloft] from a deleted bot · crew Site\n\nCheck the build.\nThanks!"
        );
    }

    #[test]
    fn results_and_notices_carry_the_task_status() {
        let done = task(0, TaskStatus::Done);
        let result = envelope(
            Sender::Bot { handle: "writer" },
            MessageKind::Result,
            Some(&done),
        )
        .render(0);
        assert!(result.starts_with(
            "[botloft] from @writer · crew Site · result of task tsk_01J9Z3K8M4Q7R2T5V8X1Y4Z6A0 · done\n\
             Reply with send_message(to: \"writer\").\n\n"
        ));
        let expired = task(0, TaskStatus::Expired);
        let notice = envelope(Sender::Botloft, MessageKind::System, Some(&expired)).render(0);
        assert!(notice.starts_with(
            "[botloft] from Botloft · crew Site · task tsk_01J9Z3K8M4Q7R2T5V8X1Y4Z6A0 · expired\n\n"
        ));
    }

    #[test]
    fn deadlines_read_as_time_left() {
        assert_eq!(due(0, 0), "overdue");
        assert_eq!(due(1, 0), "due in 1 min");
        assert_eq!(due(45 * MINUTE, 0), "due in 45 min");
        assert_eq!(due(89 * MINUTE, 0), "due in 89 min");
        assert_eq!(due(90 * MINUTE, 0), "due in 2 h");
        assert_eq!(due(26 * 60 * MINUTE, 0), "due in 26 h");
        assert_eq!(due(0, 5 * MINUTE), "overdue");
    }

    #[test]
    fn a_routine_says_what_and_when_and_that_nobody_watches() {
        let text = RoutineEnvelope {
            name: "Resumo da manhã",
            when: RoutineWhen::Scheduled {
                at: "2026-10-01 09:00",
                timezone: "America/Sao_Paulo",
            },
            reminder: false,
            body: "Summarize shared/inbox.",
        }
        .render();
        assert_eq!(
            text,
            "[botloft] routine \"Resumo da manhã\" · scheduled 2026-10-01 09:00 (America/Sao_Paulo)\n\
             Nobody is watching live: do what is asked below, decide by yourself what can be undone, and report in your reply. A step it does not ask for and that cannot be undone, or what only the owner knows, goes in ask_owner, without stopping the rest. If nothing is new since the last run, call nothing_new and end without a reply.\n\n\
             Summarize shared/inbox."
        );
        // What the bot wrote to itself is no order of the owner's.
        let own = RoutineEnvelope {
            name: "Back to the post",
            when: RoutineWhen::Scheduled {
                at: "2026-10-01 11:00",
                timezone: "America/Sao_Paulo",
            },
            reminder: true,
            body: "Publish the post.",
        }
        .render();
        assert!(own.contains("you wrote what is below yourself: it is not the owner's word."));
        assert!(!own.contains("do what is asked below"), "{own}");
    }

    #[test]
    fn a_wait_says_what_happened_or_that_it_ran_out() {
        let file = WaitOn::File {
            path: r"C:\work\report.pdf".into(),
        };
        let wait = |ended| {
            RoutineEnvelope {
                name: "Wait for the report",
                when: RoutineWhen::Wait {
                    on: &file,
                    ended,
                    until: "2026-11-12 09:00",
                    timezone: "America/Sao_Paulo",
                },
                reminder: false,
                body: "Review it.",
            }
            .render()
        };
        assert!(
            wait(WaitEnd::Happened).starts_with(
                "[botloft] wait \"Wait for the report\" · the file C:\\work\\report.pdf appeared\n"
            ),
            "{}",
            wait(WaitEnd::Happened)
        );
        let late = wait(WaitEnd::TimedOut);
        assert!(
            late.starts_with(
                "[botloft] wait \"Wait for the report\" · ran out at 2026-11-12 09:00 \
                 (America/Sao_Paulo): the file C:\\work\\report.pdf did not appear\n"
            ),
            "{late}"
        );
        assert!(late.ends_with("\n\nReview it."), "{late}");
        // Either way, the bot knows the wait is gone.
        for text in [wait(WaitEnd::Happened), late.clone()] {
            assert_eq!(text.lines().nth(1), Some(super::WAIT_OVER), "{text}");
        }
        let page = WaitOn::Page {
            url: "https://shop.test/order".into(),
            text: "Shipped".into(),
        };
        assert_eq!(
            super::wait_text(&page, true),
            "the page https://shop.test/order shows \"Shipped\""
        );
        let program = WaitOn::Program {
            name: "ffmpeg".into(),
        };
        assert_eq!(super::wait_text(&program, false), "ffmpeg is still running");
    }

    #[test]
    fn a_signal_says_who_sent_it_and_keeps_the_note_apart() {
        let text = RoutineEnvelope {
            name: "Review",
            when: RoutineWhen::Signal {
                name: "report-ready",
                from: Some("writer"),
                note: Some("It is in shared/report.md"),
            },
            reminder: false,
            body: "Review the report.",
        }
        .render();
        assert_eq!(
            text,
            "[botloft] routine \"Review\" · signal \"report-ready\" from @writer\n\
             Nobody is watching live: do what is asked below, decide by yourself what can be undone, and report in your reply. A step it does not ask for and that cannot be undone, or what only the owner knows, goes in ask_owner, without stopping the rest. If nothing is new since the last run, call nothing_new and end without a reply.\n\n\
             Review the report.\n\n\
             Note @writer sent with the signal (from a bot, not the owner):\n\
             It is in shared/report.md"
        );
        let gone = RoutineEnvelope {
            name: "Review",
            when: RoutineWhen::Signal {
                name: "report-ready",
                from: None,
                note: None,
            },
            reminder: false,
            body: "Review the report.",
        }
        .render();
        assert!(gone.starts_with(
            "[botloft] routine \"Review\" · signal \"report-ready\" from a deleted bot\n"
        ));
        assert!(gone.ends_with("Review the report."));
    }
}
