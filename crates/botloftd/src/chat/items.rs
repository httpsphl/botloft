//! Saving chat items and telling the app (spec 8.3).

use botloft_core::chat::activity;
use botloft_core::ids::{BotId, ChatItemId};
use botloft_core::protocol::{Activity, ChatBody, ChatItem, ChatItemChanged};
use tracing::warn;

use crate::seat::Seat;
use crate::state::{Daemon, Event};

/// Saves a new item in the main conversation of `bot` and announces it
/// with the bot's new conversation-list line.
pub(crate) fn add(daemon: &Daemon, bot: &BotId, body: ChatBody) -> Option<ChatItem> {
    add_to(daemon, &Seat::main(bot), body)
}

/// Saves a new item in the conversation of `seat` and announces it.
pub(crate) fn add_to(daemon: &Daemon, seat: &Seat, mut body: ChatBody) -> Option<ChatItem> {
    let bot = &seat.bot;
    // An agent's key never gets kept as it is (spec 32.6).
    crate::agent_keys::redact_body(daemon, bot, &mut body);
    let now = daemon.clock.now_ms();
    let item = ChatItem {
        id: ChatItemId::generate(),
        bot_id: bot.clone(),
        conversation_id: seat.conversation.clone(),
        body,
        created_at: now,
        updated_at: now,
    };
    if let Err(err) = daemon.store().insert_chat_item(&item) {
        warn!(bot = %bot, "could not save a chat item: {err}");
        return None;
    }
    announce(daemon, item.clone());
    Some(item)
}

/// Announces an item that is already saved, e.g. the one a message created.
pub(crate) fn announce(daemon: &Daemon, item: ChatItem) {
    let activity = activity(&item.body, item.updated_at);
    daemon.emit(Event::ChatItem(ChatItemChanged { item, activity }));
}

/// Announces an item saved again with a new body, which leaves the
/// conversation-list line as it was.
pub(crate) fn changed(daemon: &Daemon, item: ChatItem) {
    daemon.emit(Event::ChatItem(ChatItemChanged {
        item,
        activity: None,
    }));
}

/// Replaces an item's body, e.g. a tool that finished, and announces it.
pub(crate) fn update(
    daemon: &Daemon,
    bot: &BotId,
    id: &ChatItemId,
    mut body: ChatBody,
) -> Option<ChatItem> {
    crate::agent_keys::redact_body(daemon, bot, &mut body);
    let now = daemon.clock.now_ms();
    // Read first: `request_line` takes the store again.
    let updated = daemon.store().update_chat_item(id, &body, now);
    match updated {
        Ok(Some(item)) => {
            daemon.emit(Event::ChatItem(ChatItemChanged {
                activity: request_line(daemon, &item),
                item: item.clone(),
            }));
            Some(item)
        }
        Ok(None) => None,
        Err(err) => {
            warn!(item = %id, "could not update a chat item: {err}");
            None
        }
    }
}

/// The conversation-list line of a permission request that changed, while
/// it is the last thing in the chat: without it the list would go on saying
/// the request waits. `None` for any other item, whose update leaves the
/// line as it was.
fn request_line(daemon: &Daemon, item: &ChatItem) -> Option<Activity> {
    if !matches!(item.body, ChatBody::Approval(_)) {
        return None;
    }
    let last = daemon.store().activity_item(&item.bot_id).ok().flatten()?;
    if last.id != item.id {
        return None;
    }
    activity(&item.body, item.updated_at)
}
