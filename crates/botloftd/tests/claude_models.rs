//! The models that arrive without a new Botloft (spec 53): each agent stays
//! on the version it runs on until the owner moves it, a new one is news to
//! answer once, and a list that is not read leaves everything as it was.

mod common;

use std::time::Duration;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, Bot, BotModel, BotState, BotsCreateParams, BotsSetModelParams, ClaudeModel,
    ModelsAnswerParams,
};
use botloftd::claude_models::{answer, choose, learned, list};
use botloftd::service::{bots, models};
use botloftd::state::Event;
use common::stream;
use common::supervised::{Setup, arg_after, setup};
use serde_json::json;

const OPUS_55: &str = "claude-opus-5-5";
const OPUS_56: &str = "claude-opus-5-6";

fn model(value: &str, id: &str) -> ClaudeModel {
    ClaudeModel {
        value: value.parse().expect("a model"),
        id: Some(id.to_owned()),
        name: value.to_owned(),
        older: false,
    }
}

/// Claude Code's list on a plan whose default is `default`, with `opus` as
/// the newest Opus.
fn listed(default: &str, opus: &str) -> Vec<ClaudeModel> {
    vec![
        model("default", default),
        model("opus", opus),
        model(OPUS_55, OPUS_55),
        model("sonnet", "claude-sonnet-5-6"),
    ]
}

fn bot(s: &Setup, id: &BotId) -> Bot {
    bots::list(&s.daemon, Default::default())
        .expect("list")
        .into_iter()
        .find(|bot| bot.id == *id)
        .expect("bot")
}

fn set_model(s: &Setup, id: &BotId, model: BotModel) {
    let params = BotsSetModelParams {
        bot_id: id.clone(),
        model,
    };
    models::set_model(&s.daemon, params).expect("set model");
}

fn another(s: &Setup, name: &str, model: BotModel) -> BotId {
    let params = BotsCreateParams {
        crew_id: Some(bot(s, &s.bot).crew_id),
        name: name.into(),
        role: String::new(),
        instructions: String::new(),
        color: None,
        shape: None,
        model: Some(model),
        agent: None,
        lead: None,
    };
    bots::create(&s.daemon, params).expect("bot").id
}

/// The bots each new version waits for.
fn news(s: &Setup) -> Vec<(String, bool, Vec<BotId>)> {
    list(&s.daemon)
        .expect("list")
        .news
        .into_iter()
        .map(|news| {
            let bots = news.bots.into_iter().map(|bot| bot.bot_id).collect();
            (news.id, news.newer, bots)
        })
        .collect()
}

#[tokio::test(start_paused = true)]
async fn an_agent_stays_on_its_version_until_the_owner_moves_it() {
    let s = setup().await;
    let first = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    set_model(&s, &s.bot, BotModel::Opus);
    let second = s.runtime.process(2).await;
    assert!(first.killed());
    assert_eq!(
        arg_after(&second, "--model").as_deref(),
        Some("opus"),
        "before any list, the choice itself"
    );
    s.until(BotState::Idle).await;

    // The first list: the version it is on, with no restart.
    learned(&s.daemon, listed(OPUS_55, OPUS_55));
    assert_eq!(bot(&s, &s.bot).model_version.as_deref(), Some(OPUS_55));
    assert!(news(&s).is_empty());

    // Opus 5.6 arrives: news, and nobody moves.
    let mut events = s.daemon.subscribe();
    learned(&s.daemon, listed(OPUS_55, OPUS_56));
    assert_eq!(news(&s), [(OPUS_56.to_owned(), true, vec![s.bot.clone()])]);
    let told = std::iter::from_fn(|| events.try_recv().ok())
        .any(|event| matches!(event, Event::ModelsChanged(models) if models.news.len() == 1));
    assert!(told, "the app hears it");
    tokio::time::sleep(Duration::from_secs(30)).await;
    assert_eq!(s.runtime.processes().len(), 2);
    assert_eq!(bot(&s, &s.bot).model_version.as_deref(), Some(OPUS_55));

    // The owner moves it: it restarts on the new version.
    let params = ModelsAnswerParams {
        agent: AgentKind::Claude,
        id: OPUS_56.to_owned(),
        bot_ids: vec![s.bot.clone()],
    };
    assert!(answer(&s.daemon, params).expect("answer").news.is_empty());
    let third = s.runtime.process(3).await;
    assert_eq!(arg_after(&third, "--model").as_deref(), Some(OPUS_56));
    let now = bot(&s, &s.bot);
    assert_eq!(now.model, BotModel::Opus, "the choice is still the newest");
    assert_eq!(now.model_version.as_deref(), Some(OPUS_56));
}

