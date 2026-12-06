//! `post_news` (spec 49.5): only the owner's main assistant leaves news, what
//! it leaves is checked and announced, and at most ten a day.

mod common;

use std::time::Duration;

use common::news::{card, document, leave, news, posts_of, tracker_item};
use common::trackers::home;
use serde_json::json;

#[tokio::test(flavor = "multi_thread")]
async fn only_the_main_assistant_leaves_news() {
    let mut h = home().await;
    let err = h
        .other_mcp
        .tool("post_news", news("Hello"))
        .await
        .expect_err("not the main assistant");
    assert!(err.contains("main assistant"), "{err}");
    assert!(err.contains("tell_owner"), "{err}");
    assert!(posts_of(&mut h.app, &h.other).await.is_empty());
    assert!(posts_of(&mut h.app, &h.main).await.is_empty());

    h.mcp
        .tool("post_news", news("Hello"))
        .await
        .expect("the main one may");
    assert_eq!(posts_of(&mut h.app, &h.main).await.len(), 1);
    assert!(posts_of(&mut h.app, &h.other).await.is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn an_item_is_saved_whole_and_announced() {
    let mut h = home().await;
    let shown = h.mcp.tool("show_document", document()).await.expect("doc");
    let long = json!({
        "title": "  Lisbon flight dropped  ",
        "text": "From **R$ 1.200** to R$ 890.",
        "icon": "travel",
        "action": { "label": "Book it", "prompt": "Book the Lisbon flight." },
        "document": shown["card_id"],
    });
    h.app.forget("post.changed");
    let saved = h.mcp.tool("post_news", long).await.expect("saved");
    assert_eq!(saved["saved"], true, "{saved}");
    assert_eq!(saved["left_today"], 9, "{saved}");
    let post = h.app.notification("post.changed").await;
    let now = h.t.daemon.clock.now_ms();
    assert!(post["id"].as_str().expect("id").starts_with("pst_"));
    assert_eq!(post["botId"], h.main["id"]);
    assert_eq!(post["title"], "Lisbon flight dropped");
    assert_eq!(post["text"], "From **R$ 1.200** to R$ 890.");
    assert_eq!(post["icon"], "travel");
    assert_eq!(post["action"]["label"], "Book it");
    assert_eq!(post["action"]["prompt"], "Book the Lisbon flight.");
    assert_eq!(post["cardId"], shown["card_id"]);
    assert!(post["trackerId"].is_null(), "{post}");
    assert_eq!(post["source"], "agent");
    assert_eq!(post["liked"], false);
    assert!(post["readAt"].is_null() && post["dismissedAt"].is_null());
    assert_eq!(
        (post["createdAt"].as_i64(), post["updatedAt"].as_i64()),
        (Some(now), Some(now))
    );
    assert_eq!(posts_of(&mut h.app, &h.main).await, vec![post]);

    // The least it takes: the icon is the default and there is no button.
    let post = leave(&mut h, news("Hi")).await;
    assert_eq!(post["icon"], "spark");
    assert!(
        post["action"].is_null() && post["cardId"].is_null(),
        "{post}"
    );
    assert_eq!(post["text"], "Something worth reading.");
}

#[tokio::test(flavor = "multi_thread")]
async fn what_is_wrong_is_refused_and_nothing_is_saved() {
    let mut h = home().await;
    let note = h.mcp.tool("show_card", card()).await.expect("card");
    let theirs = h
        .other_mcp
        .tool("show_document", document())
        .await
        .expect("another agent's document");
    let doc = h.mcp.tool("show_document", document()).await.expect("doc");
    let ok = news("Fine");
    let with = |field: &str, value: serde_json::Value| {
        let mut args = ok.clone();
        args[field] = value;
        args
    };
    let cases = [
        (with("title", json!("   ")), "title must not be empty"),
        (with("title", json!("a".repeat(81))), "at most 80"),
        (with("title", json!("two\nlines")), "single line"),
        (with("text", json!("")), "text must not be empty"),
        (with("text", json!("t".repeat(2_001))), "at most 2000"),
        (
            with("icon", json!("rocket")),
            "icon must be one of: spark, bell",
        ),
        (
            with("action", json!({ "label": " ", "prompt": "Do it." })),
            "action label must not be empty",
        ),
        (
            with(
                "action",
                json!({ "label": "l".repeat(31), "prompt": "Do it." }),
            ),
            "at most 30",
        ),
        (
            with("action", json!({ "label": "Go", "prompt": "" })),
            "action prompt must not be empty",
        ),
        (
            with(
                "action",
                json!({ "label": "Go", "prompt": "p".repeat(1_001) }),
            ),
            "at most 1000",
        ),
        (with("document", json!(note["card_id"])), "not a document"),
        (with("document", json!(theirs["card_id"])), "does not exist"),
        (
            with("document", json!("not an id")),
            "card_id show_document gave you",
        ),
    ];
    for (args, wanted) in cases {
        let err = h
            .mcp
            .tool("post_news", args.clone())
            .await
            .expect_err("refused");
        assert!(err.contains(wanted), "{wanted} in {err} for {args}");
    }
    // A button needs both a label and what it sends.
    let half = with("action", json!({ "label": "Go" }));
    h.mcp.tool("post_news", half).await.expect_err("no prompt");
    assert!(posts_of(&mut h.app, &h.main).await.is_empty());

    // Its own document is fine.
    let linked = with("document", json!(doc["card_id"]));
    h.mcp.tool("post_news", linked).await.expect("linked");
}

#[tokio::test(flavor = "multi_thread")]
async fn ten_a_day_and_the_window_moves_with_the_clock() {
    let mut h = home().await;
    // What the daemon writes for trackers is not the agent's to count.
    for n in 0..3 {
        tracker_item(&h, &format!("Tracked {n}"));
    }
    for n in 0..10 {
        let saved = h
            .mcp
            .tool("post_news", news(&format!("Item {n}")))
            .await
            .expect("under the limit");
        assert_eq!(saved["left_today"], 9 - n, "{saved}");
    }
    assert_eq!(posts_of(&mut h.app, &h.main).await.len(), 13);

    let err = h
        .mcp
        .tool("post_news", news("Eleventh"))
        .await
        .expect_err("over the limit");
    assert!(
        err.contains("10 items") && err.contains("24 hours"),
        "{err}"
    );
    assert_eq!(posts_of(&mut h.app, &h.main).await.len(), 13);

    // Taking one off the list does not make room.
    let first = posts_of(&mut h.app, &h.main).await.remove(3);
    h.app
        .call(
            "posts.act",
            json!({ "postId": first["id"], "action": "dismiss" }),
        )
        .await
        .expect("dismissed");
    h.mcp
        .tool("post_news", news("Again"))
        .await
        .expect_err("still full");

    h.t.clock.advance(Duration::from_secs(23 * 3600));
    h.mcp
        .tool("post_news", news("Later"))
        .await
        .expect_err("inside 24 hours");

    h.t.clock.advance(Duration::from_secs(2 * 3600));
    let saved = h
        .mcp
        .tool("post_news", news("Tomorrow"))
        .await
        .expect("the window passed");
    assert_eq!(saved["left_today"], 9, "{saved}");
}
