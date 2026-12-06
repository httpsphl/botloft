//! Assistants on the phone (spec 46.7): their hidden crews' marks say so,
//! for the phone to list them together, as the computer does.

mod common;

use std::collections::HashMap;
use std::time::Duration;

use botloft_core::protocol::{BotState, FromPhone, PhoneCrew, ToPhone};
use common::mobile::{Phone, connect_phone, setup};
use serde_json::json;

/// The marks that come next, by the crew's name, until all of `names` came.
async fn marks_of(phone: &mut Phone, names: &[&str]) -> HashMap<String, PhoneCrew> {
    tokio::time::timeout(Duration::from_secs(10), async {
        let mut found = HashMap::new();
        while !names.iter().all(|name| found.contains_key(*name)) {
            if let ToPhone::CrewMark { crew } = phone.next_any().await {
                found.insert(crew.name.clone(), crew);
            }
        }
        found
    })
    .await
    .expect("the crews' marks")
}

#[tokio::test]
async fn an_assistants_crew_is_marked_as_one_for_the_phone() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    app.call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let ana = json!({ "name": "Ana", "role": "Keeps my agenda", "instructions": "" });
    let ana = app.call("bots.create", ana).await.expect("assistant");
    t.until_state(&ana, BotState::Idle).await;

    phone.send(&FromPhone::Chats).await;
    let marks = marks_of(&mut phone, &["Ops", "Ana"]).await;
    assert!(!marks["Ops"].assistant);
    let solo = &marks["Ana"];
    assert!(solo.assistant);
    assert!(!solo.maker);
    assert_eq!(solo.id.as_str(), ana["crewId"].as_str().expect("crew"));
}

/// The next word about the main assistant (spec 49.1).
async fn main_of(phone: &mut Phone) -> Option<String> {
    tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            if let ToPhone::MainAssistant { bot_id } = phone.next_any().await {
                return bot_id.map(|id| id.as_str().to_owned());
            }
        }
    })
    .await
    .expect("the main assistant")
}

#[tokio::test]
async fn the_phone_learns_which_assistant_is_the_main_one() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    let ana = json!({ "name": "Ana", "role": "Keeps my agenda", "instructions": "" });
    let ana = app.call("bots.create", ana).await.expect("assistant");
    t.until_state(&ana, BotState::Idle).await;

    // With the list of conversations, and none chosen yet.
    phone.send(&FromPhone::Chats).await;
    assert_eq!(main_of(&mut phone).await, None);

    // When the owner chooses one, and when it stops being one.
    app.call("assistants.setMain", json!({ "botId": ana["id"] }))
        .await
        .expect("set main");
    assert_eq!(main_of(&mut phone).await.as_deref(), ana["id"].as_str());
    app.call("bots.archive", json!({ "botId": ana["id"] }))
        .await
        .expect("archive");
    assert_eq!(main_of(&mut phone).await, None);
}
