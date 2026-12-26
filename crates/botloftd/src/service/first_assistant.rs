//! The main assistant is there from the start (spec 49.1): Botloft makes one
//! once, the first time it runs with none, so the owner meets it instead of
//! being asked to create it. Made in the language the app is read in, as
//! Botloft's white spark, the look the Maker has (36.3); the owner gives it
//! its name in its welcome (49.2). After that it is theirs:
//! they may choose another, or none, and Botloft makes no second one.

use botloft_core::ids::BotId;
use botloft_core::protocol::{AgentKind, BotEffort, BotModel, BotsUpdateParams, MainAssistant};
use tracing::info;

use super::bots::{self, NewBot};
use super::{ApiResult, assistants, main_assistant, maker, welcome};
use crate::state::Daemon;

/// What a main assistant is made with, until the owner changes it.
struct Words {
    name: &'static str,
    role: &'static str,
    instructions: &'static str,
}

const ENGLISH: Words = Words {
    name: "Juno",
    role: "Helps me with my day",
    instructions: "You are my personal assistant. Answer in a short and direct way. Before you \
                   start something big, check with me what I want.",
};
const PORTUGUESE: Words = Words {
    name: "Lia",
    role: "Me ajuda no dia a dia",
    instructions: "Você é o meu assistente pessoal. Responda de forma curta e direta. Antes de \
                   começar algo grande, confirme comigo o que eu quero.",
};
const SPANISH: Words = Words {
    name: "Lía",
    role: "Me ayuda en el día a día",
    instructions: "Eres mi asistente personal. Responde de forma corta y directa. Antes de \
                   empezar algo grande, confirma conmigo lo que quiero.",
};

/// The model and effort a main assistant starts on in Claude Code, by the
/// owner's choice (2026-12-06): Opus, the newest of it that day, at medium.
/// On another engine it starts on that one's own.
pub const MODEL: BotModel = BotModel::Opus;
pub const EFFORT: BotEffort = BotEffort::Medium;

fn words(locale: &str) -> &'static Words {
    if locale.starts_with("pt") {
        &PORTUGUESE
    } else if locale.starts_with("es") {
        &SPANISH
    } else {
        &ENGLISH
    }
}

/// Makes the main assistant when Botloft never made one and the owner has
/// none, once at start. Returns the one it made.
pub fn ensure(daemon: &Daemon) -> ApiResult<Option<BotId>> {
    {
        let store = daemon.store();
        if store.main_assistant_made()? {
            return Ok(None);
        }
        if main_assistant::current(&store)?.is_some() {
            // The owner chose theirs before Botloft made any.
            store.set_main_assistant_made()?;
            return Ok(None);
        }
    }
    let words = words(&daemon.desktop.locale());
    // Where the owner's new agents run: Claude Code, until they chose another.
    let agent = bots::default_agent(daemon);
    let on_claude = agent == AgentKind::Claude;
    let mut new = NewBot::check(
        words.name,
        words.role,
        words.instructions,
        Some(maker::COLOR.to_owned()),
        on_claude.then_some(MODEL),
        Some(agent),
    )?;
    if on_claude {
        new.effort = EFFORT;
    }
    let bot = assistants::create(daemon, new)?;
    main_assistant::set_main(
        daemon,
        MainAssistant {
            bot_id: Some(bot.id.clone()),
        },
    )?;
    daemon.store().set_main_assistant_made()?;
    info!(bot = %bot.id, "the main assistant was made");
    Ok(Some(bot.id))
}

/// Once, for a main assistant from before its model was chosen: one still
/// on the plan's default model and effort runs on Opus at medium. A model
/// or effort the owner picked stays, and so does an agent other than Claude.
pub fn opus_once(daemon: &Daemon) -> ApiResult<bool> {
    let store = daemon.store();
    if store.main_assistant_opus_given()? {
        return Ok(false);
    }
    let record = match main_assistant::current(&store)? {
        Some(main) => store.bot(&main)?,
        None => None,
    };
    let given = match record {
        Some(mut record)
            if record.agent == AgentKind::Claude
                && record.model == BotModel::Default
                && record.effort == BotEffort::Default =>
        {
            record.model = MODEL;
            record.model_version = crate::claude_models::stands_for(daemon, &MODEL);
            record.effort = EFFORT;
            store.update_bot(&record)?;
            store.set_effort_default(&record.id, None)?;
            info!(bot = %record.id, "the main assistant runs on Opus at medium");
            true
        }
        _ => false,
    };
    store.set_main_assistant_opus_given()?;
    Ok(given)
}

/// The app said which language it shows: a main assistant still as Botloft
/// made it, whose welcome nobody answered, takes that language's words.
pub fn localize(daemon: &Daemon, locale: &str) {
    let now = words(locale);
    let main = {
        let store = daemon.store();
        let Ok(Some(main)) = main_assistant::current(&store) else {
            return;
        };
        let Ok(Some(record)) = store.bot(&main) else {
            return;
        };
        let untouched = [&ENGLISH, &PORTUGUESE, &SPANISH].iter().any(|made| {
            record.name == made.name
                && record.role == made.role
                && record.instructions == made.instructions
        });
        if !untouched || record.name == now.name || !welcome::open(&store, &main).unwrap_or(false) {
            return;
        }
        main
    };
    let renamed = bots::update(
        daemon,
        BotsUpdateParams {
            bot_id: main,
            name: Some(now.name.to_owned()),
            role: Some(now.role.to_owned()),
            instructions: Some(now.instructions.to_owned()),
            color: None,
            allowed_commands: None,
            plan_first: None,
        },
    );
    if let Err(err) = renamed {
        tracing::warn!("could not put the main assistant in the app's language: {err}");
    }
}
