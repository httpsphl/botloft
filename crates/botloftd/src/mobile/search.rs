//! Searching the chats from the phone (spec 28.18): the app's search, with
//! each hit cut to what the phone shows, and a chat opened at a hit.

use std::sync::Arc;

use botloft_core::ids::ChatItemId;
use botloft_core::protocol::{
    ChatBody, ChatSearchParams, FromPhone, PHONE_HITS_PAGE, PHONE_SNIPPET_MAX, PHONE_UNTIL_MAX,
    PhoneFound, PhoneHit, PhoneItem, SearchHit, SenderKind, ToPhone,
};
use botloft_store::Store;

use super::bridge::blocking_result;
use super::talk::reason;
use super::{Mobile, chats, items, reacts};
use crate::seat::Seat;
use crate::service::{bots, chat};
use crate::state::Daemon;

/// `text` cut at `max` bytes, on a character's edge.
fn cut(mut text: String, max: usize) -> String {
    if text.len() > max {
        let mut end = max;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        text.truncate(end);
    }
    text
}

/// A hit as the phone gets it: whose, where, who wrote it and the snippet.
fn hit_for_phone(store: &Store, found: SearchHit) -> PhoneHit {
    let item = found.item;
    let conversation = store
        .conversation(&item.conversation_id)
        .ok()
        .flatten()
        .filter(|conversation| !conversation.main);
    let (from, from_name) = match &item.body {
        ChatBody::Inbound(inbound) => {
            let message = &inbound.message;
            let name = match (message.from_kind, &message.from_bot_id) {
                (SenderKind::Bot, Some(bot)) => store.bot(bot).ok().flatten().map(|bot| bot.name),
                _ => None,
            };
            (Some(message.from_kind), name)
        }
        _ => (None, None),
    };
    PhoneHit {
        item_id: item.id,
        bot_id: item.bot_id,
        conversation_id: conversation
            .as_ref()
            .map(|conversation| conversation.id.clone()),
        conversation_title: conversation.and_then(|conversation| conversation.title),
        at: item.created_at,
        from,
        from_name,
        snippet: cut(found.snippet, PHONE_SNIPPET_MAX),
    }
}

/// A page of hits, newest first, and whether older ones are left.
fn search(
    daemon: &Daemon,
    query: String,
    before: Option<ChatItemId>,
) -> Result<(Vec<PhoneHit>, bool), &'static str> {
    let params = ChatSearchParams {
        query,
        bot_id: None,
        crew_id: None,
        before,
        limit: Some(PHONE_HITS_PAGE + 1),
    };
    let mut found = chat::search(daemon, params).map_err(|error| reason(&error))?;
    let more = found.len() > PHONE_HITS_PAGE as usize;
    found.truncate(PHONE_HITS_PAGE as usize);
    let store = daemon.store();
    let hits = found
        .into_iter()
        .map(|found| hit_for_phone(&store, found))
        .collect();
    Ok((hits, more))
}

/// The chat from `until` to the newest, oldest first, and whether there
/// are older items; `None` when `until` is not in it or is further back
/// than [`PHONE_UNTIL_MAX`] items, and then the newest page goes.
pub(super) fn page_until(
    daemon: &Daemon,
    seat: &Seat,
    until: &ChatItemId,
) -> Option<(Vec<PhoneItem>, bool)> {
    let (mut found, more) = {
        let store = daemon.store();
        bots::active(&store, &seat.bot).ok()?;
        let found = store
            .chat_since_in(&seat.conversation, until, PHONE_UNTIL_MAX + 1)
            .ok()?;
        let reached = found.len() <= PHONE_UNTIL_MAX as usize
            && found.last().is_some_and(|item| &item.id == until);
        if !reached {
            return None;
        }
        let older = store
            .chat_history_in(&seat.conversation, Some(until), 1)
            .ok()?;
        (found, !older.is_empty())
    };
    found.reverse();
    let mut items: Vec<PhoneItem> = found
        .iter()
        .filter_map(|found| items::item(daemon, found))
        .collect();
    reacts::with_reactions(daemon, &seat.bot, &mut items);
    Some((items, more))
}

impl Mobile {
    pub(super) async fn search_apply(&self, daemon: &Arc<Daemon>, phone: &str, message: FromPhone) {
        let FromPhone::Search { req, query, before } = message else {
            return;
        };
        let result = if self.within_limit(daemon, format!("search:{phone}")) {
            blocking_result(daemon, move |daemon| search(daemon, query, before))
                .await
                .unwrap_or(Err("failed"))
        } else {
            Err("rate_limited")
        };
        let (hits, more, reason) = match result {
            Ok((hits, more)) => (hits, more, None),
            Err(reason) => (Vec::new(), false, Some(reason.to_owned())),
        };
        let parts = chats::groups(hits);
        let last = parts.len() - 1;
        for (index, hits) in parts.into_iter().enumerate() {
            let found = PhoneFound {
                req,
                hits,
                more,
                done: index == last,
                reason: reason.clone(),
            };
            self.send_to(daemon, phone, &ToPhone::Found(found));
        }
    }
}
