//! New Codex and Antigravity models (spec 53.8): the last list stands when
//! the program does not answer, an agent stays on its model until the owner
//! moves it, and a later one of the same family is news to answer once.

mod common;

use std::sync::Arc;
use std::time::Duration;

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{
    AgentKind, AgentModel, AgentsModelsParams, Bot, BotState, BotsCreateParams,
    BotsSetAgentModelParams, CrewsCreateParams, ModelNews, ModelsAnswerParams,
};
use botloftd::claude_models::{answer, list as claude_list};
use botloftd::engine_models::{learned, list};
use botloftd::runtime::fake::{FakeProcess, FakeRuntime};
use botloftd::service::{ApiError, bots, crews, models};
use botloftd::state::{Daemon, Event};
use botloftd::supervisor;
use common::agy::{initialize, session};
use common::{every_engine, new_daemon, test_settings};
use serde_json::{Value, json};

const SOL_60: &str = "gpt-6-sol";
const SOL_62: &str = "gpt-6.2-sol";

struct Setup {
    daemon: Arc<Daemon>,
    runtime: FakeRuntime,
    crew: CrewId,
    dir: tempfile::TempDir,
}

/// A daemon where both engines are on and neither program is there.
fn setup() -> Setup {
    let mut settings = test_settings();
    settings.engines = every_engine();
    settings.codex_path = r"C:\Codex\codex.exe".to_owned();
    settings.agy_path = r"C:\Agy\agy.exe".to_owned();
    let parts = new_daemon(settings);
    let params = CrewsCreateParams {
        auto_mode: None,
        name: "Ops".into(),
        work_folder: None,
        lead: None,
    };
    let crew = crews::create(&parts.daemon, params).expect("crew").id;
    tokio::spawn(supervisor::run(Arc::clone(&parts.daemon)));
    Setup {
        daemon: parts.daemon,
        runtime: parts.runtime,
        crew,
        dir: parts.dir,
    }
}

impl Setup {
    fn agent(&self, name: &str, agent: AgentKind) -> BotId {
        let params = BotsCreateParams {
            crew_id: Some(self.crew.clone()),
            name: name.into(),
            role: String::new(),
            instructions: String::new(),
            color: None,
            shape: None,
            model: None,
            agent: Some(agent),
            lead: None,
        };
        bots::create(&self.daemon, params).expect("bot").id
    }

    fn bot(&self, id: &BotId) -> Bot {
        bots::list(&self.daemon, Default::default())
            .expect("list")
            .into_iter()
            .find(|bot| bot.id == *id)
            .expect("bot")
    }

    fn choose(&self, id: &BotId, model: Option<&str>) {
        let params = BotsSetAgentModelParams {
            bot_id: id.clone(),
            model: model.map(str::to_owned),
        };
        models::set_agent_model(&self.daemon, params).expect("set model");
    }

    fn models(&self, agent: AgentKind) -> Result<Vec<String>, ApiError> {
        let listed = list(&self.daemon, AgentsModelsParams { agent })?;
        Ok(listed.into_iter().map(|model| model.id).collect())
    }

    fn news(&self) -> Vec<ModelNews> {
        claude_list(&self.daemon).expect("list").news
    }

    fn answer(&self, agent: AgentKind, id: &str, bots: &[&BotId]) {
        let params = ModelsAnswerParams {
            agent,
            id: id.to_owned(),
            bot_ids: bots.iter().map(|id| (*id).clone()).collect(),
        };
        answer(&self.daemon, params).expect("answer");
    }

