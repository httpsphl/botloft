//! An agent's conversations on the phone (spec 28.12, 40): the list, a new
//! one, the owner's title and archiving, for a phone with `conversations`.
//! The phone opens one with `watch`, and what happens in it reaches that
//! phone (`follow`).

use std::sync::Arc;

use botloft_core::ids::{BotId, ConversationId};
use botloft_core::protocol::{
    AgentKind, BotIdParams, Conversation, ConversationIdParams, ConversationsListParams,
    ConversationsRenameParams, FromPhone, PhoneConversation, SEALED_MAX, ToPhone,
};

use super::bridge::blocking_result;
use super::talk::reason;
use super::{Mobile, hello};
use crate::seat::Seat;
use crate::service::{bots, conversations};
use crate::state::Daemon;

/// Room in a sealed message for the list.
const LIST_ROOM: usize = SEALED_MAX - 1024;

/// The agent's open conversations as the phone lists them: the main one
/// first, then the last used, as many as fit in one message.
fn list(daemon: &Daemon, req: u32, bot: &BotId) -> ToPhone {
    let agent = bots::active(&daemon.store(), bot)
        .ok()
        .map(|(_, record)| record.agent);
    let found = agent.and_then(|_| {
        let asked = ConversationsListParams {
            bot_id: Some(bot.clone()),
        };
        conversations::list(daemon, asked).ok()
    });
    let all = found.unwrap_or_default();
    let can_create = agent == Some(AgentKind::Claude) && all.len() < conversations::MAX_OPEN;
    let mut shown: Vec<PhoneConversation> = all.iter().map(PhoneConversation::from).collect();
    loop {
        let answer = ToPhone::Conversations {
            req,
            bot_id: bot.clone(),
            conversations: shown.clone(),
            can_create,
        };
        let size = serde_json::to_vec(&answer).map_or(usize::MAX, |json| json.len());
        if size <= LIST_ROOM || shown.len() <= 1 {
            return answer;
        }
        shown.pop();
    }
}

impl Mobile {
    /// The `conversation*` messages: the list, and what the owner does to
    /// one, the same as the app does it, at most 30 a minute, counted apart.
    pub(super) async fn conversations_apply(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        message: FromPhone,
    ) {
        type Work = Box<dyn FnOnce(&Daemon) -> Result<Option<ConversationId>, &'static str> + Send>;
        let (client_id, work): (String, Work) = match message {
            FromPhone::Conversations { req, bot_id } => {
                let answer =
                    blocking_result(daemon, move |daemon| list(daemon, req, &bot_id)).await;
                if let Some(answer) = answer {
                    self.send_to(daemon, phone, &answer);
                }
                return;
            }
            FromPhone::ConversationNew { client_id, bot_id } => (
                client_id,
                Box::new(move |daemon: &Daemon| {
                    conversations::create(daemon, BotIdParams { bot_id })
                        .map(|made| Some(made.id))
                        .map_err(|error| reason(&error))
                }),
            ),
            FromPhone::ConversationRename {
                client_id,
                conversation_id,
                title,
            } => (
                client_id,
                Box::new(move |daemon: &Daemon| {
                    let asked = ConversationsRenameParams {
                        conversation_id,
                        title,
                    };
                    conversations::rename(daemon, asked)
                        .map(|_| None)
                        .map_err(|error| reason(&error))
                }),
            ),
            FromPhone::ConversationArchive {
                client_id,
                conversation_id,
            } => (
                client_id,
                Box::new(move |daemon: &Daemon| {
                    conversations::archive(daemon, ConversationIdParams { conversation_id })
                        .map(|_| None)
                        .map_err(|error| reason(&error))
                }),
            ),
            _ => return,
        };
        let result = if self.within_limit(daemon, format!("convo:{phone}")) {
            blocking_result(daemon, work).await.unwrap_or(Err("failed"))
        } else {
            Err("rate_limited")
        };
        let (ok, reason, conversation_id) = match result {
            Ok(made) => (true, None, made),
            Err(why) => (false, Some(why.to_owned()), None),
        };
        self.send_to(
            daemon,
            phone,
            &ToPhone::ChatActed {
                client_id,
                ok,
                reason,
                conversation_id,
                bot_id: None,
            },
        );
    }

    /// A conversation changed: the phones with one of the agent's open, and
    /// that list them, hear of it, and its list of steps goes to the ones
    /// that have it open (the main one's comes as `bot.todos`).
    pub(crate) fn conversation_changed(&self, daemon: &Daemon, conversation: &Conversation) {
        let message = ToPhone::Conversation {
            conversation: PhoneConversation::from(conversation),
        };
        for phone in self.bot_watchers(daemon, &conversation.bot_id) {
            if self.can(&phone, hello::CONVERSATIONS) {
                self.send_to(daemon, &phone, &message);
            }
        }
        if !conversation.main {
            let seat = Seat::new(conversation.bot_id.clone(), conversation.id.clone());
            self.todos_in(daemon, &seat, &conversation.todos);
        }
    }
}
