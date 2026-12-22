use super::*;
use crate::tests::{Fixture, message_to};

fn queue(fx: &Fixture, bot: usize, body: &str, next_attempt_at: i64) -> Delivery {
    let (message, mut delivery) = message_to(&fx.crew.id, &fx.bots[bot].id, body);
    delivery.next_attempt_at = next_attempt_at;
    fx.store
        .insert_message(&message, &delivery, None)
        .expect("insert");
    delivery
}

fn due(fx: &Fixture, now: i64) -> Vec<DeliveryId> {
    let due = fx.store.due_deliveries(now).expect("due");
    due.into_iter().map(|d| d.id).collect()
}

#[test]
fn each_bot_sends_its_oldest_delivery_one_at_a_time() {
    let fx = Fixture::new();
    let a1 = queue(&fx, 0, "a1", 0);
    let a2 = queue(&fx, 0, "a2", 0);
    let b1 = queue(&fx, 1, "b1", 50);
    assert_eq!(due(&fx, 10), vec![a1.id.clone()], "b1 is not due yet");
    assert_eq!(due(&fx, 50), vec![a1.id.clone(), b1.id.clone()]);

    let sending = fx.store.claim_delivery(&a1.id, 50, 1_000).expect("claim");
    assert_eq!(sending.map(|d| d.state), Some(DeliveryState::Sending));
    assert_eq!(
        fx.store.claim_delivery(&a1.id, 50, 1_000).expect("again"),
        None
    );
    assert_eq!(due(&fx, 50), vec![b1.id.clone()], "a2 waits for a1");

    let sent = fx
        .store
        .finish_delivery(
            &a1.id,
            DeliveryOutcome::Sent {
                generation: 1,
                turn_uuid: "u-1",
            },
            60,
        )
        .expect("finish")
        .expect("row");
    assert_eq!(sent.state, DeliveryState::Sent);
    assert_eq!(due(&fx, 60), [a2.id, b1.id]);
}

#[test]
fn a_failed_delivery_keeps_its_place_until_it_gives_up() {
    let fx = Fixture::new();
    let first = queue(&fx, 0, "first", 0);
    let second = queue(&fx, 0, "second", 0);
    fx.store.claim_delivery(&first.id, 0, 100).expect("claim");
    let failed = fx
        .store
        .finish_delivery(
            &first.id,
            DeliveryOutcome::Failed {
                error: "pipe gone",
                retry_at: Some(500),
            },
            10,
        )
        .expect("finish")
        .expect("row");
    assert_eq!((failed.state, failed.attempts), (DeliveryState::Pending, 1));
    assert_eq!(failed.last_error.as_deref(), Some("pipe gone"));
    assert!(due(&fx, 100).is_empty(), "the second waits behind it");
    assert_eq!(due(&fx, 500), vec![first.id.clone()]);

    let dead = fx
        .store
        .finish_delivery(
            &first.id,
            DeliveryOutcome::Failed {
                error: "pipe gone",
                retry_at: None,
            },
            600,
        )
        .expect("finish")
        .expect("row");
    assert_eq!((dead.state, dead.attempts), (DeliveryState::Dead, 2));
    assert_eq!(due(&fx, 600), [second.id]);
    assert_eq!(
        fx.store.delivery_backlog().expect("backlog"),
        DeliveryBacklog {
            pending: 1,
            dead: 1
        }
    );

    let retried = fx
        .store
        .retry_delivery(&first.id, 700)
        .expect("retry")
        .expect("row");
    assert_eq!(
        (retried.state, retried.attempts, retried.last_error),
        (DeliveryState::Pending, 0, None)
    );
    assert_eq!(
        fx.store.retry_delivery(&first.id, 700).expect("retry"),
        None
    );
}

#[test]
fn deferring_does_not_count_or_touch_updated_at() {
    let fx = Fixture::new();
    let delivery = queue(&fx, 0, "wait", 0);
    let deferred = fx
        .store
        .finish_delivery(&delivery.id, DeliveryOutcome::Defer { until: 5_000 }, 10)
        .expect("defer")
        .expect("row");
    assert_eq!(deferred.attempts, 0);
    assert_eq!(deferred.next_attempt_at, 5_000);
    assert_eq!(deferred.updated_at, delivery.updated_at);
}

#[test]
fn expired_leases_go_back_to_pending() {
    let fx = Fixture::new();
    let delivery = queue(&fx, 0, "lost", 0);
    fx.store
        .claim_delivery(&delivery.id, 0, 100)
        .expect("claim");
    assert!(fx.store.recover_leases(99).expect("early").is_empty());
    let recovered = fx.store.recover_leases(100).expect("recover");
    assert_eq!(recovered.len(), 1);
    assert_eq!(recovered[0].state, DeliveryState::Pending);
    assert_eq!(
        fx.store
            .deliveries(Some(DeliveryState::Pending), None)
            .expect("list")
            .len(),
        1
    );
}

fn send(fx: &Fixture, delivery: &Delivery, generation: u64, uuid: &str) -> Delivery {
    fx.store
        .claim_delivery(&delivery.id, 10, 1_000)
        .expect("claim");
    fx.store
        .finish_delivery(
            &delivery.id,
            DeliveryOutcome::Sent {
                generation,
                turn_uuid: uuid,
            },
            20,
        )
        .expect("finish")
        .expect("was sending")
}

#[test]
fn the_replay_marks_a_sent_delivery_read_once() {
    let fx = Fixture::new();
    let a1 = queue(&fx, 0, "a1", 0);
    let sent = send(&fx, &a1, 7, "uuid-a1");
    assert_eq!((sent.state, sent.read_at), (DeliveryState::Sent, None));
    let read = fx
        .store
        .mark_read("uuid-a1", 30)
        .expect("read")
        .expect("unread");
    assert_eq!((read.read_at, read.updated_at), (Some(30), 30));
    assert_eq!(fx.store.mark_read("uuid-a1", 40).expect("again"), None);
    assert_eq!(fx.store.mark_read("uuid-other", 40).expect("unknown"), None);
}

