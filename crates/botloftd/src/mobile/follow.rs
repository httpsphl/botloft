//! What happens in the chats, as the phones that are on hear of it (spec
//! 28.12): the item that is new, the reply being written and the state of
//! the open conversation, paced, and the list's line of a bot. What
//! happens in a conversation reaches the phones that have it open (spec
//! 40.7), and any of them moves the bot's line in the list.

use botloft_core::ids::{BotId, ConversationId};
use botloft_core::protocol::{ApprovalStatus, BotState, ChatBody, ChatDelta, PhoneItem, ToPhone};

use super::Mobile;
use super::talk::Talk;
use super::{chats, items};
use crate::seat::SeatState;
use crate::state::Daemon;

/// The least time between two `live` messages to a phone.
const LIVE_EVERY_MS: i64 = 1000;
/// The least time between two `line` messages about one bot.
const LINE_EVERY_MS: i64 = 2000;
/// How much of a reply being written is kept; the phone gets its end.
const LIVE_KEEP: usize = 64 * 1024;

impl Mobile {
    /// The owner read a chat on the computer: the phones that are on stop
    /// marking its replies as new, and the ones that are not hear of it in
    /// the list when they open.
    pub(crate) fn owner_read(&self, daemon: &Daemon, bot: &BotId) {
        let Some(line) = chats::line(daemon, bot) else {
            return;
        };
        let Some(upto) = line.last_reply_at else {
            return;
        };
        // Kept first: the app's own memory of it can be lost.
        if let Err(err) = daemon.store().set_read_through(bot, upto) {
            tracing::warn!(bot = %bot, "could not keep what the owner read: {err}");
        }
        {
            let mut talk = Talk::lock(&self.talk);
            if talk.read.get(bot).is_some_and(|known| *known >= upto) {
                return;
            }
            talk.read.insert(bot.clone(), upto);
        }
        for phone in self.online_phones(daemon) {
            self.send_to(
                daemon,
                &phone.id,
                &ToPhone::Read {
                    bot_id: bot.clone(),
                    upto,
                },
            );
        }
    }

    /// The phones that are on with `conversation` open.
    pub(super) fn watchers(&self, daemon: &Daemon, conversation: &ConversationId) -> Vec<String> {
        let online = self.online_phones(daemon);
        let talk = Talk::lock(&self.talk);
        online
            .into_iter()
            .filter(|phone| {
                talk.watching
                    .get(&phone.id)
                    .is_some_and(|seat| seat.conversation == *conversation)
            })
            .map(|phone| phone.id)
            .collect()
    }

    /// The phones that are on with any conversation of `bot` open.
    pub(super) fn bot_watchers(&self, daemon: &Daemon, bot: &BotId) -> Vec<String> {
        let online = self.online_phones(daemon);
        let talk = Talk::lock(&self.talk);
        online
            .into_iter()
            .filter(|phone| {
                talk.watching
                    .get(&phone.id)
                    .is_some_and(|seat| seat.bot == *bot)
            })
            .map(|phone| phone.id)
            .collect()
    }

    /// An item of a chat is new or changed.
    pub(crate) fn chat_item_changed(
        &self,
        daemon: &Daemon,
        item: &botloft_core::protocol::ChatItem,
    ) {
        let Some(shown) = items::item(daemon, item) else {
            return;
        };
        self.show_item(daemon, item, &shown);
        // Only what the owner wants to hear about moves the list.
        let worth = match &shown {
            PhoneItem::Reply { .. } | PhoneItem::Question { .. } | PhoneItem::Notice { .. } => true,
            PhoneItem::Approval { status, .. } => *status == ApprovalStatus::Pending,
            _ => false,
        };
        // A request that was answered goes at once and takes no other line's
        // turn: until it does, the list says the request still waits.
        let settled = !worth && matches!(shown, PhoneItem::Approval { .. });
        let now = daemon.clock.now_ms();
        let due = worth && {
            let mut talk = Talk::lock(&self.talk);
            let last = talk
                .line_sent
                .get(&item.bot_id)
                .copied()
                .unwrap_or(i64::MIN / 2);
            let due = now - last >= LINE_EVERY_MS;
            if due {
                talk.line_sent.insert(item.bot_id.clone(), now);
            }
            due
        };
        if (due || settled)
            && let Some(bot) = chats::line(daemon, &item.bot_id)
        {
            for phone in self.online_phones(daemon) {
                self.send_to(daemon, &phone.id, &ToPhone::Line { bot: bot.clone() });
            }
        }
    }

