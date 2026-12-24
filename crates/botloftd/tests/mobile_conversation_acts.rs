//! A page that knows conversations (spec 28.12, 40.7) lists an agent's
//! conversations, opens one, writes to it, names it and archives it.

mod common;

use std::time::Duration;

use botloft_core::ids::ConversationId;
use botloft_core::protocol::{FromPhone, PhoneConversation, PhoneItem, ToPhone};
use common::bots::ready_bot;
use common::conversations::{begin, took};
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, bot_id, hello};
use common::stream;
use serde_json::json;

/// The next message `pick` takes, skipping the others.
async fn until<T>(phone: &mut Phone, pick: impl Fn(ToPhone) -> Option<T>) -> T {
    tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            if let Some(found) = pick(phone.next_any().await) {
                return found;
            }
        }
    })
    .await
    .expect("the message in time")
}

/// Waits for `chat.acted` for `client_id` and for a `conversation` that
/// `changed` takes, which may come in either order.
async fn acted_and_heard(
    phone: &mut Phone,
    client_id: &str,
    changed: impl Fn(&PhoneConversation) -> bool,
) -> bool {
    let (mut answer, mut heard) = (None, false);
    tokio::time::timeout(Duration::from_secs(10), async {
        while answer.is_none() || !heard {
            match phone.next_any().await {
                ToPhone::ChatActed {
                    client_id: answered,
                    ok,
                    ..
                } if answered == client_id => answer = Some(ok),
                ToPhone::Conversation { conversation } if changed(&conversation) => heard = true,
                _ => {}
            }
        }
    })
    .await
    .expect("the answer and the change in time");
    answer.unwrap_or(false)
}

