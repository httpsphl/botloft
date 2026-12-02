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