#[tokio::test(start_paused = true)]
async fn who_is_left_out_stays_and_is_not_asked_again_about_that_version() {
    let s = setup().await;
    s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    learned(&s.daemon, listed(OPUS_55, OPUS_55));
    let ana = another(&s, "Ana", BotModel::Opus);
    let bia = another(&s, "Bia", BotModel::Opus);
    let pinned = another(&s, "Pin", OPUS_55.parse().expect("model"));
    assert_eq!(bot(&s, &ana).model_version.as_deref(), Some(OPUS_55));
    assert_eq!(bot(&s, &pinned).model_version, None);

    learned(&s.daemon, listed(OPUS_55, OPUS_56));
    let (id, _, waiting) = news(&s).remove(0);
    assert_eq!(id, OPUS_56);
    assert_eq!(waiting.len(), 2, "not the one on an exact version");
    let params = |id: &str, bots: Vec<BotId>| ModelsAnswerParams {
        agent: AgentKind::Claude,
        id: id.to_owned(),
        bot_ids: bots,
    };
    answer(&s.daemon, params(OPUS_56, vec![ana.clone()])).expect("answer");
    assert!(news(&s).is_empty());
    assert_eq!(bot(&s, &ana).model_version.as_deref(), Some(OPUS_56));
    assert_eq!(bot(&s, &bia).model_version.as_deref(), Some(OPUS_55));

    // The next version is a new question, to both.
    learned(&s.daemon, listed(OPUS_55, "claude-opus-5-7"));
    assert_eq!(news(&s)[0].2.len(), 2);
    // Choosing Opus again is the other way to move.
    set_model(&s, &bia, BotModel::Opus);
    assert_eq!(
        bot(&s, &bia).model_version.as_deref(),
        Some("claude-opus-5-7")
    );
    assert_eq!(news(&s)[0].2, std::slice::from_ref(&ana));
    // An answer about a version that is no longer the newest moves nobody.
    answer(&s.daemon, params(OPUS_56, vec![ana.clone()])).expect("answer");
    assert_eq!(bot(&s, &ana).model_version.as_deref(), Some(OPUS_56));
}

#[tokio::test(start_paused = true)]
async fn the_plans_default_is_held_too_and_an_older_list_moves_nobody() {
    let s = setup().await;
    s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    learned(&s.daemon, listed(OPUS_55, OPUS_56));
    assert_eq!(bot(&s, &s.bot).model_version.as_deref(), Some(OPUS_55));
    assert!(news(&s).is_empty(), "the plan's default did not change");

    // Another family becomes the default: news, but not a newer version.
    learned(&s.daemon, listed("claude-sonnet-5-6", OPUS_56));
    let one = |id: &str, newer: bool| vec![(id.to_owned(), newer, vec![s.bot.clone()])];
    assert_eq!(news(&s), one("claude-sonnet-5-6", false));
    learned(&s.daemon, listed(OPUS_56, OPUS_56));
    assert_eq!(news(&s), one(OPUS_56, true));
    // The Claude Code of before is back: its older list is no news.
    learned(&s.daemon, listed("claude-opus-5", "claude-opus-5"));
    assert!(news(&s).is_empty());
    assert_eq!(bot(&s, &s.bot).model_version.as_deref(), Some(OPUS_55));
}

#[tokio::test(start_paused = true)]
async fn the_first_list_holds_an_agent_at_the_version_it_reported() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    set_model(&s, &s.bot, BotModel::Opus);
    let process = {
        drop(process);
        s.runtime.process(2).await
    };
    s.until(BotState::Idle).await;
    let session = arg_after(&process, "--session-id").expect("session");
    process
        .emit(json!({
            "type": "system", "subtype": "init", "session_id": session,
            "model": OPUS_55, "permissionMode": "default",
        }))
        .await;
    tokio::time::sleep(Duration::from_millis(50)).await;

    // Claude Code was updated before Botloft ever read a list.
    learned(&s.daemon, listed(OPUS_55, OPUS_56));
    assert_eq!(bot(&s, &s.bot).model_version.as_deref(), Some(OPUS_55));
    assert_eq!(news(&s), [(OPUS_56.to_owned(), true, vec![s.bot.clone()])]);
}

#[tokio::test(start_paused = true)]
async fn a_model_botloft_does_not_know_runs_and_a_name_that_is_none_is_refused() {
    let s = setup().await;
    s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    let mut models = listed(OPUS_55, OPUS_56);
    models.push(model("saga", "claude-saga-7"));
    learned(&s.daemon, models);

    let saga = choose(&s.daemon, "saga").expect("a family newer than Botloft");
    set_model(&s, &s.bot, saga);
    let process = s.runtime.process(2).await;
    assert_eq!(arg_after(&process, "--model").as_deref(), Some("saga"));
    s.until(BotState::Idle).await;
    let session = s.turn(&process).await;
    assert!(!session.is_empty(), "its turns end like any other");
    process.emit(stream::init(&session)).await;

    assert_eq!(choose(&s.daemon, " opus ").expect("opus"), BotModel::Opus);
    let pinned = choose(&s.daemon, OPUS_56).expect("a version by its id");
    assert_eq!(pinned.as_str(), OPUS_56);
    let refused = choose(&s.daemon, "claude-opus-9-9").expect_err("not listed");
    let said = refused.to_string();
    assert!(said.contains("saga") && said.contains("sonnet"), "{said}");
}
