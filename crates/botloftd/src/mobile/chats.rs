//! What the phone is shown of the conversations (spec 28.12): the list of
//! bots, and the items of a chat as text only, cut and split to fit the
//! sealed message.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use botloft_core::ids::{BotId, ChatItemId, ConversationId};
use botloft_core::protocol::{
    BotShape, ChatLine, Crew, MAKER_CREW, PhoneCrew, PhoneItem, RunFailure, SEALED_MAX, ToPhone,
    Wear,
};
use serde::Serialize;

use super::items::item;
use crate::seat::Seat;
use crate::service::{bots, lead};
use crate::state::Daemon;

/// Items in a page of history.
pub const PAGE: u32 = 20;

/// What one message of a long answer may hold, leaving room for the frame
/// around it.
const PART_ROOM: usize = SEALED_MAX - 1024;

/// The line of one active bot; `None` for one that is archived or gone.
pub fn line(daemon: &Daemon, bot: &BotId) -> Option<ChatLine> {
    let store = daemon.store();
    let (crew, record) = bots::active(&store, bot).ok()?;
    let crew_name = crew.name.clone();
    let crew_id = crew.id.clone();
    let crew_paused = crew.paused;
    let chief = lead::is_lead(&crew, &record.id);
    let bot = bots::to_protocol(daemon, &store, &crew, record);
    // The toy as the computer shows it (spec 44): the chief is the crowned star.
    let shape = if chief { BotShape::Star } else { bot.shape };
    let wear = crate::mascot::worn(bot.wear.as_ref(), &crew, chief);
    let read_at = daemon.mobile.read_at(&bot.id);
    let failed = store
        .last_failed_run(&bot.id)
        .ok()
        .flatten()
        .map(|(routine, at)| RunFailure { routine, at });
    Some(ChatLine {
        bot_id: bot.id,
        name: bot.name,
        color: bot.color,
        crew: crew_name,
        crew_id: Some(crew_id),
        chief,
        shape: Some(shape),
        wear: (wear != Wear::default()).then_some(wear),
        created_at: Some(bot.created_at),
        state: bot.state,
        paused: bot.paused || crew_paused,
        last_reply_at: bot.last_reply_at,
        last: bot.last_activity,
        read_at,
        failed,
    })
}

/// Every active bot, the one with the newest activity first.
pub fn lines(daemon: &Daemon) -> Vec<ChatLine> {
    let ids: Vec<BotId> = daemon
        .store()
        .bots(None, false)
        .unwrap_or_default()
        .into_iter()
        .map(|record| record.id)
        .collect();
    let mut lines: Vec<ChatLine> = ids.iter().filter_map(|id| line(daemon, id)).collect();
    lines.sort_by_key(|line| std::cmp::Reverse(line.last.as_ref().map_or(0, |last| last.at)));
    lines
}

/// Every active crew's mark (spec 43.6), one message each: a logo's copy
/// takes a good part of a sealed message.
pub fn marks(daemon: &Daemon) -> Vec<ToPhone> {
    let crews = daemon.store().crews(false).unwrap_or_default();
    crews.iter().map(|crew| mark(daemon, crew)).collect()
}

/// The crew as the phone draws it; the logo is left out when its copy
/// would not fit a sealed message.
pub fn mark(daemon: &Daemon, crew: &Crew) -> ToPhone {
    let logo = crew
        .logo
        .as_ref()
        .and_then(|_| daemon.store().crew_logo_thumb(&crew.id).ok().flatten())
        .map(|thumb| format!("data:image/png;base64,{}", BASE64.encode(thumb)))
        .filter(|url| url.len() <= PART_ROOM);
    ToPhone::CrewMark {
        crew: PhoneCrew {
            id: crew.id.clone(),
            name: crew.name.clone(),
            color: crew.color.clone(),
            logo,
            tone: crew.logo.as_ref().map(|logo| logo.tone),
            background: crew.logo_background,
            icon: crew.icon,
            maker: crew.system.as_deref() == Some(MAKER_CREW),
            assistant: crew.is_solo(),
        },
    }
}

/// The crews' order (spec 15.1), for the phone to list them as the
/// computer does.
pub fn order(daemon: &Daemon) -> ToPhone {
    ToPhone::CrewOrder {
        crew_ids: daemon.store().crew_order().unwrap_or_default(),
    }
}