#[tokio::test]
async fn the_phone_opens_writes_to_names_and_archives_another_conversation() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, _main, _) = ready_bot(&t, &mut app, &crew, "Lead").await;
    let id = bot_id(&bot);
    let main = ConversationId::main_of(&id);

    // A new conversation, from the phone, and the agent's list.
    let new = FromPhone::ConversationNew {
        client_id: "c1".into(),
        bot_id: id.clone(),
    };
    phone.send(&new).await;
    let made = until(&mut phone, |message| match message {
        ToPhone::ChatActed {
            client_id,
            ok: true,
            conversation_id,
            ..
        } if client_id == "c1" => conversation_id,
        _ => None,
    })
    .await;
    let list = FromPhone::Conversations {
        req: 1,
        bot_id: id.clone(),
    };
    phone.send(&list).await;
    let (listed, can_create) = until(&mut phone, |message| match message {
        ToPhone::Conversations {
            req: 1,
            conversations,
            can_create,
            ..
        } => Some((conversations, can_create)),
        _ => None,
    })
    .await;
    assert!(can_create);
    let ids: Vec<_> = listed.iter().map(|one| one.id.clone()).collect();
    assert_eq!(ids, [main.clone(), made.clone()]);
    assert!(listed[0].main && !listed[1].main);

    // Open on the phone, it is what the chat follows: the owner writes to
    // it from there, and its reply comes back.
    let watch = FromPhone::Watch {
        bot_id: Some(id.clone()),
        conversation_id: Some(made.clone()),
    };
    phone.send(&watch).await;
    let tag = until(&mut phone, |message| match message {
        ToPhone::State {
            conversation_id, ..
        } => Some(conversation_id),
        _ => None,
    })
    .await;
    assert_eq!(tag.as_ref(), Some(&made));
    let write = |client_id: &str| FromPhone::Send {
        client_id: client_id.into(),
        bot_id: id.clone(),
        text: "Elsewhere".into(),
        files: None,
        reply_to: None,
        conversation_id: Some(made.clone()),
    };
    phone.send(&write("s1")).await;
    let (process, line) = took(&t, &id, "Elsewhere").await;
    begin(&process, &line, "s-other").await;
    process.emit(stream::text("Other reply")).await;
    process.emit(stream::result(false)).await;
    let reply = until(&mut phone, |message| match message {
        ToPhone::Item {
            item: PhoneItem::Reply { text, .. },
            conversation_id,
            ..
        } => Some((text, conversation_id)),
        _ => None,
    })
    .await;
    assert_eq!(reply, ("Other reply".to_owned(), Some(made.clone())));

    // Its history has the message; the main one's does not.
    for (req, asked) in [(2, Some(made.clone())), (3, None)] {
        let page = FromPhone::History {
            req,
            bot_id: id.clone(),
            before: None,
            until: None,
            conversation_id: asked.clone(),
        };
        phone.send(&page).await;
        let (items, tag) = until(&mut phone, |message| match message {
            ToPhone::History {
                req: answered,
                items,
                conversation_id,
                ..
            } if answered == req => Some((items, conversation_id)),
            _ => None,
        })
        .await;
        assert_eq!(tag, Some(asked.clone().unwrap_or_else(|| main.clone())));
        let has = items
            .iter()
            .any(|item| matches!(item, PhoneItem::You { text, .. } if text == "Elsewhere"));
        assert_eq!(has, asked.is_some(), "page {req}");
    }

    // The owner names it, and the phone hears the name; the main one keeps
    // its own.
    let rename =
        |client_id: &str, conversation_id: &ConversationId| FromPhone::ConversationRename {
            client_id: client_id.into(),
            conversation_id: conversation_id.clone(),
            title: "Plans".into(),
        };
    phone.send(&rename("r1", &made)).await;
    let named = |one: &PhoneConversation| one.id == made && one.title.as_deref() == Some("Plans");
    assert!(acted_and_heard(&mut phone, "r1", named).await);
    phone.send(&rename("r2", &main)).await;
    let refused = until(&mut phone, |message| match message {
        ToPhone::ChatActed {
            client_id, reason, ..
        } if client_id == "r2" => Some(reason),
        _ => None,
    })
    .await;
    assert_eq!(refused.as_deref(), Some("invalid"));

    // Archived, it leaves the list, and it takes no more messages.
    let archive = FromPhone::ConversationArchive {
        client_id: "a1".into(),
        conversation_id: made.clone(),
    };
    phone.send(&archive).await;
    let gone = |one: &PhoneConversation| one.id == made && one.archived_at.is_some();
    assert!(acted_and_heard(&mut phone, "a1", gone).await);
    phone.send(&write("s2")).await;
    let sent = until(&mut phone, |message| match message {
        ToPhone::Sent {
            client_id, reason, ..
        } if client_id == "s2" => Some(reason),
        _ => None,
    })
    .await;
    assert_eq!(sent.as_deref(), Some("not_found"));
}

#[tokio::test]
async fn agents_on_codex_and_antigravity_have_conversations_on_the_phone_too() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let supervisor = &t.daemon.supervisor;
    supervisor.set_experimental_agents(vec!["agy".to_owned(), "codex".to_owned()]);
    let crew = app.call("crews.create", json!({ "name": "Ops" })).await;
    let crew = crew.expect("crew")["id"].clone();
    for (req, agent) in [(1, "codex"), (2, "agy")] {
        let bot = json!({ "crewId": crew, "name": agent, "role": "", "instructions": "",
            "agent": agent });
        let id = bot_id(&app.call("bots.create", bot).await.expect("bot"));
        let new = FromPhone::ConversationNew {
            client_id: agent.into(),
            bot_id: id.clone(),
        };
        phone.send(&new).await;
        let made = until(&mut phone, |message| match message {
            ToPhone::ChatActed { client_id, ok, .. } if client_id == agent => Some(ok),
            _ => None,
        })
        .await;
        assert!(made, "{agent}");
        phone
            .send(&FromPhone::Conversations { req, bot_id: id })
            .await;
        let listed = until(&mut phone, |message| match message {
            ToPhone::Conversations {
                req: answered,
                conversations,
                can_create,
                ..
            } if answered == req => Some((conversations.len(), can_create)),
            _ => None,
        })
        .await;
        assert_eq!(listed, (2, true), "{agent}");
    }
}
