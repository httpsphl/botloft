//! The conversations on the phone (spec 28.12): which one each phone has
//! open, and what a phone asks about them (the list, a page of history,
//! writing to a bot). What happens in the chats on their own is in
//! `follow`. A phone with `conversations` opens any conversation of a
//! bot; an older page opens only the main one (40.7).

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};

use botloft_core::ids::{BotId, ChatItemId, ConversationId};
use botloft_core::protocol::{
    AttachmentUpload, BotState, FromPhone, MessagesSendParams, ToPhone, TodoItem,
};

use super::Mobile;
use super::bridge::blocking_result;
use super::{chats, files, items};
use crate::seat::Seat;
use crate::service::{ApiError, bots, conversations, messages};
use crate::state::Daemon;

#[derive(Default)]
pub(crate) struct Talk {
    /// The conversation each phone has open.
    pub(super) watching: HashMap<String, Seat>,
    /// The reply being written now in each conversation, whole.
    pub(super) live: HashMap<ConversationId, String>,
    /// The list of steps the phones last heard of, for each conversation
    /// that is not a main one (those come as `bot.todos`).
    pub(super) todos_sent: HashMap<ConversationId, Vec<TodoItem>>,
    /// When each phone last got a `live`.
    pub(super) live_sent: HashMap<String, i64>,
    /// When a `line` about each bot last went out.
    pub(super) line_sent: HashMap<BotId, i64>,
    /// Up to which reply the owner read each chat on the computer.
    pub(super) read: HashMap<BotId, i64>,
}

impl Talk {
    pub(super) fn lock(this: &Mutex<Self>) -> MutexGuard<'_, Self> {
        this.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// Why something the phone asked did not happen, in the words it knows.
pub(super) fn reason(error: &ApiError) -> &'static str {
    match error {
        ApiError::Validation(_) => "invalid",
        ApiError::NotFound(_) | ApiError::Conflict(_) => "not_found",
        _ => "failed",
    }
}

/// The owner's message, as the app sends it (spec 28.12, rule 2).
async fn send(
    daemon: &Arc<Daemon>,
    bot_id: BotId,
    text: String,
    attachments: Vec<AttachmentUpload>,
    reply_to: Option<ChatItemId>,
    conversation_id: Option<ConversationId>,
) -> Result<(), &'static str> {
    blocking_result(daemon, move |daemon| {
        messages::send(
            daemon,
            MessagesSendParams {
                bot_id,
                body: text,
                attachments: (!attachments.is_empty()).then_some(attachments),
                reply_to,
                conversation_id,
            },
        )
        .map(|_| ())
        .map_err(|error| reason(&error))
    })
    .await
    .unwrap_or(Err("failed"))
}

/// The conversation of `bot` a phone names, if the bot is active and it is
/// one of its: the main one when it names none. An archived one is read.
pub(super) fn seat(daemon: &Daemon, bot: &BotId, asked: Option<ConversationId>) -> Option<Seat> {
    let store = daemon.store();
    let (_, record) = bots::active(&store, bot).ok()?;
    conversations::seat_of(&store, &record, asked, false).ok()
}

impl Mobile {
    pub(crate) fn read_at(&self, bot: &BotId) -> Option<i64> {
        Talk::lock(&self.talk).read.get(bot).copied()
    }

    /// A phone left: what it had open is forgotten.
    pub(crate) fn leave(&self, phone: &str) {
        let mut talk = Talk::lock(&self.talk);
        talk.watching.remove(phone);
        talk.live_sent.remove(phone);
    }

    /// A conversation was deleted (spec 40.3): what was kept of it goes.
    pub(crate) fn conversation_gone(&self, conversation: &ConversationId) {
        let mut talk = Talk::lock(&self.talk);
        talk.live.remove(conversation);
        talk.todos_sent.remove(conversation);
    }

    pub(crate) fn leave_all(&self) {
        let mut talk = Talk::lock(&self.talk);
        talk.watching.clear();
        talk.live_sent.clear();
        talk.todos_sent.clear();
    }