    async fn until(&self, id: &BotId, state: BotState) {
        for _ in 0..600 {
            if self.daemon.supervisor.status(id).map(|(s, _)| s) == Some(state) {
                return;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        panic!("bot never reached {state:?}");
    }
}

fn listed(ids: &[&str]) -> Vec<AgentModel> {
    ids.iter()
        .map(|id| AgentModel {
            id: (*id).to_owned(),
            name: id.to_uppercase(),
            ..AgentModel::default()
        })
        .collect()
}

/// Antigravity's handshake up to its session, which starts on `model` and
/// can go to those of `others`.
async fn session_on(process: &FakeProcess, model: &str, others: &[&str]) {
    initialize(process, "1.6.3").await;
    let new = sent(process, "session/new").await;
    let mut session = session("s-1");
    session["models"]["currentModelId"] = json!(model);
    session["models"]["availableModels"] =
        others.iter().map(|id| json!({ "modelId": id })).collect();
    common::agy::answer(process, &new, session).await;
}

/// Codex's handshake up to its thread, which it says runs on `model`.
/// Returns the model it was asked for.
async fn thread_on(process: &FakeProcess, model: &str) -> Value {
    common::codex::hello(process).await;
    let start = sent(process, "thread/start").await;
    let result = json!({ "thread": { "id": "th-1" }, "model": model });
    process
        .emit(json!({ "id": start["id"], "result": result }))
        .await;
    tokio::time::sleep(Duration::from_millis(50)).await;
    start["params"]["model"].clone()
}

async fn sent(process: &FakeProcess, method: &str) -> Value {
    for _ in 0..600 {
        let mut lines = process.input_lines().into_iter();
        if let Some(line) = lines.find(|line| line["method"] == method) {
            return line;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("never sent {method}");
}

#[tokio::test(start_paused = true)]
async fn the_last_list_stands_when_the_program_does_not_answer() {
    let s = setup();
    // The list an earlier daemon kept.
    let folder = s.daemon.paths.home.join("models");
    std::fs::create_dir_all(&folder).expect("folder");
    let kept = json!({ "models": [{ "id": SOL_60, "name": "GPT-6 Sol" }], "checkedAt": 1 });
    std::fs::write(folder.join("codex.json"), kept.to_string()).expect("kept");
    assert_eq!(s.models(AgentKind::Codex).expect("kept"), [SOL_60]);
    // Never read: there is nothing to give.
    let refused = s.models(AgentKind::Agy).expect_err("no list");
    assert!(matches!(refused, ApiError::Conflict(_)), "{refused}");
    assert!(s.models(AgentKind::Claude).is_err(), "models.list has them");

    // The apps get what there is with Claude's, and no program runs for it.
    let told = claude_list(&s.daemon).expect("list").engines;
    assert_eq!(told.len(), 1, "only what was read: {told:?}");
    assert_eq!(told[0].agent, AgentKind::Codex);
    assert_eq!(told[0].models[0].id, SOL_60);

    // A new reading takes its place, on disk too.
    learned(&s.daemon, AgentKind::Codex, listed(&[SOL_62, SOL_60]));
    assert_eq!(s.models(AgentKind::Codex).expect("new"), [SOL_62, SOL_60]);
    let file = std::fs::read_to_string(folder.join("codex.json")).expect("file");
    assert!(file.contains(SOL_62), "{file}");
    assert!(!folder.join("agy.json").exists(), "each has its own");
    drop(s.dir);
}

#[tokio::test(start_paused = true)]
async fn a_later_model_is_news_and_the_owner_picks_who_moves() {
    let s = setup();
    learned(
        &s.daemon,
        AgentKind::Codex,
        listed(&[SOL_60, "gpt-5.6-luna"]),
    );
    let ana = s.agent("Ana", AgentKind::Codex);
    let bia = s.agent("Bia", AgentKind::Codex);
    let cid = s.agent("Cid", AgentKind::Codex);
    for (id, model) in [(&ana, SOL_60), (&bia, SOL_60), (&cid, "gpt-5.6-luna")] {
        s.choose(id, Some(model));
    }
    assert!(s.news().is_empty());

    let mut events = s.daemon.subscribe();
    learned(
        &s.daemon,
        AgentKind::Codex,
        listed(&[SOL_62, SOL_60, "gpt-5.6-luna"]),
    );
    let told = std::iter::from_fn(|| events.try_recv().ok())
        .any(|event| matches!(event, Event::ModelsChanged(models) if models.news.len() == 1));
    assert!(told, "the app hears it");
    let news = s.news().remove(0);
    assert_eq!((news.agent, news.id.as_str()), (AgentKind::Codex, SOL_62));
    assert_eq!(news.name.as_deref(), Some("GPT-6.2-SOL"));
    assert!(news.newer);
    let waiting: Vec<_> = news.bots.iter().map(|bot| &bot.bot_id).collect();
    assert_eq!(waiting, [&ana, &bia], "not the one of another family");
    assert_eq!(news.bots[0].from, SOL_60);
    assert_eq!(news.bots[0].from_name.as_deref(), Some("GPT-6-SOL"));
    assert_eq!(s.bot(&ana).agent_model.as_deref(), Some(SOL_60), "nobody");

    // An answer for another engine is not about these.
    s.answer(AgentKind::Agy, SOL_62, &[&ana]);
    assert_eq!(s.news().len(), 1);
    s.answer(AgentKind::Codex, SOL_62, &[&ana]);
    assert!(s.news().is_empty());
    assert_eq!(s.bot(&ana).agent_model.as_deref(), Some(SOL_62));
    assert_eq!(s.bot(&bia).agent_model.as_deref(), Some(SOL_60));

    // The next one is a new question, to both.
    let later = ["gpt-6.3-sol", SOL_62, SOL_60, "gpt-5.6-luna"];
    learned(&s.daemon, AgentKind::Codex, listed(&later));
    assert_eq!(s.news()[0].bots.len(), 2);
    // Picking an earlier model from a list that has the later one is the
    // owner's answer.
    s.choose(&bia, Some(SOL_62));
    let news = s.news();
    assert_eq!(news[0].bots.len(), 1);
    assert_eq!(news[0].bots[0].bot_id, ana);
}

#[tokio::test(start_paused = true)]
async fn an_agent_on_the_engines_default_stays_on_the_model_it_ran_on() {
    let s = setup();
    learned(&s.daemon, AgentKind::Codex, listed(&[SOL_60]));
    let bot = s.agent("Ana", AgentKind::Codex);
    let first = s.runtime.process(1).await;
    assert_eq!(thread_on(&first, SOL_60).await, Value::Null, "its default");
    s.until(&bot, BotState::Idle).await;
    let held = |s: &Setup| s.bot(&bot).model_version;
    assert_eq!(held(&s).as_deref(), Some(SOL_60));
    assert_eq!(s.bot(&bot).agent_model, None, "still on the default");

    // The default becomes another one: it is asked, and does not move.
    learned(&s.daemon, AgentKind::Codex, listed(&[SOL_62, SOL_60]));
    s.daemon.supervisor.launch_settings_changed(&bot);
    let second = s.runtime.process(2).await;
    assert_eq!(thread_on(&second, SOL_60).await, SOL_60);
    assert_eq!(s.news()[0].bots.len(), 1);
    assert_eq!(held(&s).as_deref(), Some(SOL_60));
    s.until(&bot, BotState::Idle).await;

    // The owner moves it: it starts on the new one, still on the default.
    s.answer(AgentKind::Codex, SOL_62, &[&bot]);
    let third = s.runtime.process(3).await;
    assert_eq!(thread_on(&third, SOL_62).await, SOL_62);
    assert_eq!(s.bot(&bot).agent_model, None);
    assert_eq!(held(&s).as_deref(), Some(SOL_62));
}

#[tokio::test(start_paused = true)]
async fn a_default_that_is_gone_or_chosen_again_is_the_engines_own() {
    let s = setup();
    learned(&s.daemon, AgentKind::Codex, listed(&[SOL_62, SOL_60]));
    let bot = s.agent("Ana", AgentKind::Codex);
    let first = s.runtime.process(1).await;
    thread_on(&first, SOL_60).await;
    s.until(&bot, BotState::Idle).await;
    assert_eq!(s.bot(&bot).model_version.as_deref(), Some(SOL_60));
    assert!(s.news().is_empty(), "the engine had the later one already");

    // The default again, which is another model today.
    s.choose(&bot, None);
    assert_eq!(s.bot(&bot).model_version, None);
    let second = s.runtime.process(2).await;
    assert_eq!(thread_on(&second, SOL_62).await, Value::Null);
    assert_eq!(s.bot(&bot).model_version.as_deref(), Some(SOL_62));
    s.until(&bot, BotState::Idle).await;

    // The account no longer has it: Codex says what it runs on now.
    learned(&s.daemon, AgentKind::Codex, listed(&["gpt-7-luna"]));
    s.daemon.supervisor.launch_settings_changed(&bot);
    let third = s.runtime.process(3).await;
    assert_eq!(thread_on(&third, "gpt-7-luna").await, Value::Null);
    assert_eq!(s.bot(&bot).model_version.as_deref(), Some("gpt-7-luna"));
}

#[tokio::test(start_paused = true)]
async fn the_first_list_holds_an_antigravity_agent_where_it_last_ran() {
    let s = setup();
    let bot = s.agent("Zed", AgentKind::Agy);
    let process = s.runtime.process(1).await;
    session_on(&process, "gemini-3.8-flash-low", &[]).await;
    s.until(&bot, BotState::Idle).await;
    assert_eq!(s.bot(&bot).model_version, None, "no list yet");

    let flash = |version: &str| {
        let id = |effort: &str| format!("gemini-{version}-flash-{effort}");
        [id("low"), id("high")]
    };
    let (old, new) = (flash("3.8"), flash("3.9"));
    let ids: Vec<&str> = new.iter().chain(&old).map(String::as_str).collect();
    learned(&s.daemon, AgentKind::Agy, listed(&ids));
    assert_eq!(
        s.bot(&bot).model_version.as_deref(),
        Some("gemini-3.8-flash-low")
    );
    assert_eq!(s.news()[0].id, "gemini-3.9-flash-low", "the effort it has");
    s.answer(AgentKind::Agy, "gemini-3.9-flash-low", &[&bot]);
    let second = s.runtime.process(2).await;
    session_on(&second, "gemini-3.8-flash-low", &ids).await;
    let asked = sent(&second, "session/set_model").await;
    assert_eq!(asked["params"]["modelId"], "gemini-3.9-flash-low");
}
