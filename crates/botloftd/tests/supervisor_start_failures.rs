//! An agent that does not come up (spec 7.3): the owner is told why in its
//! chat, once for each run of failures, while the tries go on with a growing
//! delay; and one woken while Claude Code cannot be used stays offline
//! (7.4). On a FakeRuntime, with the tokio clock paused.

mod common;

use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::{BotState, BotsCreateParams, CrewsCreateParams, NoticeCode};
use botloftd::service::{bots, crews};
use botloftd::supervisor::{self, ClaudeSource};
use common::context::notices;
use common::supervised::setup;
use common::{new_daemon, test_settings};

fn start_failed(text: &str) -> (NoticeCode, String) {
    (NoticeCode::StartFailed, text.to_owned())
}

#[tokio::test(start_paused = true)]
async fn a_start_that_fails_is_told_once_while_the_tries_back_off() {
    let s = setup().await;
    // As a missing program would: every try fails for a while.
    for _ in 0..20 {
        s.runtime.fail_next_spawn();
    }
    s.until(BotState::Backoff).await;
    let told = [start_failed(
        "Botloft could not start this agent: fake spawn failure. It keeps trying, less often \
         each time.",
    )];
    assert_eq!(notices(&s), told);

    // The tries go on, each later than the one before: twenty in a row
    // with no wait would be over by now.
    tokio::time::sleep(Duration::from_secs(1)).await;
    assert!(s.runtime.processes().is_empty(), "it does not loop fast");
    assert_eq!(s.state(), BotState::Backoff);
    assert_eq!(notices(&s), told, "one notice for the whole row");

    // The program is back: the agent starts, and nothing more is said.
    s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    assert_eq!(notices(&s), told);

    // The owner starts it again and that fails too: this one is news.
    s.runtime.fail_next_spawn();
    s.daemon.supervisor.restart(&s.bot, false);
    s.runtime.process(2).await;
    assert_eq!(notices(&s), [told[0].clone(), told[0].clone()]);
}

#[tokio::test(start_paused = true)]
async fn a_process_that_ends_as_soon_as_it_starts_is_told_the_second_time() {
    let s = setup().await;
    s.runtime.process(1).await.exit(1).await;
    let second = s.runtime.process(2).await;
    // Once may be a conversation that could not be resumed (spec 7.3).
    assert_eq!(notices(&s), []);
    second.exit(1).await;
    let third = s.runtime.process(3).await;
    let told = [start_failed(
        "This agent stops right after it starts (exit code 1). Botloft keeps trying, less \
         often each time.",
    )];
    assert_eq!(notices(&s), told);
    third.exit(1).await;
    let fourth = s.runtime.process(4).await;
    assert_eq!(notices(&s), told, "one notice for the whole row");

    // One that lasts and then ends is a crash like any other, and ends
    // the row: the next two that end at once are told again.
    tokio::time::sleep(Duration::from_secs(20)).await;
    fourth.exit(1).await;
    s.runtime.process(5).await.exit(1).await;
    assert_eq!(notices(&s), told);
    s.runtime.process(6).await.exit(1).await;
    s.runtime.process(7).await;
    assert_eq!(notices(&s), [told[0].clone(), told[0].clone()]);
}

#[tokio::test(start_paused = true)]
async fn an_agent_woken_while_claude_code_is_missing_stays_offline() {
    let mut settings = test_settings();
    settings.claude = ClaudeSource::Discover {
        configured: r"C:\no\such\claude.exe".to_owned(),
    };
    let parts = new_daemon(settings);
    let daemon = parts.daemon;
    daemon
        .settings
        .set_sleep_after(Some(Duration::from_secs(600)));
    let crew = crews::create(
        &daemon,
        CrewsCreateParams {
            auto_mode: None,
            name: "Ops".into(),
            work_folder: None,
            lead: None,
        },
    )
    .expect("crew");
    let params = BotsCreateParams {
        crew_id: Some(crew.id),
        name: "Scout".into(),
        role: String::new(),
        instructions: String::new(),
        color: None,
        shape: None,
        model: None,
        agent: None,
        lead: None,
    };
    let bot = bots::create(&daemon, params).expect("bot").id;
    tokio::spawn(supervisor::run(Arc::clone(&daemon)));
    let state = || daemon.supervisor.status(&bot).map(|(state, _)| state);
    let until = |wanted: BotState| {
        let state = &state;
        async move {
            for _ in 0..600 {
                if state() == Some(wanted) {
                    return;
                }
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
            panic!("the bot never reached {wanted:?}; it is {:?}", state());
        }
    };
    // With nothing to do it sleeps, Claude Code or not (spec 7.7).
    until(BotState::Sleeping).await;

    // A message came for it, as the courier says.
    daemon.supervisor.wake_up(&bot);
    until(BotState::Offline).await;
    // It waits for Claude Code where the owner sees why (the app's banner),
    // and does not go back to sleep at each pass with its message waiting.
    for _ in 0..300 {
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert_eq!(state(), Some(BotState::Offline));
    }
    assert!(parts.runtime.processes().is_empty());
}