/// The main assistant (spec 49.1), for the phone to open on it.
pub fn main_assistant(daemon: &Daemon) -> ToPhone {
    let store = daemon.store();
    ToPhone::MainAssistant {
        bot_id: crate::service::main_assistant::current(&store).unwrap_or_default(),
    }
}

/// A page of a conversation's chat, oldest first, and whether there are
/// older ones (spec 40.7).
pub fn page(
    daemon: &Daemon,
    seat: &Seat,
    before: Option<&ChatItemId>,
) -> Option<(Vec<PhoneItem>, bool)> {
    let bot = &seat.bot;
    bots::active(&daemon.store(), bot).ok()?;
    let mut found = daemon
        .store()
        .chat_history_in(&seat.conversation, before, PAGE + 1)
        .unwrap_or_default();
    let more = found.len() > PAGE as usize;
    found.truncate(PAGE as usize);
    found.reverse();
    let mut items: Vec<PhoneItem> = found
        .iter()
        .filter_map(|found| item(daemon, found))
        .collect();
    super::reacts::with_reactions(daemon, bot, &mut items);
    Some((items, more))
}

/// Splits `things` into groups that each fit one sealed message.
pub(super) fn groups<T: Serialize>(things: Vec<T>) -> Vec<Vec<T>> {
    let mut groups = vec![Vec::new()];
    let mut room = PART_ROOM;
    for thing in things {
        let size = serde_json::to_vec(&thing).map_or(PART_ROOM, |bytes| bytes.len() + 1);
        let group = groups.last().is_some_and(|group| !group.is_empty());
        if group && size > room {
            groups.push(Vec::new());
            room = PART_ROOM;
        }
        room = room.saturating_sub(size);
        if let Some(last) = groups.last_mut() {
            last.push(thing);
        }
    }
    groups
}

/// The list as the messages that carry it.
pub fn chats_parts(lines: Vec<ChatLine>) -> Vec<ToPhone> {
    groups(lines)
        .into_iter()
        .enumerate()
        .map(|(index, bots)| ToPhone::Chats {
            bots,
            first: index == 0,
        })
        .collect()
}

/// A page of history as the messages that carry it.
pub fn history_parts(
    req: u32,
    bot: &BotId,
    conversation: Option<ConversationId>,
    items: Vec<PhoneItem>,
    more: bool,
) -> Vec<ToPhone> {
    let all = groups(items);
    let last = all.len() - 1;
    all.into_iter()
        .enumerate()
        .map(|(index, items)| ToPhone::History {
            req,
            bot_id: bot.clone(),
            items,
            more,
            done: index == last,
            conversation_id: conversation.clone(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use botloft_core::protocol::{CARD_ACT_MAX, CardButton, ITEM_TEXT_MAX, PhoneCardAct};

    use super::*;

    #[test]
    fn a_big_page_goes_in_parts_that_each_fit() {
        let items: Vec<PhoneItem> = (0..20)
            .map(|n| PhoneItem::Reply {
                id: ChatItemId::generate(),
                at: n,
                text: "x".repeat(ITEM_TEXT_MAX),
                cut: false,
                document: None,
                reaction: None,
                // The biggest card a reply carries fits beside its text.
                card: (n % 2 == 0).then(|| PhoneCardAct {
                    version: 1,
                    buttons: vec![CardButton {
                        id: "b".to_owned(),
                        label: "y".repeat(CARD_ACT_MAX - 64),
                    }],
                    form: None,
                    answered: None,
                }),
                cloud: None,
            })
            .collect();
        let bot = BotId::generate();
        let parts = history_parts(7, &bot, None, items, true);
        assert!(parts.len() > 1);
        let mut count = 0;
        for (index, part) in parts.iter().enumerate() {
            let size = serde_json::to_vec(part).expect("json").len();
            assert!(size <= SEALED_MAX, "part {index} is {size} bytes");
            let ToPhone::History { items, done, .. } = part else {
                panic!("not history");
            };
            count += items.len();
            assert_eq!(*done, index == parts.len() - 1);
        }
        assert_eq!(count, 20);
        // An empty page is still one message, and it is the last.
        let none = history_parts(1, &bot, None, Vec::new(), false);
        assert!(matches!(
            none.as_slice(),
            [ToPhone::History { done: true, .. }]
        ));
    }
}
