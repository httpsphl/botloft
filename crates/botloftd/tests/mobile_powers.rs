//! A phone's powers (spec 28.5): with its PIN on it allows for good and
//! allows what is answered at the computer; without it, or with the powers
//! turned off at the computer, or once it is gone and back, it does not.

mod common;

use botloft_core::protocol::{ApprovalCard, ApprovalStatus, FromPhone, ToPhone};
use common::mobile::{Phone, connect_phone, setup, status_where};
use common::phone_asks::{ask, lead};
use common::phone_chat::CAPS;
use serde_json::json;

/// Says hello with the PIN on or off; whether the computer says the powers are on.
async fn say(phone: &mut Phone, pin: bool) -> bool {
    let caps = CAPS.iter().map(|cap| (*cap).to_owned()).collect();
    phone.send(&FromPhone::Hello { caps, pin }).await;
    powers(phone).await
}

/// The next `hello` the computer sends: whether the powers are on.
async fn powers(phone: &mut Phone) -> bool {
    loop {
        if let ToPhone::Hello { powers, .. } = phone.next().await {
            return powers;
        }
    }
}

async fn card(phone: &mut Phone) -> ApprovalCard {
    loop {
        if let ToPhone::ApprovalOpen { card } = phone.next().await {
            return card;
        }
    }
}

async fn closed(phone: &mut Phone) -> ApprovalStatus {
    loop {
        if let ToPhone::ApprovalClosed { status, .. } = phone.next().await {
            return status;
        }
    }
}

fn answer(card: &ApprovalCard, allow: bool, always: bool) -> FromPhone {
    FromPhone::ApprovalAnswer {
        approval_id: card.approval_id.clone(),
        allow,
        note: None,
        always,
        once: false,
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn with_its_pin_on_a_phone_allows_for_good_and_what_the_computer_answers() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    let (process, at, bot) = lead(&t, &mut app).await;

    // Without the PIN: "always" is refused, and the card comes again.
    assert!(!say(&mut phone, false).await);
    let input = json!({ "command": "git status" });
    let decision = ask(&process, &at, "toolu_1", "Bash", &input).await;
    let first = card(&mut phone).await;
    assert!(first.always.is_some() && !first.with_pin && !first.at_computer);
    phone.send(&answer(&first, true, true)).await;
    assert_eq!(card(&mut phone).await.approval_id, first.approval_id);
    assert!(!decision.is_finished(), "still waiting for the owner");

    // With the PIN on: allowed for good, and the rule is kept.
    assert!(say(&mut phone, true).await);
    phone.send(&answer(&first, true, true)).await;
    assert_eq!(decision.await.expect("task")["behavior"], "allow");
    assert_eq!(closed(&mut phone).await, ApprovalStatus::Allowed);
    let rules = app
        .call("rules.list", json!({ "botId": bot["id"] }))
        .await
        .expect("rules");
    assert_eq!(rules.as_array().map(Vec::len), Some(1));

    // What is answered at the computer, allowed from the phone.
    let issue = json!({ "title": "Fix it" });
    let decision = ask(
        &process,
        &at,
        "toolu_2",
        "mcp__github__create_issue",
        &issue,
    )
    .await;
    let other = card(&mut phone).await;
    assert!(other.at_computer && other.with_pin);
    phone.send(&answer(&other, true, false)).await;
    assert_eq!(decision.await.expect("task")["behavior"], "allow");
    assert_eq!(closed(&mut phone).await, ApprovalStatus::Allowed);

    // The owner turns them off: the phone hears it at once, and may only deny.
    let status = app
        .call("mobile.set_powers", json!({ "on": false }))
        .await
        .expect("off");
    assert_eq!(status["powers"], false);
    assert!(!powers(&mut phone).await);
    let decision = ask(
        &process,
        &at,
        "toolu_3",
        "mcp__github__create_issue",
        &issue,
    )
    .await;
    let third = card(&mut phone).await;
    phone.send(&answer(&third, true, false)).await;
    assert_eq!(card(&mut phone).await.approval_id, third.approval_id);
    assert!(!decision.is_finished());
    app.call("mobile.set_powers", json!({ "on": true }))
        .await
        .expect("on");
    assert!(powers(&mut phone).await);

    // Gone and back: what it said went with it, until it says it again.
    phone.hang_up();
    status_where(&mut app, |status| status["phones"][0]["online"] == false).await;
    phone.connect().await;
    status_where(&mut app, |status| status["phones"][0]["online"] == true).await;
    phone.send(&answer(&third, true, false)).await;
    assert_eq!(card(&mut phone).await.approval_id, third.approval_id);
    phone.send(&answer(&third, false, false)).await;
    assert_eq!(decision.await.expect("task")["behavior"], "deny");
}
