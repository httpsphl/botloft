//! Tests for the news items and the news feeds.

use botloft_core::ids::ChatItemId;
use botloft_core::protocol::{Missed, Overlap, Routine, Schedule};
use rusqlite::Connection;

use super::*;
use crate::tests::Fixture;

fn post(fx: &Fixture, at: i64, title: &str) -> Post {
    Post {
        id: PostId::generate(),
        bot_id: fx.bots[0].id.clone(),
        title: title.into(),
        text: "Some **news**".into(),
        icon: "spark".into(),
        action: None,
        card_id: None,
        tracker_id: None,
        source: PostSource::Agent,
        liked: false,
        read_at: None,
        dismissed_at: None,
        created_at: at,
        updated_at: at,
    }
}

fn saved(fx: &Fixture, at: i64, title: &str) -> Post {
    let made = post(fx, at, title);
    fx.store.insert_post(&made).expect("insert");
    made
}

fn titles(posts: Vec<Post>) -> Vec<String> {
    posts.into_iter().map(|post| post.title).collect()
}

fn routine(fx: &Fixture) -> RoutineId {
    let routine = Routine {
        id: RoutineId::generate(),
        bot_id: fx.bots[0].id.clone(),
        name: "News".into(),
        prompt: "What is new in botany".into(),
        schedule: Schedule::Interval { minutes: 1_440 },
        timezone: "UTC".into(),
        overlap: Overlap::Skip,
        missed: Missed::RunOnce,
        enabled: true,
        next_run_at: Some(1_000),
        last_run: None,
        fail_streak: 0,
        cloud: None,
        created_at: 0,
        updated_at: 0,
        archived_at: None,
    };
    fx.store.insert_routine(&routine).expect("routine");
    routine.id
}

#[test]
fn an_item_is_read_back_whole() {
    let fx = Fixture::new();
    let mut made = post(&fx, 10, "Rain on Friday");
    made.action = Some(PostAction {
        label: "Plan the trip".into(),
        prompt: "Plan the trip around the rain".into(),
    });
    made.card_id = Some(ChatItemId::generate());
    made.tracker_id = Some(TrackerId::generate());
    made.source = PostSource::Tracker;
    made.icon = "eye".into();
    fx.store.insert_post(&made).expect("insert");
    assert_eq!(fx.store.post(&made.id).expect("read"), Some(made));
    assert_eq!(fx.store.post(&PostId::generate()).expect("read"), None);
}

#[test]
fn the_list_reads_newest_first_pages_back_and_leaves_dismissed_out() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    let first = saved(&fx, 100, "first");
    saved(&fx, 200, "second");
    let third = saved(&fx, 200, "third");
    saved(&fx, 300, "fourth");
    let list = |before: Option<&PostId>, limit| fx.store.posts(&bot, before, limit).expect("list");
    assert_eq!(titles(list(None, 2)), ["fourth", "third"]);
    assert_eq!(titles(list(Some(&third.id), 10)), ["second", "first"]);
    assert!(list(Some(&PostId::generate()), 10).is_empty());

    let gone = fx.store.dismiss_post(&first.id, 400).expect("dismiss");
    let gone = gone.expect("there");
    assert_eq!((gone.dismissed_at, gone.read_at), (Some(400), Some(400)));
    assert_eq!(titles(list(None, 10)), ["fourth", "third", "second"]);
    // Dismissing it again changes nothing.
    let again = fx.store.dismiss_post(&first.id, 500).expect("again");
    assert_eq!(again, Some(gone));
    // Another bot's list is its own.
    assert!(
        fx.store
            .posts(&fx.bots[1].id, None, 10)
            .expect("other")
            .is_empty()
    );
}

#[test]
fn past_the_kept_number_the_oldest_go() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    for at in 0..i64::from(POSTS_KEPT) {
        saved(&fx, at, &format!("item {at}"));
    }
    let mut other = post(&fx, 0, "other bot");
    other.bot_id = fx.bots[1].id.clone();
    fx.store.insert_post(&other).expect("other");
    assert_eq!(
        fx.store
            .insert_post(&post(&fx, 9_999, "newest"))
            .expect("one more"),
        1
    );
    let kept = fx.store.posts(&bot, None, 1_000).expect("list");
    assert_eq!(kept.len() as u32, POSTS_KEPT);
    assert_eq!(kept[0].title, "newest");
    assert_eq!(kept.last().map(|post| post.title.as_str()), Some("item 1"));
    assert!(fx.store.post(&other.id).expect("read").is_some());
}

#[test]
fn a_trackers_latest_item_is_found_and_rewritten_in_place() {
    let fx = Fixture::new();
    let tracker = TrackerId::generate();
    let mut older = post(&fx, 10, "Flight");
    older.tracker_id = Some(tracker.clone());
    fx.store.insert_post(&older).expect("older");
    let mut newer = post(&fx, 20, "Flight");
    newer.tracker_id = Some(tracker.clone());
    fx.store.insert_post(&newer).expect("newer");
    saved(&fx, 30, "not a tracker's");

    let latest = |fx: &Fixture| fx.store.latest_post_of_tracker(&tracker).expect("latest");
    assert_eq!(latest(&fx).map(|post| post.id), Some(newer.id.clone()));

    let rewritten = fx
        .store
        .rewrite_post(&newer.id, "Flight to Lisbon", "R$ 1.100", 50)
        .expect("rewrite")
        .expect("there");
    assert_eq!(rewritten.title, "Flight to Lisbon");
    assert_eq!(rewritten.text, "R$ 1.100");
    assert_eq!((rewritten.created_at, rewritten.updated_at), (50, 50));
    let bot = fx.bots[0].id.clone();
    assert_eq!(fx.store.posts(&bot, None, 1).expect("list")[0].id, newer.id);

    fx.store.dismiss_post(&newer.id, 60).expect("dismiss");
    assert_eq!(latest(&fx).map(|post| post.id), Some(older.id));
    assert_eq!(
        fx.store
            .latest_post_of_tracker(&TrackerId::generate())
            .expect("none"),
        None
    );
}