#[test]
fn deliveries_a_dead_process_never_began_go_back_or_give_up() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    let a1 = queue(&fx, 0, "a1", 0);
    let a2 = queue(&fx, 0, "a2", 0);
    let read = send(&fx, &a1, 7, "u1");
    fx.store.mark_read("u1", 25).expect("read");
    send(&fx, &a2, 7, "u2");
    let unread = fx.store.unread_deliveries(bot, 7).expect("unread");
    assert_eq!(unread.iter().map(|d| &d.id).collect::<Vec<_>>(), [&a2.id]);
    assert!(
        fx.store
            .unread_deliveries(bot, 8)
            .expect("other generation")
            .is_empty()
    );

    let reopened = fx
        .store
        .reopen_unread(&a2.id, "the bot's process ended", Some(500), 40)
        .expect("reopen")
        .expect("was unread");
    assert_eq!(
        (reopened.state, reopened.attempts, reopened.next_attempt_at),
        (DeliveryState::Pending, 1, 500)
    );
    assert_eq!(
        reopened.last_error.as_deref(),
        Some("the bot's process ended")
    );
    // The read one stays sent.
    assert_eq!(
        fx.store
            .reopen_unread(&read.id, "x", Some(1), 50)
            .expect("noop"),
        None
    );

    send(&fx, &a2, 9, "u3");
    let dead = fx
        .store
        .reopen_unread(&a2.id, "the bot's process ended", None, 60)
        .expect("give up")
        .expect("was unread");
    assert_eq!((dead.state, dead.attempts), (DeliveryState::Dead, 2));
}

#[test]
fn deliveries_a_stopped_daemon_left_unread_go_back_without_counting() {
    let fx = Fixture::new();
    let a1 = queue(&fx, 0, "a1", 0);
    let a2 = queue(&fx, 0, "a2", 0);
    let b1 = queue(&fx, 1, "b1", 0);
    send(&fx, &a1, 7, "u1");
    fx.store.mark_read("u1", 25).expect("read");
    send(&fx, &a2, 7, "u2");
    send(&fx, &b1, 3, "u3");

    let mut reopened = fx
        .store
        .reopen_left_behind("the daemon stopped", 40)
        .expect("reopen");
    reopened.sort_by(|a, b| a.id.as_str().cmp(b.id.as_str()));
    let mut expected = vec![a2.id.clone(), b1.id.clone()];
    expected.sort_by(|a, b| a.as_str().cmp(b.as_str()));
    assert_eq!(
        reopened.iter().map(|d| d.id.clone()).collect::<Vec<_>>(),
        expected
    );
    for delivery in &reopened {
        assert_eq!(
            (delivery.state, delivery.attempts, delivery.next_attempt_at),
            (DeliveryState::Pending, 0, 40)
        );
        assert_eq!(delivery.last_error.as_deref(), Some("the daemon stopped"));
    }
    // The one the bot began stays sent, and the queue keeps its order.
    assert!(
        fx.store
            .unread_deliveries(&fx.bots[0].id, 7)
            .expect("unread")
            .is_empty()
    );
    assert_eq!(due(&fx, 40), [a2.id, b1.id]);
    assert!(
        fx.store
            .reopen_left_behind("again", 50)
            .expect("nothing left")
            .is_empty()
    );
}

#[test]
fn each_conversation_knows_the_message_it_took_up_last() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    let main = ConversationId::main_of(bot);
    let other = ConversationId::generate();
    let first = queue(&fx, 0, "first", 0);
    send(&fx, &first, 1, "u1");
    fx.store.mark_read("u1", 30).expect("read");
    let (message, mut aside) = message_to(&fx.crew.id, bot, "aside");
    aside.conversation_id = other.clone();
    fx.store
        .insert_message(&message, &aside, None)
        .expect("insert");
    send(&fx, &aside, 2, "u2");
    fx.store.mark_read("u2", 40).expect("read");
    // Sent but not begun: not what the conversation works on yet.
    let waiting = queue(&fx, 0, "waiting", 0);
    send(&fx, &waiting, 1, "u3");

    let last = |conversation: &ConversationId| {
        fx.store
            .last_read_message_in(bot, conversation)
            .expect("last")
    };
    assert_eq!(last(&main), Some(first.message_id));
    assert_eq!(last(&other), Some(aside.message_id));
    assert_eq!(
        fx.store
            .last_read_message_in(&fx.bots[1].id, &main)
            .expect("another bot"),
        None
    );
}

#[test]
fn a_moment_knows_the_message_the_bot_took_up_last_in_any_conversation() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    let first = queue(&fx, 0, "first", 0);
    send(&fx, &first, 1, "u1");
    fx.store.mark_read("u1", 30).expect("read");
    let (message, mut aside) = message_to(&fx.crew.id, bot, "aside");
    aside.conversation_id = ConversationId::generate();
    fx.store
        .insert_message(&message, &aside, None)
        .expect("insert");
    send(&fx, &aside, 2, "u2");
    fx.store.mark_read("u2", 40).expect("read");

    let at = |moment: i64| {
        fx.store
            .last_read_message_before(bot, moment)
            .expect("last")
    };
    assert_eq!(at(29), None, "nothing was taken up yet");
    assert_eq!(at(35), Some(first.message_id));
    assert_eq!(at(40), Some(aside.message_id.clone()));
    assert_eq!(at(1_000), Some(aside.message_id));
}
