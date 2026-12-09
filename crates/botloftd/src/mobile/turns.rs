//! The work of a turn on the phone (spec 28.12): a tool call's input and
//! output when the phone asks, the agent's list of steps as it changes
//! (45.2), and Stop (9.2), in the conversation the phone has open (40.7).

use std::sync::Arc;

use botloft_core::ids::{ChatItemId, ConversationId};
use botloft_core::protocol::{
    BotConversationParams, BotTodosChanged, ChatBody, SEALED_MAX, ToPhone, TodoItem,
};

use super::bridge::blocking_result;
use super::talk::{Talk, reason};
use super::{Mobile, chats, hello, items};
use crate::seat::Seat;
use crate::service::interrupt;
use crate::state::Daemon;

/// Room in a sealed message for the rest of a `tool.detail`.
const DETAIL_ROOM: usize = SEALED_MAX - 1024;
/// The most steps of a list the phone gets, and of each step's words.
const STEPS_MAX: usize = 50;
const STEP_TEXT_MAX: usize = 300;

/// `text` cut to `max` bytes on a character boundary.
fn cut_to(text: &str, max: usize) -> (String, bool) {
    if text.len() <= max {
        return (text.to_owned(), false);
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    (text[..end].to_owned(), true)
}

/// The list as the phone gets it: at most 50 steps of at most 300 bytes.
pub(super) fn fit_todos(todos: &[TodoItem]) -> Vec<TodoItem> {
    todos
        .iter()
        .take(STEPS_MAX)
        .map(|todo| TodoItem {
            subject: cut_to(&todo.subject, STEP_TEXT_MAX).0,
            active_form: todo
                .active_form
                .as_deref()
                .map(|form| cut_to(form, STEP_TEXT_MAX).0),
            ..todo.clone()
        })
        .collect()
}

/// The answer to `tool.detail`: the call's input and the start of its
/// output, cut until the sealed message fits.
fn detail(daemon: &Daemon, req: u32, id: &ChatItemId) -> ToPhone {
    let refused = ToPhone::ToolDetail {
        req,
        ok: false,
        explanation: None,
        input: None,
        output: None,
        cut: false,
    };
    let Ok(Some(item)) = daemon.store().chat_item(id) else {
        return refused;
    };
    let ChatBody::Tool(tool) = &item.body else {
        return refused;
    };
    if chats::line(daemon, &item.bot_id).is_none() {
        return refused;
    }
    // JSON can grow a text up to six times (control characters): halve
    // until it fits.
    let mut room = DETAIL_ROOM;
    loop {
        let (input, input_cut) = cut_to(&tool.input, room / 3);
        let output = tool
            .output
            .as_deref()
            .map(|text| cut_to(text, room * 2 / 3));
        let output_cut = output.as_ref().is_some_and(|(_, cut)| *cut);
        let answer = ToPhone::ToolDetail {
            req,
            ok: true,
            explanation: tool.explanation.as_deref().map(|text| items::cut(text).0),
            input: Some(input),
            output: output.map(|(text, _)| text),
            cut: input_cut || output_cut,
        };
        let size = serde_json::to_vec(&answer).map_or(usize::MAX, |json| json.len());
        if size <= DETAIL_ROOM || room < 256 {
            return answer;
        }
        room /= 2;
    }
}

impl Mobile {
    /// `tool.detail`, at most 30 a minute with the files' own limits apart.
    pub(super) async fn tool_detail(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        req: u32,
        id: ChatItemId,
    ) {
        if !self.within_limit(daemon, format!("tool:{phone}")) {
            let busy = ToPhone::ToolDetail {
                req,
                ok: false,
                explanation: None,
                input: None,
                output: None,
                cut: false,
            };
            self.send_to(daemon, phone, &busy);
            return;
        }
        if let Some(answer) = blocking_result(daemon, move |daemon| detail(daemon, req, &id)).await
        {
            self.send_to(daemon, phone, &answer);
        }
    }

    /// `stop`: the same as the app's Stop, on the conversation it names.
    pub(super) async fn stop(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        client_id: String,
        params: BotConversationParams,
    ) {
        let result = if self.may_answer(daemon, phone) {
            blocking_result(daemon, move |daemon| {
                interrupt::interrupt(daemon, params)
                    .map(|_| ())
                    .map_err(|error| reason(&error))
            })
            .await
            .unwrap_or(Err("failed"))
        } else {
            Err("rate_limited")
        };
        self.send_to(
            daemon,
            phone,
            &ToPhone::ChatActed {
                client_id,
                ok: result.is_ok(),
                reason: result.err().map(str::to_owned),
                conversation_id: None,
                bot_id: None,
            },
        );
    }

    /// The agent's list changed in its main conversation: the phones that
    /// have it open, and can show it, hear of it.
    pub(crate) fn todos_changed(&self, daemon: &Daemon, change: &BotTodosChanged) {
        let main = ConversationId::main_of(&change.bot_id);
        let message = ToPhone::Todos {
            bot_id: change.bot_id.clone(),
            todos: fit_todos(&change.todos),
            conversation_id: Some(main.clone()),
        };
        for phone in self.watchers(daemon, &main) {
            if self.can(&phone, hello::TODOS) {
                self.send_to(daemon, &phone, &message);
            }
        }
    }

    /// The list of a conversation that is not a main one changed, maybe:
    /// the phones that have it open, and can show it, hear of it when it
    /// is not what they last heard.
    pub(super) fn todos_in(&self, daemon: &Daemon, seat: &Seat, todos: &[TodoItem]) {
        let phones: Vec<String> = self
            .watchers(daemon, &seat.conversation)
            .into_iter()
            .filter(|phone| self.can(phone, hello::TODOS))
            .collect();
        if phones.is_empty() {
            return;
        }
        let fit = fit_todos(todos);
        {
            let mut talk = Talk::lock(&self.talk);
            let known = talk.todos_sent.get(&seat.conversation);
            if known.map_or(fit.is_empty(), |known| *known == fit) {
                return;
            }
            talk.todos_sent
                .insert(seat.conversation.clone(), fit.clone());
        }
        let message = ToPhone::Todos {
            bot_id: seat.bot.clone(),
            todos: fit,
            conversation_id: Some(seat.conversation.clone()),
        };
        for phone in phones {
            self.send_to(daemon, &phone, &message);
        }
    }

    /// A phone opened a conversation: the list as it is, if it has one.
    pub(super) fn todos_on_open(&self, daemon: &Daemon, phone: &str, seat: &Seat) {
        if !self.can(phone, hello::TODOS) {
            return;
        }
        let todos = fit_todos(&daemon.todos.get_in(&seat.conversation));
        {
            let mut talk = Talk::lock(&self.talk);
            if talk.watching.get(phone) != Some(seat) {
                return;
            }
            if !seat.is_main() {
                talk.todos_sent
                    .insert(seat.conversation.clone(), todos.clone());
            }
        }
        if todos.is_empty() {
            return;
        }
        self.send_to(
            daemon,
            phone,
            &ToPhone::Todos {
                bot_id: seat.bot.clone(),
                todos,
                conversation_id: Some(seat.conversation.clone()),
            },
        );
    }
}

#[cfg(test)]
mod tests {
    use botloft_core::protocol::TodoState;

    use super::*;

    #[test]
    fn a_long_list_is_cut_to_what_a_phone_takes() {
        let step = TodoItem {
            id: "1".into(),
            subject: "é".repeat(400),
            active_form: Some("x".repeat(500)),
            state: TodoState::Pending,
        };
        let fit = fit_todos(&vec![step; 80]);
        assert_eq!(fit.len(), STEPS_MAX);
        assert!(fit[0].subject.len() <= STEP_TEXT_MAX && fit[0].subject.starts_with('é'));
        assert_eq!(
            fit[0].active_form.as_deref().map(str::len),
            Some(STEP_TEXT_MAX)
        );
    }
}
