//! A phone's conversation in the tests (spec 28.12): the handshake with
//! what the page can use, pages of the history, and the answers to what
//! the owner did in a conversation.

use botloft_core::ids::BotId;
use botloft_core::protocol::{FromPhone, PhoneItem, ToPhone};
use serde_json::Value;

use super::mobile::Phone;

/// Everything a page of today can use.
pub const CAPS: &[&str] = &[
    "files",
    "tools",
    "todos",
    "stop",
    "reactions",
    "conversations",
    "control",
    "routines",
    "usage",
    "search",
    "powers",
    "create",
];

pub fn bot_id(bot: &Value) -> BotId {
    bot["id"].as_str().expect("id").parse().expect("bot id")
}

/// Says hello with `caps`, and waits for the computer's.
pub async fn hello(phone: &mut Phone, caps: &[&str]) {
    phone
        .send(&FromPhone::Hello {
            caps: caps.iter().map(|cap| (*cap).to_owned()).collect(),
            pin: false,
        })
        .await;
    loop {
        if let ToPhone::Hello { caps: known, .. } = phone.next().await {
            assert!(CAPS.iter().all(|cap| known.contains(&(*cap).to_owned())));
            return;
        }
    }
}

/// The newest page of the bot's chat, as the phone sees it.
pub async fn page(phone: &mut Phone, bot: &Value, req: u32) -> Vec<PhoneItem> {
    phone
        .send(&FromPhone::History {
            req,
            bot_id: bot_id(bot),
            before: None,
            until: None,
            conversation_id: None,
        })
        .await;
    let mut items = Vec::new();
    loop {
        if let ToPhone::History {
            req: answered,
            items: part,
            done,
            ..
        } = phone.next().await
            && answered == req
        {
            items.extend(part);
            if done {
                return items;
            }
        }
    }
}

/// Asks for pages until one has an item `pick` takes.
pub async fn wait_for<T>(
    phone: &mut Phone,
    bot: &Value,
    first: u32,
    pick: impl Fn(PhoneItem) -> Option<T>,
) -> T {
    let mut req = first;
    loop {
        req += 1;
        if let Some(found) = page(phone, bot, req).await.into_iter().find_map(&pick) {
            return found;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        assert!(req < first + 200, "the item never reached the phone");
    }
}

/// What came of something the owner did in a conversation (`chat.acted`).
pub async fn acted(phone: &mut Phone, client_id: &str) -> (bool, Option<String>) {
    loop {
        if let ToPhone::ChatActed {
            client_id: answered,
            ok,
            reason,
            ..
        } = phone.next().await
            && answered == client_id
        {
            return (ok, reason);
        }
    }
}
