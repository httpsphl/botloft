//! Starting a bot process (spec 7.4) and following it until it exits.

use std::ffi::OsString;
use std::io;
use std::sync::{Arc, Weak};

use botloft_core::ids::{BotId, random_uuid};
use botloft_core::protocol::{BotState, Crew};
use botloft_store::BotRecord;
use tokio::sync::mpsc;
use tokio::time::Instant;
use tracing::{debug, warn};

use super::slot::StopIntent;
use super::{Inner, STABLE_AFTER, Supervisor, trouble};
use crate::agent::{self, AttachInput, LaunchFiles, LaunchPlan};
use crate::chat::{LIVE_TEXT_EVERY, StreamReader};
use crate::platform;
use crate::runtime::claude::Claude;
use crate::runtime::{ProcessEvent, SpawnSpec};
use crate::seat::Seat;
use crate::secrets::{self, TokenHash};
use crate::state::Daemon;
use crate::{approvals, context, courier, mcp_secrets, routines, workspace};

impl Supervisor {
    /// The process of `generation` ended: restart it, or settle if the
    /// daemon stopped it on purpose (spec 7.3). What it had not begun goes
    /// back in the queue, and open approvals expire.
    pub(super) fn on_exit(
        &self,
        daemon: &Arc<Daemon>,
        bot: &BotId,
        generation: u64,
        code: Option<u32>,
    ) {
        let mut inner = self.lock();
        let Inner { slots, tokens, .. } = &mut *inner;
        // Generations are unique: one names the conversation too.
        let Some(slot) = slots
            .values_mut()
            .find(|slot| slot.bot == *bot && slot.generation == Some(generation))
        else {
            return;
        };
        let main = slot.main;
        let seat = Seat::new(bot.clone(), slot.conversation.clone());
        let Some(running) = slot.running.take() else {
            return;
        };
        tokens.remove(&running.token_hash);
        slot.clear_work();
        slot.limited_until = None;
        let ran = running.started.elapsed();
        let resumed = running.resumed;
        // Closing the job kills anything the bot left behind.
        drop(running);
        debug!(bot = %bot, generation, ?code, ran_ms = ran.as_millis() as u64, "bot exited");
        // One that keeps ending as soon as it starts is told to the owner.
        let early = ran < self.settings.fresh_start_if_dies_within;
        // Its conversation is not to blame for a process that was refused.
        let refused = slot.trouble.was_refused();
        let told = slot.trouble.after_exit(slot.stop.is_some(), early, code);

        match slot.stop.take() {
            Some(StopIntent::Restart { fresh }) => {
                slot.fresh_next |= fresh;
                slot.restart_at = Some(Instant::now());
            }
            Some(StopIntent::Halt(state)) => {
                slot.restart_at = None;
                self.set_state(bot, slot, state);
            }
            None => {
                if resumed && early && !refused {
                    slot.fresh_next = true;
                }
                if ran >= STABLE_AFTER {
                    slot.backoff.reset();
                }
                slot.restart_at = Some(Instant::now() + slot.backoff.next_delay());
                self.set_state(bot, slot, BotState::Backoff);
            }
        }
        drop(inner);
        if let Some(notice) = told {
            warn!(bot = %bot, ?code, "the bot's process ends right after it starts");
            trouble::tell(daemon, &seat, notice);
        }
        courier::requeue_unread(daemon, bot, generation);
        context::process_ended(daemon, &seat);
        crate::background::process_ended(daemon, &seat);
        approvals::expire_for(daemon, &seat);
        routines::process_ended(daemon, &seat);
        // Screens being drawn and access only for this turn are the
        // agent's, which goes on in its main conversation (spec 40.4).
        if main {
            crate::screens::turn_ended(daemon, bot);
            daemon.crew_access.end_turn(bot);
        }
        self.wake();
    }
}

pub(super) struct Launch {
    /// What the agent needs once the process exists.
    pub attach: AttachInput,
    pub token_hash: String,
    pub resumed: bool,
    /// Whether the bot starts with connected tools (spec 25).
    pub connected: bool,
}