    /// An item of a conversation goes to the phones that have it open.
    fn show_item(
        &self,
        daemon: &Daemon,
        item: &botloft_core::protocol::ChatItem,
        shown: &PhoneItem,
    ) {
        let tag = Some(item.conversation_id.clone());
        if matches!(item.body, ChatBody::Reply(_)) {
            // The reply is whole now: what was being written is done.
            let had = Talk::lock(&self.talk)
                .live
                .remove(&item.conversation_id)
                .is_some();
            if had {
                for phone in self.watchers(daemon, &item.conversation_id) {
                    self.send_to(
                        daemon,
                        &phone,
                        &ToPhone::Live {
                            bot_id: item.bot_id.clone(),
                            text: String::new(),
                            conversation_id: tag.clone(),
                        },
                    );
                }
            }
        }
        let watchers = self.watchers(daemon, &item.conversation_id);
        let mut shown = shown.clone();
        if !watchers.is_empty() {
            // A reply that changed keeps the owner's reaction on it.
            super::reacts::with_reactions(daemon, &item.bot_id, std::slice::from_mut(&mut shown));
        }
        for phone in watchers {
            if let Some(shown) = self.understood(&phone, shown.clone()) {
                self.send_to(
                    daemon,
                    &phone,
                    &ToPhone::Item {
                        bot_id: item.bot_id.clone(),
                        item: shown,
                        conversation_id: tag.clone(),
                    },
                );
            }
        }
    }

    /// More of the reply a bot is writing in a conversation.
    pub(crate) fn chat_delta(&self, daemon: &Daemon, delta: &ChatDelta) {
        let text = {
            let mut talk = Talk::lock(&self.talk);
            let live = talk.live.entry(delta.conversation_id.clone()).or_default();
            live.push_str(&delta.text);
            if live.len() > LIVE_KEEP {
                let mut start = live.len() - LIVE_KEEP;
                while !live.is_char_boundary(start) {
                    start += 1;
                }
                live.drain(..start);
            }
            items::tail(live)
        };
        let now = daemon.clock.now_ms();
        for phone in self.watchers(daemon, &delta.conversation_id) {
            let due = {
                let mut talk = Talk::lock(&self.talk);
                let last = talk.live_sent.get(&phone).copied().unwrap_or(i64::MIN / 2);
                let due = now - last >= LIVE_EVERY_MS;
                if due {
                    talk.live_sent.insert(phone.clone(), now);
                }
                due
            };
            if due {
                self.send_to(
                    daemon,
                    &phone,
                    &ToPhone::Live {
                        bot_id: delta.bot_id.clone(),
                        text: text.clone(),
                        conversation_id: Some(delta.conversation_id.clone()),
                    },
                );
            }
        }
    }

    /// A conversation of a bot started or stopped working: the phones that
    /// have it open hear of it, not of the bot's summary (spec 40.4), which
    /// is busy while any of its conversations is.
    pub(crate) fn seat_state(&self, daemon: &Daemon, change: &SeatState) {
        let bot = &change.seat.bot;
        let conversation = &change.seat.conversation;
        let tag = Some(conversation.clone());
        let state = change.state;
        if !matches!(state, BotState::Busy | BotState::NeedsApproval)
            && Talk::lock(&self.talk).live.remove(conversation).is_some()
        {
            for phone in self.watchers(daemon, conversation) {
                self.send_to(
                    daemon,
                    &phone,
                    &ToPhone::Live {
                        bot_id: bot.clone(),
                        text: String::new(),
                        conversation_id: tag.clone(),
                    },
                );
            }
        }
        for phone in self.watchers(daemon, conversation) {
            self.send_to(
                daemon,
                &phone,
                &ToPhone::State {
                    bot_id: bot.clone(),
                    state,
                    conversation_id: tag.clone(),
                },
            );
        }
    }
}
