//! `bots.*` operations.

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{
    AgentKind, Bot, BotEffort, BotIdParams, BotModel, BotShape, BotState, BotsCreateParams,
    BotsListParams, BotsRestartParams, BotsSetPausedParams, BotsUpdateParams, ChatBody, Crew,
    NoticeCode, NoticeItem, NoticeLevel, PermissionMode, VersionAuthor,
};
use botloft_core::{avatar, now_ms, slug, validate};
use botloft_store::{BotRecord, Store};

use super::{ApiError, ApiResult, crews, pick_slug};
use crate::paths::SHARED_DIR;
use crate::state::{Daemon, Event};
use crate::versions::Origin;
use crate::workspace;

pub fn list(daemon: &Daemon, params: BotsListParams) -> ApiResult<Vec<Bot>> {
    let store = daemon.store();
    let records = match &params.crew_id {
        Some(crew_id) => {
            crews::find(&store, crew_id)?;
            store.bots(Some(crew_id), false)?
        }
        None => store.bots(None, false)?,
    };
    records
        .into_iter()
        .map(|record| {
            let crew = crews::find(&store, &record.crew_id)?;
            Ok(to_protocol(daemon, &store, &crew, record))
        })
        .collect()
}

/// The engine a bot is made for when nobody chose: the owner's setting, if
/// it is on, and the first one that is otherwise (spec 30.6).
pub(crate) fn default_agent(daemon: &Daemon) -> AgentKind {
    let agent = daemon.settings.get().default_agent;
    let on = daemon.supervisor.engines();
    if on.has(agent) {
        agent
    } else {
        on.kinds().next().unwrap_or(AgentKind::Claude)
    }
}

/// The engine for a new bot: the one `asked` for, if it is on, or the
/// owner's (spec 30.6).
pub(crate) fn agent_for_new(daemon: &Daemon, asked: Option<AgentKind>) -> ApiResult<AgentKind> {
    match asked {
        None => Ok(default_agent(daemon)),
        Some(agent) if daemon.supervisor.agent_enabled(agent) => Ok(agent),
        Some(agent) => Err(ApiError::validation(format!(
            "bots that run on {} are not available yet",
            agent.as_str()
        ))),
    }
}

pub fn create(daemon: &Daemon, params: BotsCreateParams) -> ApiResult<Bot> {
    let mut new = NewBot::check(
        &params.name,
        &params.role,
        &params.instructions,
        params.color,
        params.model,
        Some(agent_for_new(daemon, params.agent)?),
    )?;
    new.shape = params.shape;
    not_white(new.color.as_deref())?;
    let Some(crew_id) = params.crew_id else {
        // No crew: a new assistant (spec 46.3).
        if params.lead == Some(true) {
            return Err(ApiError::validation(
                "an assistant has no crew to lead; give a crewId to make a chief",
            ));
        }
        return super::assistants::create(daemon, new);
    };
    let store = daemon.store();
    let crew = crews::active(&store, &crew_id)?;
    super::maker::refuse(&crew, "works alone in its crew")?;
    super::assistants::refuse(&crew, "create another assistant instead")?;
    if params.lead == Some(true) {
        return super::lead::create_new_chief(daemon, store, crew, new);
    }
    let record = insert(daemon, &store, &crew, BotId::generate(), new)?;
    let bot = changed(daemon, &store, &crew, record);
    daemon.supervisor.wake();
    Ok(bot)
}

/// The fields of a new bot, checked.
pub(crate) struct NewBot {
    pub name: String,
    pub role: String,
    pub instructions: String,
    pub color: Option<String>,
    /// The shape of its toy; the one its role says when `None` (spec 44.2).
    pub shape: Option<BotShape>,
    pub agent: AgentKind,
    pub model: BotModel,
    pub effort: BotEffort,
}

impl NewBot {
    pub(crate) fn check(
        name: &str,
        role: &str,
        instructions: &str,
        color: Option<String>,
        model: Option<BotModel>,
        agent: Option<AgentKind>,
    ) -> ApiResult<Self> {
        Ok(Self {
            name: validate::name("name", name)?,
            role: validate::role(role)?,
            instructions: validate::instructions(instructions)?,
            color: color.as_deref().map(parse_color).transpose()?,
            shape: None,
            agent: agent.unwrap_or(AgentKind::Claude),
            model: model.unwrap_or(BotModel::Default),
            effort: BotEffort::Default,
        })
    }
}