#[test]
fn reading_marks_one_or_all_unread_and_says_which() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    let first = saved(&fx, 10, "first");
    let second = saved(&fx, 20, "second");
    let third = saved(&fx, 30, "third");
    fx.store.dismiss_post(&third.id, 35).expect("dismiss");

    let one = fx.store.mark_post_read(&first.id, 40).expect("read one");
    assert_eq!(one.and_then(|post| post.read_at), Some(40));
    assert_eq!(fx.store.mark_post_read(&first.id, 50).expect("again"), None);

    let all = fx.store.mark_posts_read(&bot, 60).expect("read all");
    assert_eq!(all.len(), 1);
    assert_eq!((all[0].id.clone(), all[0].read_at), (second.id, Some(60)));
    assert!(
        fx.store
            .mark_posts_read(&bot, 70)
            .expect("none left")
            .is_empty()
    );
}

#[test]
fn likes_are_kept_with_when_and_named_newest_first() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    let rain = saved(&fx, 10, "Rain");
    let books = saved(&fx, 20, "Books");
    let shoes = saved(&fx, 30, "Shoes");
    fx.store.set_post_liked(&books.id, true, 40).expect("like");
    fx.store.set_post_liked(&rain.id, true, 50).expect("like");
    let liked = fx.store.set_post_liked(&shoes.id, true, 60).expect("like");
    assert_eq!(
        liked.map(|post| (post.liked, post.updated_at)),
        Some((true, 60))
    );
    fx.store
        .set_post_liked(&shoes.id, false, 70)
        .expect("unlike");
    // A dismissed one still counts as liked.
    fx.store.dismiss_post(&books.id, 80).expect("dismiss");

    assert_eq!(
        fx.store.liked_post_titles(&bot, 5).expect("titles"),
        ["Rain", "Books"]
    );
    assert_eq!(
        fx.store.liked_post_titles(&bot, 1).expect("titles"),
        ["Rain"]
    );
}

#[test]
fn only_the_agents_own_items_count_toward_the_day() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    saved(&fx, 10, "old");
    saved(&fx, 100, "today");
    let mut tracked = post(&fx, 110, "from a tracker");
    tracked.source = PostSource::Tracker;
    fx.store.insert_post(&tracked).expect("tracker");
    let dismissed = saved(&fx, 120, "dismissed");
    fx.store.dismiss_post(&dismissed.id, 130).expect("dismiss");
    assert_eq!(fx.store.agent_posts_since(&bot, 100).expect("count"), 2);
    assert_eq!(fx.store.agent_posts_since(&bot, 0).expect("count"), 3);
}

#[test]
fn a_feed_is_recorded_replaced_and_found_by_its_routine() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    assert_eq!(fx.store.news_feed(&bot).expect("none"), None);
    let feed = NewsFeedRecord {
        bot_id: bot.clone(),
        routine_id: routine(&fx),
        created_at: 10,
    };
    fx.store.upsert_news_feed(&feed).expect("save");
    assert_eq!(fx.store.news_feed(&bot).expect("read"), Some(feed.clone()));

    let replaced = NewsFeedRecord {
        bot_id: bot.clone(),
        routine_id: routine(&fx),
        created_at: 20,
    };
    fx.store.upsert_news_feed(&replaced).expect("replace");
    assert_eq!(
        fx.store.news_feed(&bot).expect("read"),
        Some(replaced.clone())
    );
    let of = |routine: &RoutineId| fx.store.news_feed_of_routine(routine).expect("of");
    assert_eq!(of(&replaced.routine_id), Some(replaced));
    assert_eq!(of(&feed.routine_id), None);
}

#[test]
fn the_light_copy_keeps_the_feed_and_drops_the_items() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    saved(&fx, 10, "news");
    let feed = NewsFeedRecord {
        bot_id: bot,
        routine_id: routine(&fx),
        created_at: 10,
    };
    fx.store.upsert_news_feed(&feed).expect("feed");
    let dir = tempfile::tempdir().expect("dir");
    let light = dir.path().join("light.db");
    fx.store.snapshot_light_to(&light).expect("light");
    let copy = Connection::open(&light).expect("open");
    let count = |table: &str| -> i64 {
        copy.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
            row.get(0)
        })
        .expect("count")
    };
    assert_eq!((count("posts"), count("news_feeds")), (0, 1));
}

#[test]
fn a_deleted_bot_takes_its_news() {
    let fx = Fixture::new();
    let made = saved(&fx, 10, "news");
    let feed = NewsFeedRecord {
        bot_id: fx.bots[0].id.clone(),
        routine_id: routine(&fx),
        created_at: 10,
    };
    fx.store.upsert_news_feed(&feed).expect("feed");
    assert!(fx.store.delete_bot(&fx.bots[0].id).expect("delete"));
    assert_eq!(fx.store.post(&made.id).expect("read"), None);
    assert_eq!(fx.store.news_feed(&feed.bot_id).expect("read"), None);
}
