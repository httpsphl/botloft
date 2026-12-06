//! The owner's side of the news (spec 49.5): `posts.list` newest first in
//! pages, `posts.act` (like, unlike, dismiss) and `posts.read`.

mod common;

use std::time::Duration;

use common::news::{act, leave, news, posts_of, posts_with, settled, titles};
use common::trackers::{Home, home};
use serde_json::{Value, json};

const SECOND: Duration = Duration::from_secs(1);

/// Leaves one item per title, a second apart; `same` shares the time of the
/// one before it.
async fn leave_all(h: &mut Home, names: &[&str], same: &[&str]) -> Vec<Value> {
    let mut left = Vec::new();
    for name in names {
        if !same.contains(name) {
            h.t.clock.advance(SECOND);
        }
        left.push(leave(h, news(name)).await);
    }
    left
}

#[tokio::test(flavor = "multi_thread")]
async fn the_list_is_newest_first_in_pages_and_without_dismissed() {
    let mut h = home().await;
    let items = leave_all(&mut h, &["n1", "n2", "n3", "n4", "n5"], &["n5"]).await;
    let all = posts_of(&mut h.app, &h.main).await;
    assert_eq!(titles(&all), ["n5", "n4", "n3", "n2", "n1"], "{all:?}");

    act(&mut h.app, &items[1], "dismiss")
        .await
        .expect("dismiss");
    let all = posts_of(&mut h.app, &h.main).await;
    assert_eq!(titles(&all), ["n5", "n4", "n3", "n1"]);

    let page = posts_with(&mut h.app, &h.main, json!({ "limit": 2 })).await;
    assert_eq!(titles(&page), ["n5", "n4"]);
    let next = json!({ "limit": 2, "before": page[1]["id"] });
    let page = posts_with(&mut h.app, &h.main, next).await;
    assert_eq!(titles(&page), ["n3", "n1"]);
    let last = json!({ "limit": 2, "before": page[1]["id"] });
    assert!(posts_with(&mut h.app, &h.main, last).await.is_empty());

    // A page is never empty by a limit of zero, and each agent has its own.
    let one = posts_with(&mut h.app, &h.main, json!({ "limit": 0 })).await;
    assert_eq!(titles(&one), ["n5"]);
    assert!(posts_of(&mut h.app, &h.other).await.is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn like_unlike_and_dismiss_answer_with_the_item_and_announce_it() {
    let mut h = home().await;
    let item = leave(&mut h, news("Tea")).await;
    h.t.clock.advance(SECOND);
    let now = h.t.daemon.clock.now_ms();

    h.app.forget("post.changed");
    let liked = act(&mut h.app, &item, "like").await.expect("like");
    assert_eq!(liked["liked"], true, "{liked}");
    assert_eq!(liked["updatedAt"], now);
    assert_eq!(h.app.notification("post.changed").await, liked);
    assert!(posts_of(&mut h.app, &h.main).await[0]["liked"] == true);

    let again = act(&mut h.app, &item, "like").await.expect("like twice");
    assert_eq!(again, liked, "liking again changes nothing");

    let unliked = act(&mut h.app, &item, "unlike").await.expect("unlike");
    assert_eq!(unliked["liked"], false);
    assert_eq!(h.app.notification("post.changed").await, unliked);

    // Taking it off the list reads it and the app drops it.
    h.t.clock.advance(SECOND);
    let later = h.t.daemon.clock.now_ms();
    let gone = act(&mut h.app, &item, "dismiss").await.expect("dismiss");
    assert_eq!(gone["dismissedAt"], later, "{gone}");
    assert_eq!(gone["readAt"], later, "dismissing reads it");
    assert_eq!(h.app.notification("post.changed").await, gone);
    assert!(posts_of(&mut h.app, &h.main).await.is_empty());

    h.t.clock.advance(SECOND);
    let twice = act(&mut h.app, &item, "dismiss").await.expect("again");
    assert_eq!(twice, gone, "dismissing again changes nothing");
    for action in ["like", "unlike"] {
        let err = act(&mut h.app, &item, action).await.expect_err(action);
        assert!(err.message.contains("not on the list"), "{err:?}");
    }
    let nothing = json!({ "postId": "pst_00000000000000000000000000", "action": "like" });
    h.app.call("posts.act", nothing).await.expect_err("unknown");
}

#[tokio::test(flavor = "multi_thread")]
async fn reading_marks_every_unread_one_and_says_how_many() {
    let mut h = home().await;
    let items = leave_all(&mut h, &["a", "b", "c"], &[]).await;
    act(&mut h.app, &items[0], "dismiss")
        .await
        .expect("dismiss");
    // Its announcement is taken out of the way before reading.
    h.app.notification("post.changed").await;
    h.t.clock.advance(SECOND);
    let now = h.t.daemon.clock.now_ms();

    let read = h
        .app
        .call("posts.read", json!({ "botId": h.main["id"] }))
        .await
        .expect("read");
    assert_eq!(read, json!({ "read": 2 }));
    let first = h.app.notification("post.changed").await;
    let second = h.app.notification("post.changed").await;
    let named = (first["title"].as_str(), second["title"].as_str());
    assert_eq!(named, (Some("b"), Some("c")));
    assert_eq!(
        (first["readAt"].as_i64(), second["readAt"].as_i64()),
        (Some(now), Some(now))
    );
    for post in posts_of(&mut h.app, &h.main).await {
        assert_eq!(post["readAt"], now, "{post}");
    }

    let nothing = json!({ "botId": h.main["id"] });
    let again = h.app.call("posts.read", nothing).await.expect("again");
    assert_eq!(again, json!({ "read": 0 }));
    leave(&mut h, news("d")).await;
    let nothing = json!({ "botId": h.main["id"] });
    let new = h.app.call("posts.read", nothing).await.expect("new one");
    assert_eq!(new, json!({ "read": 1 }));
    let other = json!({ "botId": h.other["id"] });
    let none = h.app.call("posts.read", other).await.expect("other");
    assert_eq!(none, json!({ "read": 0 }));
}

#[tokio::test(flavor = "multi_thread")]
async fn liking_again_later_changes_nothing_and_announces_nothing() {
    let mut h = home().await;
    let item = leave(&mut h, news("Tea")).await;
    h.t.clock.advance(SECOND);
    let liked = act(&mut h.app, &item, "like").await.expect("like");
    h.app.notification("post.changed").await;
    h.app.forget("post.changed");

    h.t.clock.advance(5 * SECOND);
    let again = act(&mut h.app, &item, "like").await.expect("like twice");
    assert_eq!(again, liked, "the same item, with its first time");
    assert_eq!(again["updatedAt"], liked["updatedAt"]);
    assert_eq!(settled(&mut h.app, &h.main).await, vec![liked]);
    assert!(h.app.queued("post.changed").is_empty(), "nothing announced");
}