/// Saves a bot in `crew` and writes its workspace, under the caller's lock
/// on the store; the caller announces it and wakes the supervisor. When
/// `crew.lead_bot_id` already names `id`, its rules say it leads.
pub(crate) fn insert(
    daemon: &Daemon,
    store: &Store,
    crew: &Crew,
    id: BotId,
    new: NewBot,
) -> ApiResult<BotRecord> {
    let handle = slug::slugify(&new.name, "bot");
    ensure_handle_free(store, &crew.id, &handle, None)?;
    let shape = new
        .shape
        .unwrap_or_else(|| crate::mascot::shape_for(crew, &new.name, &new.role));
    let color = match new.color {
        Some(color) => color,
        None => {
            let shown = crate::mascot::shown_shape(crew, &id, Some(shape));
            crate::mascot::color_for(store, crew, shown)?
        }
    };
    let slug = pick_slug(&handle, |candidate| {
        Ok(candidate == SHARED_DIR
            || store.bot_slug_exists(&crew.id, candidate)?
            // An assistant's folder is its crew's, already there (spec 46.2).
            || (!crew.is_solo() && daemon.paths.bot_workspace(crew, candidate).exists()))
    })?;

    // It stays on the version its model stands for today (spec 53.4).
    let model_version = match new.agent {
        AgentKind::Claude => crate::claude_models::stands_for(daemon, &new.model),
        _ => None,
    };
    let record = BotRecord {
        id,
        crew_id: crew.id.clone(),
        name: new.name,
        handle,
        slug,
        role: new.role,
        instructions: new.instructions,
        color,
        shape: Some(shape),
        wear: None,
        paused: false,
        permission_mode: if crew.auto_mode {
            PermissionMode::Auto
        } else {
            PermissionMode::Default
        },
        agent: new.agent,
        agent_model: None,
        allowed_commands: Vec::new(),
        plan_first: false,
        model: new.model,
        model_version,
        model_declined: None,
        model_in_use: None,
        effort: new.effort,
        effort_default: None,
        created_at: now_ms(),
        archived_at: None,
    };
    let crews = store.crews(true)?;
    workspace::prepare_bot(daemon.workspace_env(), crew, &crews, &record, &[])
        .map_err(ApiError::Workspace)?;
    store.insert_bot(&record)?;
    Ok(record)
}

/// The owner changes a bot from the app.
pub fn update(daemon: &Daemon, params: BotsUpdateParams) -> ApiResult<Bot> {
    update_by(daemon, params, Origin::by(VersionAuthor::Owner))
}

/// Changes a bot; a change to its instructions goes into its history as
/// `origin` made it (spec 8.10).
pub fn update_by(daemon: &Daemon, params: BotsUpdateParams, origin: Origin) -> ApiResult<Bot> {
    let store = daemon.store();
    let (crew, mut record) = active(&store, &params.bot_id)?;
    let instructions_before = record.instructions.clone();
    if params.name.is_some() {
        super::maker::refuse(&crew, "keeps its name in every language")?;
    }
    if let Some(name) = params.name {
        record.name = validate::name("name", &name)?;
        record.handle = slug::slugify(&record.name, "bot");
        ensure_handle_free(&store, &crew.id, &record.handle, Some(&record.id))?;
    }
    if let Some(role) = params.role {
        record.role = validate::role(&role)?;
    }
    if let Some(instructions) = params.instructions {
        record.instructions = validate::instructions(&instructions)?;
    }
    if let Some(color) = params.color {
        super::maker::refuse(&crew, "stays white")?;
        record.color = parse_color(&color)?;
        // The main assistant may wear the spark again after another color (spec 49.1).
        if !super::main_assistant::is_main(&store, &record.id)? {
            not_white(Some(&record.color))?;
        }
    }
    let mut relaunch = false;
    if let Some(commands) = params.allowed_commands {
        if record.agent == AgentKind::Claude {
            return Err(ApiError::validation(
                "a Claude Code bot asks the owner; allowed_commands is for other agents",
            ));
        }
        let commands = clean_commands(commands)?;
        relaunch = commands != record.allowed_commands;
        record.allowed_commands = commands;
    }
    if let Some(plan_first) = params.plan_first {
        // The rules say when to show the plan; the agent reads them at start.
        relaunch |= plan_first != record.plan_first;
        record.plan_first = plan_first;
    }
    // Rules first: if the disk write fails, nothing is saved. A running bot
    // reads them at its next start.
    super::mcp::write_rules(daemon, &store, &crew, &record).map_err(ApiError::Workspace)?;
    store.update_bot(&record)?;
    let crew = super::assistants::follow_name(daemon, &store, crew, &record.name)?;
    let id = record.id.clone();
    let instructions_after = record.instructions.clone();
    let bot = changed(daemon, &store, &crew, record);
    drop(store);
    crate::versions::instructions_changed(
        daemon,
        &id,
        &instructions_before,
        &instructions_after,
        origin,
    );
    if relaunch {
        // The agent reads its rules when it starts.
        daemon.supervisor.launch_settings_changed(&id);
    }
    Ok(bot)
}