/// Command line and environment of spec 7.4, with a fresh bot token.
/// `session` is the conversation to resume; `None` starts a new one.
pub(super) fn launch_spec(
    daemon: &Daemon,
    crew: &Crew,
    bot: &BotRecord,
    claude: Option<&Claude>,
    session: Option<&str>,
) -> io::Result<(SpawnSpec, Launch)> {
    // settings.json and the rules are rewritten on every start.
    let crews = daemon.store().crews(true).map_err(io::Error::other)?;
    let servers = daemon
        .store()
        .bot_mcp_servers(&bot.id)
        .map_err(io::Error::other)?;
    let workspace = workspace::prepare_bot(daemon.workspace_env(), crew, &crews, bot, &servers)?;
    // What the owner wrote for every agent (spec 7.10).
    let owner = daemon
        .store()
        .owner_instructions()
        .map_err(io::Error::other)?;
    workspace::write_owner_rules(&workspace, &owner)?;
    // The names of its keys, for its rules (spec 32.4).
    let keys = crate::service::keys::listed(daemon, &bot.id).map_err(io::Error::other)?;
    crate::agent_keys::write_rules(&workspace, &keys)?;
    // The sites its browser is signed in to (spec 35.3).
    crate::logins::write_rules(daemon, &bot.id, &workspace)?;
    // What only the main assistant may do (spec 49.8).
    crate::service::main_rules::write_rules(daemon, &bot.id, &workspace)?;
    let token = secrets::random_token()?;
    let (session, resumed) = match session {
        Some(session) => (session.to_owned(), true),
        None => (random_uuid(), false),
    };

    let agent = agent::of(bot.agent).ok_or_else(|| {
        io::Error::other(format!("bots on {} cannot start yet", bot.agent.as_str()))
    })?;
    let program = agent.locate(
        &daemon.supervisor.program_setting(bot.agent),
        claude.map(|claude| claude.path.as_path()),
    )?;
    let mcp = workspace.join(".botloft").join("mcp.json");
    let work_folder = daemon.paths.work_folder(crew);
    // An assistant works in its own folder: nothing to add (spec 46.2). A
    // chosen one missing here, as a Mac's after a restore on Windows (14.2),
    // is left out until the owner chooses again.
    let extra_folder =
        (work_folder != workspace && work_folder.is_dir()).then_some(work_folder.as_path());
    // The claude.ai connectors it may use (spec 34.5).
    let connectors = crate::connectors::launch(daemon, &bot.id, &workspace)?;
    // The owner's own Chrome, when they gave it (spec 37.2).
    let chrome = crate::chrome::launch(daemon, &bot.id, &workspace)?;
    // The owner's skills it was given, copied into its folder (spec 38.3).
    crate::skills::launch(daemon, &bot.id, bot.agent, &workspace)?;
    // And the owner's plugins, each loaded from its copy there (spec 41.3).
    let plugins = crate::plugins::launch(daemon, &bot.id, bot.agent, &workspace)?;
    let agent_model = crate::engine_models::launch_model(daemon, bot);
    let effort = crate::engine_models::launch_effort(daemon, bot, agent_model.as_deref());
    let args = agent.args(&LaunchPlan {
        session: &session,
        resumed,
        mcp_config: &mcp,
        work_folder: extra_folder,
        permission_mode: bot.permission_mode,
        model: crate::claude_models::launch_model(bot),
        effort,
        agent_model: agent_model.as_deref(),
        connectors: &connectors.chosen,
        blocked_servers: &connectors.blocked,
        chrome,
        plugin_dirs: &plugins.dirs,
    });

    let mut env = platform::user_environment()?;
    env.retain(|(name, _)| {
        !name
            .to_string_lossy()
            .to_ascii_uppercase()
            .starts_with("BOTLOFT_")
    });
    // The agent's keys, before the Botloft's own variables, whose names a key
    // cannot take (spec 32.3, 32.4).
    for (name, value) in crate::agent_keys::environment(daemon, &bot.id) {
        env.retain(|(have, _)| !have.eq_ignore_ascii_case(&name));
        env.push((name, value));
    }
    for (name, value) in [
        ("BOTLOFT_BOT_ID", OsString::from(bot.id.as_str())),
        ("BOTLOFT_BOT_TOKEN", OsString::from(&token)),
        ("BOTLOFT_PORT", OsString::from(daemon.port.to_string())),
    ] {
        env.push((OsString::from(name), value));
    }
    crate::plugins::on_path(&mut env, &plugins.programs);
    // What the agent sets replaces what the user environment has.
    for (name, value) in agent.extra_env(&workspace) {
        env.retain(|(have, _)| !have.eq_ignore_ascii_case(&name));
        env.push((name, value));
    }
    let mut fenced = workspace::fences(&daemon.paths, crew, &crews);
    fenced.push(daemon.paths.secrets());
    agent.write_launch_files(&LaunchFiles {
        workspace: &workspace,
        work_folder: extra_folder,
        port: daemon.port,
        token: &token,
        fenced: &fenced,
        allowed_commands: &bot.allowed_commands,
    })?;

    // The values of the headers and variables of the bot's connected tools,
    // which its `mcp.json` expands (spec 25.2).
    env.extend(mcp_secrets::environment(&daemon.paths.secrets(), &servers)?);

    // The connected tools in the agent's own configuration, secrets in place.
    let connected = workspace::connected::with_secrets(&servers, &env);
    let spec = SpawnSpec {
        program,
        args,
        cwd: workspace.clone(),
        env,
        place: super::place::of(daemon, crew, bot, agent)?,
    };
    Ok((
        spec,
        Launch {
            attach: AttachInput {
                workspace: workspace.clone(),
                port: daemon.port,
                token: token.clone(),
                resume: resumed.then(|| session.clone()),
                model: agent_model,
                effort: effort.cli_value().map(str::to_owned),
                fenced: fenced.clone(),
                work_folder: extra_folder.map(std::path::Path::to_path_buf),
                permission_mode: bot.permission_mode,
                connected,
                plugins,
                tool_wait: workspace::tool_wait(daemon.settings.approval_wait()),
            },
            token_hash: TokenHash::of(&token).to_hex(),
            resumed,
            connected: !servers.is_empty(),
        },
    ))
}

