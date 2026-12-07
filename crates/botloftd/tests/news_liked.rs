//! What the news run is told the owner liked (spec 49.5): the titles of
//! the ones liked last, most recently liked first, whatever order they
//! were written in.

mod common;

use std::time::Duration;

use common::bots::text_of;
use common::news::{act, feed_request, finish_run, leave, news, run_routine};
use common::trackers::{Home, home};
use serde_json::Value;

const SECOND: Duration = Duration::from_secs(1);

async fn told(h: &mut Home, routine: &Value) -> String {
    let (process, line) = run_routine(h, routine).await;
    let said = text_of(&line);
    finish_run(&process, &line).await;
    said
}

#[tokio::test(flavor = "multi_thread")]
async fn liked_titles_follow_the_order_of_the_likes_not_of_the_items() {
    let mut h = home().await;
    let request = feed_request(&h.main);
    let feed = h.app.call("posts.startFeed", request).await.expect("feed");
    let routine = feed["routineId"].clone();

    let mut items = Vec::new();
    for n in 1..=7 {
        h.t.clock.advance(SECOND);
        items.push(leave(&mut h, news(&format!("T{n}"))).await);
    }
    // Liked as the 3rd, 1st, 5th, 7th, 2nd, 6th and 4th were written.
    for n in [3, 1, 5, 7, 2, 6, 4] {
        h.t.clock.advance(SECOND);
        act(&mut h.app, &items[n - 1], "like").await.expect("like");
    }

    let said = told(&mut h, &routine).await;
    let liked = "Lately they liked: \"T4\"; \"T6\"; \"T2\"; \"T7\"; \"T5\".";
    assert!(said.contains(liked), "most recently liked first: {said}");
    assert!(
        !said.contains("\"T1\"") && !said.contains("\"T3\""),
        "five at most: {said}"
    );

    // Unliking takes it out of the line and the next one comes in.
    h.t.clock.advance(SECOND);
    act(&mut h.app, &items[6], "unlike").await.expect("unlike");
    let said = told(&mut h, &routine).await;
    let liked = "Lately they liked: \"T4\"; \"T6\"; \"T2\"; \"T5\"; \"T1\".";
    assert!(said.contains(liked), "{said}");
    assert!(!said.contains("\"T7\""), "unliked: {said}");
}