/// The command prefixes as saved: trimmed, one line each, without repeats.
fn clean_commands(commands: Vec<String>) -> ApiResult<Vec<String>> {
    const MAX: usize = 50;
    const LONGEST: usize = 200;
    let mut clean: Vec<String> = Vec::new();
    for command in commands {
        let command = command.trim().to_owned();
        if command.is_empty() || clean.contains(&command) {
            continue;
        }
        if command.len() > LONGEST || command.contains(['\n', '\r', ')']) {
            return Err(ApiError::validation(
                "a command is one line of at most 200 characters, without a closing parenthesis",
            ));
        }
        clean.push(command);
    }
    if clean.len() > MAX {
        return Err(ApiError::validation("at most 50 commands"));
    }
    Ok(clean)
}

pub fn set_paused(daemon: &Daemon, params: BotsSetPausedParams) -> ApiResult<Bot> {
    let store = daemon.store();
    let (crew, mut record) = active(&store, &params.bot_id)?;
    if record.paused == params.paused {
        return Ok(to_protocol(daemon, &store, &crew, record));
    }
    record.paused = params.paused;
    store.update_bot(&record)?;
    let bot = changed(daemon, &store, &crew, record);
    daemon.supervisor.wake();
    daemon.cloud_tasks.wake();
    if bot.paused {
        daemon.browsers.close(&bot.id);
    }
    Ok(bot)
}

/// Restarts the process of one conversation, the main one by default;
/// `fresh` drops what it held (spec 40.5). Also the way out of
/// `auth_error` (spec 7.3).
pub fn restart(daemon: &Daemon, params: BotsRestartParams) -> ApiResult<Bot> {
    let store = daemon.store();
    let (crew, record) = active(&store, &params.bot_id)?;
    if record.paused || crew.paused {
        return Err(ApiError::Conflict(format!(
            "bot {} is paused; resume it instead",
            record.id
        )));
    }
    let fresh = params.fresh.unwrap_or(false);
    let seat = super::conversations::seat_of(&store, &record, params.conversation_id, true)?;
    // A sleeping bot forgets its conversation and keeps sleeping (spec 7.7):
    // nothing to start until something comes for it.
    if !(fresh && crate::context::forget_while_asleep(daemon, &store, &seat)) {
        daemon
            .supervisor
            .restart_in(&record.id, &seat.conversation, fresh);
    }
    let bot = to_protocol(daemon, &store, &crew, record);
    // The chat takes the store itself.
    drop(store);
    if fresh {
        // The chat keeps what came before; this line says it is forgotten.
        crate::chat::items::add_to(
            daemon,
            &seat,
            ChatBody::Notice(NoticeItem {
                level: NoticeLevel::Info,
                code: Some(NoticeCode::FreshStart),
                text: "A new conversation started here: what came before is not remembered."
                    .to_owned(),
            }),
        );
    }
    Ok(bot)
}

/// Archives the bot and stops its process. Archiving twice is not an error.
/// The workspace stays on disk for now (spec 14).
pub fn archive(daemon: &Daemon, params: BotIdParams) -> ApiResult<Bot> {
    let store = daemon.store();
    let mut record = find(&store, &params.bot_id)?;
    let crew = crews::find(&store, &record.crew_id)?;
    super::maker::refuse(&crew, "is always there: hide it in Settings instead")?;
    if record.archived_at.is_some() {
        return Ok(to_protocol(daemon, &store, &crew, record));
    }
    let at = super::archive::bot_time(&store, &record.id)?;
    record.archived_at = Some(at);
    store.update_bot(&record)?;
    super::lead::forget_archived(daemon, &store, &crew, &record.id)?;
    super::routines::archive_of(daemon, &store, &record.id, at);
    super::main_assistant::left(daemon, &store, &record.id);
    let bot = changed(daemon, &store, &crew, record);
    daemon.supervisor.wake();
    daemon.browsers.forget(&bot.id);
    crate::logins::forget_bot(daemon, &store, &bot.id);
    Ok(bot)
}