/// Claude Code says nothing until the first message, so a process that
/// is still alive after a moment counts as ready (spec 7.2).
pub(super) async fn settle(
    daemon: Weak<Daemon>,
    bot: BotId,
    generation: u64,
    after: std::time::Duration,
) {
    tokio::time::sleep(after).await;
    if let Some(daemon) = daemon.upgrade() {
        daemon.supervisor.ready(&bot, generation);
        let conversation = daemon.supervisor.conversation_of(&bot, generation);
        crate::context::woke(&daemon, &Seat::new(bot, conversation));
    }
}

/// Feeds stdout to the chat until the process exits, then reports it.
pub(super) async fn pump(
    daemon: Weak<Daemon>,
    mut reader: StreamReader,
    mut events: mpsc::Receiver<ProcessEvent>,
) {
    // When the live text gathered so far goes out (spec 8.3).
    let mut flush_at: Option<Instant> = None;
    let code = loop {
        let event = tokio::select! {
            event = events.recv() => event,
            () = tokio::time::sleep_until(flush_at.unwrap_or_else(Instant::now)),
                if flush_at.is_some() =>
            {
                flush_at = None;
                if let Some(daemon) = daemon.upgrade() {
                    reader.flush(&daemon);
                }
                continue;
            }
        };
        match event {
            Some(ProcessEvent::Output(data)) => {
                let Some(daemon) = daemon.upgrade() else {
                    return;
                };
                // Anything it prints shows the turn is not stuck (7.9).
                daemon.supervisor.heard(reader.bot(), reader.generation());
                reader.feed(&daemon, &data);
                if !reader.holds_live_text() {
                    flush_at = None;
                } else if flush_at.is_none() {
                    flush_at = Some(Instant::now() + LIVE_TEXT_EVERY);
                }
            }
            Some(ProcessEvent::Exited(code)) => break code,
            None => break None,
        }
    };
    if let Some(daemon) = daemon.upgrade() {
        reader.flush(&daemon);
        daemon
            .supervisor
            .on_exit(&daemon, reader.bot(), reader.generation(), code);
    }
}
