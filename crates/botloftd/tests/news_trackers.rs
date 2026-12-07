//! News from what the main assistant follows (spec 49.5): a changed status
//! leaves an item with no model call, and no flood while it is unread.

mod common;

use std::time::Duration;

use common::news::{check, news, posts_of, titles};
use common::trackers::{following, home};
use serde_json::json;

const SECOND: Duration = Duration::from_secs(1);

#[tokio::test(flavor = "multi_thread")]
async fn a_changed_status_leaves_an_item_and_an_unread_one_is_rewritten() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    h.app.forget("post.changed");

    let first = json!({ "status": "In transit", "note": "Left Porto at nine." });
    check(&mut h, &tracker, first).await;
    let item = h.app.notification("post.changed").await;
    assert_eq!(item["source"], "tracker", "{item}");
    assert_eq!(item["trackerId"], tracker["id"]);
    assert_eq!(item["botId"], h.main["id"]);
    assert_eq!(item["title"], "Parcel from Porto");
    assert_eq!(item["text"], "In transit\n\nLeft Porto at nine.");
    assert_eq!(item["icon"], "eye");
    assert!(
        item["action"].is_null() && item["readAt"].is_null(),
        "{item}"
    );
    assert_eq!(posts_of(&mut h.app, &h.main).await, vec![item.clone()]);

    // It is not the agent's own: it leaves all ten of the day.
    let own = h.mcp.tool("post_news", news("Mine")).await.expect("mine");
    assert_eq!(own["left_today"], 9, "{own}");
    h.app.notification("post.changed").await;

    // Changing again before it was read rewrites it, newer, with no note.
    h.t.clock.advance(5 * SECOND);
    let now = h.t.daemon.clock.now_ms();
    check(&mut h, &tracker, json!({ "status": "Out for delivery" })).await;
    let again = h.app.notification("post.changed").await;
    assert_eq!(again["id"], item["id"], "the same item");
    assert_eq!(again["text"], "Out for delivery");
    assert_eq!(
        (again["createdAt"].as_i64(), again["updatedAt"].as_i64()),
        (Some(now), Some(now))
    );
    let all = posts_of(&mut h.app, &h.main).await;
    assert_eq!(titles(&all), ["Parcel from Porto", "Mine"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn once_read_a_new_change_adds_a_second_item() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    check(&mut h, &tracker, json!({ "status": "In transit" })).await;
    h.t.clock.advance(5 * SECOND);
    let read = json!({ "botId": h.main["id"] });
    let read = h.app.call("posts.read", read).await.expect("read");
    assert_eq!(read, json!({ "read": 1 }));

    h.t.clock.advance(5 * SECOND);
    check(&mut h, &tracker, json!({ "status": "Delivered" })).await;
    let all = posts_of(&mut h.app, &h.main).await;
    assert_eq!(all.len(), 2, "{all:?}");
    assert_eq!(all[0]["text"], "Delivered");
    assert!(all[0]["readAt"].is_null());
    assert_eq!(all[1]["text"], "In transit");
    assert!(all[1]["readAt"].is_i64());
    assert_ne!(all[0]["id"], all[1]["id"]);
    assert_eq!(all[0]["trackerId"], all[1]["trackerId"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_change_that_needs_the_owner_leaves_no_item() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    h.app.forget("post.changed");
    let look = json!({ "status": "Held at customs", "attention": true });
    check(&mut h, &tracker, look).await;
    assert!(posts_of(&mut h.app, &h.main).await.is_empty());
    assert!(h.app.queued("post.changed").is_empty());

    // The next one that does not need them leaves one again.
    h.t.clock.advance(5 * SECOND);
    check(&mut h, &tracker, json!({ "status": "Released" })).await;
    let all = posts_of(&mut h.app, &h.main).await;
    assert_eq!(titles(&all), ["Parcel from Porto"]);
    assert_eq!(all[0]["text"], "Released");
}
