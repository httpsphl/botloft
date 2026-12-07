//! The main assistant's screen on the phone (spec 49.6): what it follows and
//! its news, asked for, acted on, and changes heard as they happen.

mod common;

use std::time::Duration;

use botloft_core::protocol::{
    FromPhone, PHONE_POSTS_PAGE, PhoneTrackerAct, PostAct, ToPhone, TrackerState,
};
use common::mobile::{Phone, connect_phone, setup};
use common::news::{leave, news};
use common::trackers::{Home, following, home_on};
use serde_json::Value;

/// The next message `pick` takes, skipping the others.
async fn next_of<T>(phone: &mut Phone, pick: impl Fn(ToPhone) -> Option<T>) -> T {
    tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            if let Some(found) = pick(phone.next_any().await) {
                return found;
            }
        }
    })
    .await
    .expect("the message the test waits for")
}

async fn acted(phone: &mut Phone, id: &str) -> (bool, Option<String>) {
    next_of(phone, |message| match message {
        ToPhone::Acted {
            client_id,
            ok,
            reason,
        } if client_id == id => Some((ok, reason)),
        _ => None,
    })
    .await
}

fn id_of<T: std::str::FromStr>(value: &Value) -> T
where
    T::Err: std::fmt::Debug,
{
    value["id"].as_str().expect("id").parse().expect("an id")
}

async fn home_with_phone() -> (Home, Phone, common::cloud_server::CloudServer) {
    let (cloud, t, mut app) = setup().await;
    let phone = connect_phone(&cloud, &mut app).await;
    (home_on(t, app).await, phone, cloud)
}

#[tokio::test(flavor = "multi_thread")]
async fn the_phone_sees_and_acts_on_what_the_main_assistant_follows() {
    let (mut h, mut phone, _cloud) = home_with_phone().await;
    let tracker = following(&mut h).await;
    let tracker_id: botloft_core::ids::TrackerId = id_of(&tracker);

    phone
        .send(&FromPhone::Trackers {
            bot_id: id_of(&h.main),
        })
        .await;
    let listed = next_of(&mut phone, |message| match message {
        ToPhone::Trackers { trackers, .. } => Some(trackers),
        _ => None,
    })
    .await;
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].title, "Parcel from Porto");

    // Pausing answers and the change reaches the phone by itself.
    phone
        .send(&FromPhone::TrackerAct {
            client_id: "p1".into(),
            tracker_id: tracker_id.clone(),
            action: PhoneTrackerAct::Pause,
        })
        .await;
    assert_eq!(acted(&mut phone, "p1").await, (true, None));
    let paused = next_of(&mut phone, |message| match message {
        ToPhone::Tracker { tracker } if tracker.state == TrackerState::Paused => Some(tracker),
        _ => None,
    })
    .await;
    assert_eq!(paused.id, tracker_id);

    // Resuming and marking it as seen answer the same way.
    for (id, action) in [
        ("p2", PhoneTrackerAct::Resume),
        ("p3", PhoneTrackerAct::Seen),
    ] {
        phone
            .send(&FromPhone::TrackerAct {
                client_id: id.into(),
                tracker_id: tracker_id.clone(),
                action,
            })
            .await;
        assert_eq!(acted(&mut phone, id).await, (true, None), "{id}");
    }

    phone
        .send(&FromPhone::TrackerUpdates {
            tracker_id: tracker_id.clone(),
        })
        .await;
    let updates = next_of(&mut phone, |message| match message {
        ToPhone::TrackerUpdates { updates, .. } => Some(updates),
        _ => None,
    })
    .await;
    assert!(updates.is_empty(), "no check yet: {updates:?}");

    // One that is not there says so.
    phone
        .send(&FromPhone::TrackerAct {
            client_id: "p4".into(),
            tracker_id: botloft_core::ids::TrackerId::generate(),
            action: PhoneTrackerAct::Check,
        })
        .await;
    assert_eq!(
        acted(&mut phone, "p4").await,
        (false, Some("not_found".into()))
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn the_phone_reads_the_news_in_pages_and_acts_on_them() {
    let (mut h, mut phone, _cloud) = home_with_phone().await;
    let total = PHONE_POSTS_PAGE as usize + 2;
    let mut left = Vec::new();
    // Three hours apart: an agent leaves at most 10 a day.
    for at in 0..total {
        h.t.clock.advance(Duration::from_secs(3 * 3600));
        left.push(leave(&mut h, news(&format!("n{at}"))).await);
    }

    phone
        .send(&FromPhone::Posts {
            bot_id: id_of(&h.main),
            before: None,
        })
        .await;
    let (first, more) = next_of(&mut phone, |message| match message {
        ToPhone::Posts { posts, more, .. } => Some((posts, more)),
        _ => None,
    })
    .await;
    assert_eq!(first.len(), PHONE_POSTS_PAGE as usize);
    assert_eq!(first[0].title, format!("n{}", total - 1), "newest first");
    assert!(more);
    let last = first.last().expect("a last one").id.clone();
    phone
        .send(&FromPhone::Posts {
            bot_id: id_of(&h.main),
            before: Some(last.clone()),
        })
        .await;
    let (older, more) = next_of(&mut phone, |message| match message {
        ToPhone::Posts {
            posts,
            more,
            before,
            ..
        } if before == Some(last.clone()) => Some((posts, more)),
        _ => None,
    })
    .await;
    assert_eq!(older.len(), 2);
    assert!(!more);

    // Liking answers, and the item comes back liked to every phone.
    let newest = first[0].id.clone();
    phone
        .send(&FromPhone::PostAct {
            client_id: "l1".into(),
            post_id: newest.clone(),
            action: PostAct::Like,
        })
        .await;
    assert_eq!(acted(&mut phone, "l1").await, (true, None));
    let liked = next_of(&mut phone, |message| match message {
        ToPhone::Post { post } if post.id == newest && post.liked => Some(post),
        _ => None,
    })
    .await;
    assert!(liked.read_at.is_none());

    // Reading marks each one, and they come back read.
    phone
        .send(&FromPhone::PostsRead {
            bot_id: id_of(&h.main),
        })
        .await;
    let read = next_of(&mut phone, |message| match message {
        ToPhone::Post { post } if post.read_at.is_some() => Some(post),
        _ => None,
    })
    .await;
    assert!(left.iter().any(|item| item["id"] == read.id.as_str()));

    // Taken off the list.
    phone
        .send(&FromPhone::PostAct {
            client_id: "d1".into(),
            post_id: newest.clone(),
            action: PostAct::Dismiss,
        })
        .await;
    assert_eq!(acted(&mut phone, "d1").await, (true, None));
    next_of(&mut phone, |message| match message {
        ToPhone::Post { post } if post.id == newest && post.dismissed_at.is_some() => Some(()),
        _ => None,
    })
    .await;
}