    /// The messages about conversations that a phone sends.
    pub(crate) async fn talk_apply(&self, daemon: &Arc<Daemon>, phone: &str, message: FromPhone) {
        match message {
            FromPhone::Chats => {
                let parts =
                    blocking_result(daemon, |daemon| chats::chats_parts(chats::lines(daemon)))
                        .await;
                for part in parts.unwrap_or_default() {
                    self.send_to(daemon, phone, &part);
                }
                // The crews' marks, after the list they draw on (spec 43.6).
                let marks = blocking_result(daemon, chats::marks).await;
                for mark in marks.unwrap_or_default() {
                    self.send_to(daemon, phone, &mark);
                }
                if let Some(order) = blocking_result(daemon, chats::order).await {
                    self.send_to(daemon, phone, &order);
                }
                if let Some(main) = blocking_result(daemon, chats::main_assistant).await {
                    self.send_to(daemon, phone, &main);
                }
            }
            FromPhone::History {
                req,
                bot_id,
                before,
                until,
                conversation_id,
            } => {
                let what = self.understands(phone);
                let parts = blocking_result(daemon, move |daemon| {
                    let place = seat(daemon, &bot_id, conversation_id);
                    // At a search's hit (28.18), or the newest when it is too far back.
                    let at_hit = |seat| {
                        let until = until.as_ref()?;
                        super::search::page_until(daemon, seat, until)
                    };
                    let (shown, more) = place
                        .as_ref()
                        .and_then(|seat| {
                            at_hit(seat).or_else(|| chats::page(daemon, seat, before.as_ref()))
                        })
                        .unwrap_or_default();
                    let shown = shown
                        .into_iter()
                        .filter_map(|item| items::for_phone(item, what))
                        .collect();
                    let conversation = place.map(|seat| seat.conversation);
                    chats::history_parts(req, &bot_id, conversation, shown, more)
                })
                .await;
                for part in parts.unwrap_or_default() {
                    self.send_to(daemon, phone, &part);
                }
            }
            FromPhone::Watch {
                bot_id,
                conversation_id,
            } => self.watch(daemon, phone, bot_id, conversation_id),
            FromPhone::Send {
                client_id,
                bot_id,
                text,
                files,
                reply_to,
                conversation_id,
            } => {
                if !self.may_send(daemon, phone) {
                    self.say_sent(daemon, phone, client_id, Err("rate_limited"));
                    return;
                }
                let files = files.unwrap_or_default();
                if files.is_empty() {
                    let result =
                        send(daemon, bot_id, text, Vec::new(), reply_to, conversation_id).await;
                    self.say_sent(daemon, phone, client_id, result);
                    return;
                }
                // Bringing the files down takes a while: the relay keeps
                // going meanwhile.
                let (daemon, phone) = (Arc::clone(daemon), phone.to_owned());
                tokio::spawn(async move {
                    let result = match files::take(&daemon, &files).await {
                        Ok(attachments) => {
                            send(
                                &daemon,
                                bot_id,
                                text,
                                attachments,
                                reply_to,
                                conversation_id,
                            )
                            .await
                        }
                        Err(reason) => Err(reason),
                    };
                    daemon.mobile.say_sent(&daemon, &phone, client_id, result);
                });
            }
            _ => {}
        }
    }

    fn say_sent(
        &self,
        daemon: &Daemon,
        phone: &str,
        client_id: String,
        result: Result<(), &'static str>,
    ) {
        self.send_to(
            daemon,
            phone,
            &ToPhone::Sent {
                client_id,
                ok: result.is_ok(),
                reason: result.err().map(str::to_owned),
            },
        );
    }

    /// Which conversation the phone has open; what it needs to follow it is
    /// sent at once. One that is not a bot's goes for none.
    fn watch(
        &self,
        daemon: &Daemon,
        phone: &str,
        bot: Option<BotId>,
        asked: Option<ConversationId>,
    ) {
        let place = bot.and_then(|bot| seat(daemon, &bot, asked));
        {
            let mut talk = Talk::lock(&self.talk);
            talk.live_sent.remove(phone);
            match &place {
                Some(place) => talk.watching.insert(phone.to_owned(), place.clone()),
                None => talk.watching.remove(phone),
            };
        }
        let Some(place) = place else {
            return;
        };
        // The conversation's own state; one the supervisor has not placed
        // yet is not running (as `conversations.list` says, 40.5).
        let state = daemon
            .supervisor
            .status_of(&place.conversation)
            .map_or(BotState::Offline, |(state, _)| state);
        let tag = Some(place.conversation.clone());
        self.send_to(
            daemon,
            phone,
            &ToPhone::State {
                bot_id: place.bot.clone(),
                state,
                conversation_id: tag.clone(),
            },
        );
        self.todos_on_open(daemon, phone, &place);
        let live = Talk::lock(&self.talk)
            .live
            .get(&place.conversation)
            .cloned();
        if let Some(live) = live {
            self.send_to(
                daemon,
                phone,
                &ToPhone::Live {
                    bot_id: place.bot,
                    text: items::tail(&live),
                    conversation_id: tag,
                },
            );
        }
    }
}
