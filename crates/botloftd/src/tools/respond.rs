//! Which tool answers a request of `POST /mcp`: the ones that may wait for
//! the owner (spec 10.1, 10.2, 10.3, 20.12, 21.5, 24.2), and every other.

use std::sync::Arc;

use serde_json::Value;

use super::era::Era;
use super::{
    Failure, answer, arguments, bot_change, browser, browser_args, build, called, calls, catalog,
    chrome, connector, crew_access, decorate, desktop, permission, plan, routine, routine_change,
    skill, suggest, tracker, tracker_catalog,
};
use crate::rpc::jsonrpc::Request;
use crate::seat::Seat;
use crate::state::Daemon;

/// What a bot on a server reads when it calls a tool of the owner's own
/// computer (spec 42.2).
const ON_A_SERVER: &str = "This Botloft runs on a server, with no screen and none of the \
    owner's own apps or Chrome: the desktop_ tools and ask_chrome do not work here. Use your own \
    browser (browser_ tools) or ask the owner.";

pub(super) async fn respond(
    daemon: &Arc<Daemon>,
    bot: &Seat,
    generation: u64,
    era: Era,
    request: &Request,
) -> Result<Value, Failure> {
    let args = arguments(request);
    let result = match called(request) {
        Some(catalog::PERMISSION_PROMPT) => permission(daemon, bot, generation, request).await?,
        Some(catalog::SUGGEST_BOT) => suggest::suggest(daemon, bot, generation, args).await,
        Some(build::BUILD) => build::build(daemon, bot, generation, args).await,
        Some(catalog::SCHEDULE_ROUTINE) => routine::schedule(daemon, bot, generation, args).await,
        Some(tracker_catalog::TRACK) => tracker::track(daemon, bot, generation, args).await,
        Some(routine_change::CHANGE_ROUTINE) => {
            routine_change::change(daemon, bot, generation, args).await
        }
        Some(routine_change::DELETE_ROUTINE) => {
            routine_change::delete(daemon, bot, generation, args).await
        }
        Some(crew_access::ASK_CREW_ACCESS) => crew_access::ask(daemon, bot, generation, args).await,
        Some(connector::ASK_CONNECTOR) => connector::ask(daemon, bot, generation, args).await,
        // A server lists neither (spec 42.2); a call that comes anyway says
        // why it cannot work.
        Some(name)
            if daemon.server
                && (name == chrome::ASK_CHROME || name.starts_with(desktop::PREFIX)) =>
        {
            calls::tool_result(Err(ON_A_SERVER.to_owned()))
        }
        Some(chrome::ASK_CHROME) => chrome::ask(daemon, bot, generation, args).await,
        Some(skill::ASK_SKILL) => skill::ask(daemon, bot, generation, args).await,
        Some(plan::SHOW_PLAN) => plan::show(daemon, bot, generation, args).await,
        Some(bot_change::CHANGE_BOT) => bot_change::change(daemon, bot, generation, args).await,
        Some(name) if name.starts_with(browser_args::PREFIX) => {
            browser::call(daemon, bot, generation, name, args).await
        }
        Some(name) if name.starts_with(desktop::PREFIX) => {
            desktop::call(daemon, bot, generation, name, args).await
        }
        _ => return answer(daemon, bot, era, request),
    };
    Ok(decorate(era, request, result))
}