/// The protocol view of a stored bot, with the supervisor's live state.
pub(crate) fn to_protocol(daemon: &Daemon, store: &Store, crew: &Crew, record: BotRecord) -> Bot {
    let (live, generation) = daemon
        .supervisor
        .status(&record.id)
        .unwrap_or((BotState::Offline, None));
    let state = if record.archived_at.is_some() || crew.archived_at.is_some() {
        BotState::Archived
    } else {
        live
    };
    let workspace = daemon.paths.bot_workspace(crew, &record.slug);
    let last_activity = store.last_activity(&record.id).unwrap_or_else(|err| {
        tracing::warn!(bot = %record.id, "could not read the last activity: {err}");
        None
    });
    let last_reply_at = store.last_reply_at(&record.id).unwrap_or_else(|err| {
        tracing::warn!(bot = %record.id, "could not read the last reply: {err}");
        None
    });
    let read_through = store.read_through(&record.id).unwrap_or_else(|err| {
        tracing::warn!(bot = %record.id, "could not read what the owner read: {err}");
        None
    });
    let context = daemon.contexts.get(&record.id);
    let background = daemon.background.get(&record.id);
    let todos = daemon.todos.get(&record.id);
    let connectors = store.bot_connectors(&record.id).unwrap_or_default();
    // Given at start to every bot without one (spec 44.2); this only covers
    // a bot written since by a build that did not know shapes.
    let shape = record
        .shape
        .unwrap_or_else(|| crate::mascot::shape_for_role(&record.name, &record.role));
    Bot {
        id: record.id,
        crew_id: record.crew_id,
        name: record.name,
        handle: record.handle,
        slug: record.slug,
        role: record.role,
        instructions: record.instructions,
        color: record.color,
        shape,
        wear: record.wear,
        paused: record.paused,
        permission_mode: record.permission_mode,
        agent: record.agent,
        agent_model: record.agent_model,
        allowed_commands: record.allowed_commands,
        plan_first: record.plan_first,
        model: record.model,
        model_version: record.model_version,
        model_in_use: record.model_in_use,
        effort: record.effort,
        effort_default: record.effort_default,
        context,
        background,
        todos,
        connectors,
        state,
        generation,
        workspace: workspace.to_string_lossy().into_owned(),
        last_activity,
        last_reply_at,
        read_through,
        created_at: record.created_at,
        archived_at: record.archived_at,
    }
}

pub(crate) fn changed(daemon: &Daemon, store: &Store, crew: &Crew, record: BotRecord) -> Bot {
    let bot = to_protocol(daemon, store, crew, record);
    daemon.emit(Event::BotChanged(Box::new(bot.clone())));
    bot
}

pub(crate) fn find(store: &Store, id: &BotId) -> ApiResult<BotRecord> {
    store
        .bot(id)?
        .ok_or_else(|| ApiError::NotFound(format!("bot {id} does not exist")))
}

/// The bot and its crew, if the bot exists and is not archived.
pub(crate) fn active(store: &Store, id: &BotId) -> ApiResult<(Crew, BotRecord)> {
    let record = find(store, id)?;
    if record.archived_at.is_some() {
        return Err(ApiError::Conflict(format!("bot {id} is archived")));
    }
    let crew = crews::active(store, &record.crew_id)?;
    Ok((crew, record))
}

pub(crate) fn ensure_handle_free(
    store: &Store,
    crew: &CrewId,
    handle: &str,
    except: Option<&BotId>,
) -> ApiResult<()> {
    match store.active_bot_by_handle(crew, handle)? {
        Some(owner) if Some(&owner) != except => Err(ApiError::validation(format!(
            "another bot in this crew already answers to @{handle}; pick a different name"
        ))),
        _ => Ok(()),
    }
}

/// White is the Maker's (spec 36.3): the app draws it as the Maker.
fn not_white(color: Option<&str>) -> ApiResult<()> {
    if color == Some(super::maker::COLOR) {
        return Err(ApiError::validation("white is the Maker's color"));
    }
    Ok(())
}

fn parse_color(input: &str) -> ApiResult<String> {
    avatar::normalize_color(input)
        .ok_or_else(|| ApiError::validation("color must be a hex color like #5EC8FF"))
}
