use crate::tests::{Fixture, message_to};

#[test]
fn a_forgotten_note_goes_with_the_next_message_to_its_bot_only() {
    let fx = Fixture::new();
    let (scout, writer) = (&fx.bots[0].id, &fx.bots[1].id);
    fx.store
        .insert_memory_forget(scout, "- 2026-12-01 (owner) Uses Gmail.", "Uses Gmail.", 10)
        .expect("forget");
    fx.store
        .insert_memory_forget(scout, "- 2026-12-02 (me) Likes tea.", "Likes tea.", 20)
        .expect("forget");
    assert_eq!(
        fx.store
            .waiting_memory_forgets(scout)
            .expect("waiting")
            .len(),
        2
    );

    let (to_writer, delivery) = message_to(&fx.crew.id, writer, "hello");
    fx.store
        .insert_message(&to_writer, &delivery, None)
        .expect("to writer");
    assert!(
        fx.store
            .memory_forgets_sent_in(&to_writer.id)
            .expect("sent")
            .is_empty(),
        "another bot's message takes none"
    );

    let (to_scout, delivery) = message_to(&fx.crew.id, scout, "hello");
    fx.store
        .insert_message(&to_scout, &delivery, None)
        .expect("to scout");
    let sent = fx.store.memory_forgets_sent_in(&to_scout.id).expect("sent");
    let texts: Vec<_> = sent.iter().map(|forget| forget.text.as_str()).collect();
    assert_eq!(texts, ["Uses Gmail.", "Likes tea."]);
    assert!(
        fx.store
            .waiting_memory_forgets(scout)
            .expect("waiting")
            .is_empty()
    );

    let (next, delivery) = message_to(&fx.crew.id, scout, "again");
    fx.store
        .insert_message(&next, &delivery, None)
        .expect("next");
    assert!(
        fx.store
            .memory_forgets_sent_in(&next.id)
            .expect("sent")
            .is_empty(),
        "each note goes once"
    );
}

#[test]
fn a_note_put_back_is_not_told_and_one_already_told_stays() {
    let fx = Fixture::new();
    let scout = &fx.bots[0].id;
    fx.store
        .insert_memory_forget(scout, "- a", "a", 10)
        .expect("forget");
    let (message, delivery) = message_to(&fx.crew.id, scout, "hello");
    fx.store
        .insert_message(&message, &delivery, None)
        .expect("message");
    fx.store
        .insert_memory_forget(scout, "- b", "b", 20)
        .expect("forget");
    let told = fx.store.memory_forgets_sent_in(&message.id).expect("sent");
    let waiting = fx.store.waiting_memory_forgets(scout).expect("waiting");
    assert_eq!(waiting.len(), 1);

    fx.store.drop_memory_forget(told[0].id).expect("drop told");
    fx.store
        .drop_memory_forget(waiting[0].id)
        .expect("drop waiting");
    assert_eq!(
        fx.store
            .memory_forgets_sent_in(&message.id)
            .expect("sent")
            .len(),
        1,
        "what was told stays told"
    );
    assert!(
        fx.store
            .waiting_memory_forgets(scout)
            .expect("waiting")
            .is_empty()
    );
    assert!(
        fx.store.delete_bot(scout).expect("delete"),
        "the bot goes with them"
    );
}
