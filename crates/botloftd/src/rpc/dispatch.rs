//! Routes an authenticated request to its service operation.

use botloft_core::protocol::{error_code, method};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;

use super::jsonrpc::{RpcError, empty_params};
use crate::service::{
    self, ApiError, ApiResult, agents, archive, attachments, autobackup, backup, bots, catalog,
    chat, cloud, cloud_key, cloud_profile, cloud_support, conversations, crew_access, crew_logo,
    crew_order, crews, delete, deliveries, desktop, drive, engines, files, home, keys, lead, links,
    main_assistant, mascot, mcp, mcp_claude, messages, mobile, models, modes, moves, permissions,
    posts, questions, reactions, routine_runs, routines, rules, screens, settings, storage, tasks,
    trackers, usage, versions,
};
use crate::state::Daemon;
use crate::{approvals, cloud_tasks};

pub fn dispatch(daemon: &Daemon, name: &str, params: Option<Value>) -> Result<Value, RpcError> {
    match name {
        method::SYSTEM_STATUS => reply(service::status(daemon)),
        method::SYSTEM_LIMITS => reply(service::limits::get(daemon)),
        method::SESSION_SET_LOCALE => {
            let params: botloft_core::protocol::LocaleParams = parse(params)?;
            daemon.desktop.set_locale(&params.locale);
            crate::service::maker::localize(daemon, &params.locale);
            crate::service::first_assistant::localize(daemon, &params.locale);
            Ok(Value::Null)
        }
        // Asks for a new check and answers at once; the app polls the result.
        method::SYSTEM_REFRESH => {
            daemon.supervisor.refresh_claude();
            daemon.engine_checks.forget();
            reply(service::status(daemon))
        }
        // The connection closes once the daemon stops; the app connects
        // again when the service has started it (spec 42.7).
        method::SYSTEM_RESTART => {
            tracing::info!("restarting, as an app asked");
            daemon.request_restart();
            Ok(Value::Null)
        }
        method::CREWS_LIST => reply(crews::list(daemon)),
        method::CREWS_CREATE => reply(crews::create(daemon, parse(params)?)),
        method::CREWS_RENAME => reply(crews::rename(daemon, parse(params)?)),
        method::CREWS_SET_COLOR => reply(crews::set_color(daemon, parse(params)?)),
        method::CREWS_SET_WEAR => reply(mascot::set_crew(daemon, parse(params)?)),
        method::CREWS_PAINT_AGENTS => reply(mascot::paint_agents(daemon, parse(params)?)),
        method::CREWS_ORDER => reply(crew_order::order(daemon)),
        method::CREWS_SET_ORDER => reply(crew_order::set_order(daemon, parse(params)?)),
        method::CREWS_FOLDS => reply(crew_order::folds(daemon)),
        method::CREWS_SET_FOLDS => reply(crew_order::set_folds(daemon, parse(params)?)),
        method::CREWS_SET_LOGO => reply(crew_logo::set_logo(daemon, parse(params)?)),
        method::CREWS_SET_ICON => reply(crew_logo::set_icon(daemon, parse(params)?)),
        method::CREWS_LOGO => reply(crew_logo::logo(daemon, parse(params)?)),
        method::CREWS_FIND_LOGO => reply(crew_logo::find_logo(parse(params)?)),
        method::CREWS_SET_LOGO_BACKGROUND => {
            reply(crew_logo::set_logo_background(daemon, parse(params)?))
        }
        method::CREWS_SET_PAUSED => reply(crews::set_paused(daemon, parse(params)?)),
        method::CREWS_SET_AUTO_MODE => reply(crews::set_auto_mode(daemon, parse(params)?)),
        method::CREWS_SET_WORK_FOLDER => reply(crews::set_work_folder(daemon, parse(params)?)),
        method::CREWS_SET_LEAD => reply(lead::set_lead(daemon, parse(params)?)),
        method::CREWS_ARCHIVE => reply(crews::archive(daemon, parse(params)?)),
        method::CREWS_DELETE => reply(delete::crew(daemon, parse(params)?)),
        method::ARCHIVE_LIST => reply(archive::list(daemon)),
        method::CREWS_UNARCHIVE => reply(archive::unarchive_crew(daemon, parse(params)?)),
        method::BOTS_UNARCHIVE => reply(archive::unarchive_bot(daemon, parse(params)?)),
        method::BOTS_LIST => reply(bots::list(daemon, parse(params)?)),
        method::BOTS_CREATE => reply(bots::create(daemon, parse(params)?)),
        method::CATALOG_LIST => reply(catalog::list(parse(params)?)),
        method::CATALOG_GET => reply(catalog::get(parse(params)?)),
        method::CATALOG_ADD => reply(catalog::add(daemon, parse(params)?)),
        method::BUILDS_LIST => reply(crate::service::builds::list(daemon)),
        method::BUILDS_UNDO => reply(crate::service::builds::undo(daemon, parse(params)?)),
        method::IMPORTS_SCAN => reply(crate::service::imports::scan(daemon, parse(params)?)),
        method::IMPORTS_CREATE => reply(crate::service::imports::create(daemon, parse(params)?)),
        method::IMPORTS_SEND => reply(crate::service::imports::send(daemon, parse(params)?)),
        method::IMPORTS_FORGET => reply(crate::service::imports::forget(daemon, parse(params)?)),
        method::IMPORTS_LIST => reply(crate::service::imports::list(daemon)),
        method::BOTS_UPDATE => reply(bots::update(daemon, parse(params)?)),
        method::BOTS_SET_MASCOT => reply(mascot::set_bot(daemon, parse(params)?)),
        method::BOTS_SET_PAUSED => reply(bots::set_paused(daemon, parse(params)?)),
        method::BOTS_SET_PERMISSION_MODE => {
            reply(modes::set_permission_mode(daemon, parse(params)?))
        }
        method::BOTS_SET_MODEL => reply(models::set_model(daemon, parse(params)?)),
        method::BOTS_SET_AGENT_MODEL => reply(models::set_agent_model(daemon, parse(params)?)),
        method::MODELS_LIST => reply(crate::claude_models::list(daemon)),
        method::MODELS_ANSWER => reply(crate::claude_models::answer(daemon, parse(params)?)),
        method::AGENTS_MODELS => reply(crate::engine_models::list(daemon, parse(params)?)),
        method::BOTS_SET_EFFORT => reply(models::set_effort(daemon, parse(params)?)),
        method::BOTS_COMPACT => reply(crate::context::compact(daemon, parse(params)?)),
        method::BOTS_INTERRUPT => reply(service::interrupt::interrupt(daemon, parse(params)?)),
        method::BOTS_STOP_TASK => reply(crate::background::stop(daemon, parse(params)?)),
        method::OVERVIEW_CHANGES => reply(crate::changes::changes(daemon, parse(params)?)),
        method::OVERVIEW_ACTIONS => reply(crate::actions::actions(daemon, parse(params)?)),
        method::CONNECTORS_LIST => reply(crate::connectors::list(daemon, parse(params)?)),
        method::BOTS_SET_CONNECTORS => reply(crate::connectors::set_bot(daemon, parse(params)?)),
        method::CHROME_SET => reply(crate::chrome::set(daemon, parse(params)?)),
        method::CHROME_STATUS => reply(Ok(crate::chrome::status(daemon))),
        method::CHROME_STOP => reply(Ok(crate::chrome::stop(daemon))),
        method::SKILLS_LIST => reply(crate::skills::list(daemon)),
        method::SKILLS_SHARE => reply(crate::skills::share(daemon, parse(params)?)),
        method::SKILLS_EVERYONE => reply(crate::skills::everyone(daemon, parse(params)?)),
        method::BOTS_COMMANDS => reply(crate::skills::commands(daemon, parse(params)?)),
        method::PLUGINS_LIST => reply(crate::plugins::list(daemon)),
        method::PLUGINS_SHARE => reply(crate::plugins::share(daemon, parse(params)?)),
        method::PLUGINS_EVERYONE => reply(crate::plugins::everyone(daemon, parse(params)?)),
        method::LOGINS_LIST => reply(crate::logins::list(daemon)),
        method::LOGINS_SHARE => reply(crate::logins::share(daemon, parse(params)?)),
        method::LOGINS_REMOVE => reply(crate::logins::remove(daemon, parse(params)?)),
        method::BOTS_ARCHIVE => reply(bots::archive(daemon, parse(params)?)),
        method::BOTS_DELETE => reply(delete::bot(daemon, parse(params)?)),
        method::BOTS_RESTART => reply(bots::restart(daemon, parse(params)?)),
        method::BOTS_MOVE => reply(moves::move_bot(daemon, parse(params)?)),
        method::BOTS_SET_AGENT => reply(engines::set_agent(daemon, parse(params)?)),
        method::ASSISTANTS_MAIN => reply(main_assistant::main(daemon)),
        method::ASSISTANTS_SET_MAIN => reply(main_assistant::set_main(daemon, parse(params)?)),
        method::ASSISTANTS_MEET => reply(service::welcome::meet(daemon, parse(params)?)),
        method::CHAT_HISTORY => reply(chat::history(daemon, parse(params)?)),
        method::CONVERSATIONS_LIST => reply(conversations::list(daemon, parse(params)?)),
        method::CONVERSATIONS_CREATE => reply(conversations::create(daemon, parse(params)?)),
        method::CONVERSATIONS_RENAME => reply(conversations::rename(daemon, parse(params)?)),
        method::CONVERSATIONS_ARCHIVE => reply(conversations::archive(daemon, parse(params)?)),
        method::CONVERSATIONS_UNARCHIVE => reply(conversations::unarchive(daemon, parse(params)?)),
        method::CONVERSATIONS_ARCHIVED => reply(conversations::archived(daemon, parse(params)?)),
        method::CONVERSATIONS_DELETE => reply(conversations::delete(daemon, parse(params)?)),
        method::CHAT_READ => {
            reply(conversations::read(daemon, parse(params)?).map(|()| Value::Null))
        }
        method::CHAT_SEARCH => reply(chat::search(daemon, parse(params)?)),
        method::CHAT_ACT => reply(crate::service::cards::act(daemon, parse(params)?)),
        method::DOCUMENTS_PDF => reply(service::documents::pdf(daemon, parse(params)?)),
        method::DOCUMENTS_LIST => reply(service::documents::list(daemon, parse(params)?)),
        method::APPROVALS_ANSWER => reply(approvals::answer(daemon, parse(params)?)),
        method::RULES_LIST => reply(rules::list(daemon, parse(params)?)),
        method::RULES_DELETE => reply(rules::delete(daemon, parse(params)?)),
        method::BACKUP_EXPORT => reply(backup::export(daemon, parse(params)?)),
        method::BACKUP_STAGE => reply(backup::stage(daemon, parse(params)?)),
        method::BACKUP_CONFIRM => reply(backup::confirm(daemon).map(|()| Value::Null)),
        method::BACKUP_CANCEL => reply(backup::cancel(daemon).map(|()| Value::Null)),
        method::CLOUD_STATUS => reply(cloud::status(daemon)),
        method::CLOUD_STATUS_QUICK => reply(Ok::<_, ApiError>(cloud::status_quick(daemon))),
        method::CLOUD_SIGNIN => reply(cloud::signin(daemon, parse(params)?)),
        method::CLOUD_SIGNIN_GOOGLE => reply(cloud::signin_google(daemon, parse(params)?)),
        method::CLOUD_SIGNIN_CANCEL => {
            cloud::signin_cancel(daemon);
            Ok(Value::Null)
        }
        method::CLOUD_SIGNOUT => {
            cloud::signout(daemon);
            Ok(Value::Null)
        }
        method::CLOUD_UPLOAD => reply(cloud::upload(daemon)),
        method::CLOUD_RECOVERY_CREATE => reply(cloud_key::recovery_create(daemon)),
        method::CLOUD_RECOVERY_USE => reply(cloud_key::recovery_use(daemon, parse(params)?)),
        method::CLOUD_KEY_RESET => reply(cloud_key::key_reset(daemon)),
        method::CLOUD_KEY_ASK => reply(cloud_key::key_ask(daemon)),
        method::CLOUD_KEY_ASK_CHECK => reply(cloud_key::key_ask_check(daemon)),
        method::CLOUD_KEY_ASK_CANCEL => reply(cloud_key::key_ask_cancel(daemon)),
        method::CLOUD_KEY_REQUESTS => reply(cloud_key::key_requests(daemon)),
        method::CLOUD_KEY_APPROVE => reply(cloud_key::key_approve(daemon, parse(params)?)),
        method::CLOUD_KEY_REFUSE => reply(cloud_key::key_refuse(daemon, parse(params)?)),
        method::CLOUD_PROFILE_SET => reply(cloud_profile::set_name(daemon, parse(params)?)),
        method::CLOUD_PHOTO_SET => reply(cloud_profile::set_photo(daemon, parse(params)?)),
        method::CLOUD_PHOTO_CLEAR => reply(cloud_profile::clear_photo(daemon)),
        method::CLOUD_PHOTO => reply(cloud_profile::photo(daemon)),
        method::CLOUD_SUPPORT => {
            reply(cloud_support::send(daemon, parse(params)?).map(|()| Value::Null))
        }
        method::CLOUD_COPIES => reply(cloud::copies(daemon)),
        method::CLOUD_DOWNLOAD => reply(cloud::download(daemon, parse(params)?)),
        method::CLOUD_DELETE => reply(cloud::delete(daemon, parse(params)?).map(|()| Value::Null)),
        method::CLOUD_DELETE_ACCOUNT => reply(cloud::delete_account(daemon).map(|()| Value::Null)),
        method::DRIVE_CONNECT => reply(drive::connect(daemon, parse(params)?)),
        method::DRIVE_BACKUPS => reply(drive::backups(daemon)),
        method::DRIVE_BACKUP => reply(drive::backup(daemon)),
        method::DRIVE_DOWNLOAD => reply(drive::download(daemon, parse(params)?)),
        method::DRIVE_DELETE => reply(drive::delete(daemon, parse(params)?).map(|()| Value::Null)),
        method::AUTOBACKUP_STATUS => reply(Ok::<_, ApiError>(autobackup::status(daemon))),
        method::MOBILE_STATUS => reply(Ok::<_, ApiError>(mobile::status(daemon))),
        method::MOBILE_PAIR_START => reply(mobile::pair_start(daemon)),
        method::MOBILE_PAIR_CANCEL => {
            reply(mobile::pair_cancel(daemon, parse(params)?).map(|()| Value::Null))
        }
        method::MOBILE_PAIR_CONFIRM => {
            reply(mobile::pair_confirm(daemon, parse(params)?).map(|()| Value::Null))
        }
        method::MOBILE_REVOKE => reply(mobile::revoke(daemon, parse(params)?)),
        method::MOBILE_SET_POWERS => reply(mobile::set_powers(daemon, parse(params)?)),
        method::DEVICES_LIST => reply(service::devices::list(daemon)),
        method::DEVICES_PAIR => reply(service::devices::pair(daemon, parse(params)?)),
        method::DEVICES_REVOKE => reply(service::devices::revoke(daemon, parse(params)?)),
        method::CREW_ACCESS_LIST => reply(crew_access::list(daemon, parse(params)?)),
        method::PERMISSIONS_LIST => reply(permissions::list(daemon)),
        method::SITES_REVOKE => reply(permissions::revoke_site(daemon, parse(params)?)),
        method::CREW_ACCESS_REVOKE => reply(crew_access::revoke(daemon, parse(params)?)),
        method::LINKS_LIST => reply(links::list(daemon)),
        method::LINKS_SET => reply(links::set(daemon, parse(params)?)),
        method::MCP_SERVERS => reply(mcp::overview(daemon)),
        method::MCP_SAVE => reply(mcp::save(daemon, parse(params)?)),
        method::MCP_DELETE => reply(mcp::delete(daemon, parse(params)?)),
        method::MCP_FROM_CLAUDE => reply(mcp_claude::servers(daemon)),
        method::MCP_IMPORT_CLAUDE => reply(mcp_claude::import(daemon, parse(params)?)),
        method::BOT_MCP_SET => reply(mcp::set_bot(daemon, parse(params)?)),
        method::DESKTOP_GRANTS => reply(desktop::grants(daemon, parse(params)?)),
        method::DESKTOP_REVOKE => reply(desktop::revoke(daemon, parse(params)?)),
        method::DESKTOP_STOP => reply(desktop::stop(daemon, parse(params)?)),
        method::DESKTOP_SET_OPTIONS => reply(desktop::set_options(daemon, parse(params)?)),
        method::DESKTOP_GRANT_WHOLE => reply(desktop::grant_whole(daemon, parse(params)?)),
        method::DESKTOP_AWAY_USES => reply(desktop::away_uses(daemon)),
        method::DESKTOP_DISMISS_AWAY => reply(desktop::dismiss_away(daemon)),
        method::DESKTOP_RESUME => reply(desktop::resume(daemon, parse(params)?)),
        method::DESKTOP_APPS => reply(desktop::apps()),
        method::DESKTOP_GRANT_APP => reply(desktop::grant_app(daemon, parse(params)?)),
        method::DESKTOP_STOP_ALL => {
            desktop::stop_all(daemon);
            reply(Ok(()))
        }
        method::MESSAGES_SEND => reply(messages::send(daemon, parse(params)?)),
        method::MESSAGES_LIST => reply(messages::list(daemon, parse(params)?)),
        method::ATTACHMENTS_READ => reply(attachments::read(daemon, parse(params)?)),
        method::FILES_LIST => reply(files::list(daemon, parse(params)?)),
        method::FILES_READ => reply(files::read(daemon, parse(params)?)),
        method::FILES_MEDIA => reply(files::media(daemon, parse(params)?)),
        method::FILES_CHUNK => reply(files::chunk(daemon, parse(params)?)),
        method::LIBRARY_LIST => reply(files::library(daemon)),
        method::BACKUP_CHUNK => reply(backup::chunk(daemon, parse(params)?)),
        method::UPLOADS_START => reply(service::uploads::start(daemon, parse(params)?)),
        method::UPLOADS_CHUNK => reply(service::uploads::chunk(daemon, parse(params)?)),
        method::UPLOADS_FINISH => reply(service::uploads::finish(daemon, parse(params)?)),
        method::UPLOADS_CANCEL => reply(service::uploads::cancel(daemon, parse(params)?)),
        method::DELIVERIES_LIST => reply(deliveries::list(daemon, parse(params)?)),
        method::DELIVERIES_RETRY => reply(deliveries::retry(daemon, parse(params)?)),
        method::ROUTINES_LIST => reply(routines::list(daemon, parse(params)?)),
        method::ROUTINES_CREATE => reply(routines::create(daemon, parse(params)?)),
        method::ROUTINES_UPDATE => reply(cloud_tasks::place::update(daemon, parse(params)?)),
        method::ROUTINES_SET_ENABLED => {
            reply(cloud_tasks::place::set_enabled(daemon, parse(params)?))
        }
        method::ROUTINES_RUN_NOW => reply(routines::run_now(daemon, parse(params)?)),
        method::ROUTINES_ARCHIVE => reply(cloud_tasks::place::archive(daemon, parse(params)?)),
        method::ROUTINES_RUNS => reply(routines::runs(daemon, parse(params)?)),
        method::ROUTINES_RUN_AGAIN => reply(routine_runs::run_again(daemon, parse(params)?)),
        method::ROUTINES_FIND_RUN => reply(routine_runs::find(daemon, parse(params)?)),
        method::TRACKERS_LIST => reply(trackers::list(daemon, parse(params)?)),
        method::TRACKERS_SET_STATE => reply(trackers::set_state(daemon, parse(params)?)),
        method::TRACKERS_SEEN => reply(trackers::seen(daemon, parse(params)?)),
        method::TRACKERS_ARCHIVE => reply(trackers::archive(daemon, parse(params)?)),
        method::TRACKERS_UPDATES => reply(trackers::updates(daemon, parse(params)?)),
        method::POSTS_LIST => reply(posts::list(daemon, parse(params)?)),
        method::POSTS_ACT => reply(posts::act(daemon, parse(params)?)),
        method::POSTS_READ => reply(posts::read(daemon, parse(params)?)),
        method::POSTS_FEED => reply(posts::feed(daemon, parse(params)?)),
        method::POSTS_START_FEED => reply(posts::start_feed(daemon, parse(params)?)),
        method::TASKS_LIST => reply(tasks::list(daemon, parse(params)?)),
        method::BROWSER_LIST => reply(Ok(daemon.browsers.list())),
        method::CARDS_LIST => reply(Ok::<_, ApiError>(home::cards(daemon))),
        method::ACTIVITY_TODAY => reply(home::today(daemon, parse(params)?)),
        method::KEYS_LIST => reply(keys::list(daemon, parse(params)?)),
        method::KEYS_SET => reply(keys::set(daemon, parse(params)?)),
        method::KEYS_DELETE => reply(keys::delete(daemon, parse(params)?)),
        method::KEYS_DISMISS => {
            reply(service::key_requests::dismiss(daemon, parse(params)?).map(|()| Value::Null))
        }
        method::KEYS_SCAN => reply(service::key_scan::scan(daemon)),
        method::KEYS_SCRUB => reply(service::key_scan::scrub(daemon, parse(params)?)),
        method::QUESTIONS_LIST => reply(questions::list(daemon, parse(params)?)),
        method::QUESTIONS_ANSWER => reply(questions::answer(daemon, parse(params)?)),
        method::QUESTIONS_DISMISS => reply(questions::dismiss(daemon, parse(params)?)),
        method::REACTIONS_LIST => reply(reactions::list(daemon, parse(params)?)),
        method::REACTIONS_SET => reply(reactions::set(daemon, parse(params)?)),
        method::VERSIONS_LIST => reply(versions::list(daemon, parse(params)?)),
        method::VERSIONS_RESTORE => reply(versions::restore(daemon, parse(params)?)),
        method::MEMORY_NOTES => reply(crate::memory_notes::notes(daemon, parse(params)?)),
        method::MEMORY_FORGET => reply(crate::memory_notes::forget(daemon, parse(params)?)),
        method::ROUTINES_CLOUD_CHECK => reply(cloud_tasks::check(daemon, parse(params)?)),
        method::ROUTINES_SET_PLACE => reply(cloud_tasks::place::set_place(daemon, parse(params)?)),
        method::CLOUD_TASKS_FOLDER => reply(cloud_tasks::folder(daemon, parse(params)?)),
        method::CLOUD_TASKS_SET_FOLDER => reply(cloud_tasks::set_folder(daemon, parse(params)?)),
        method::CLOUD_TASKS_PREVIEW => reply(cloud_tasks::preview(daemon, parse(params)?)),
        method::CLOUD_TASKS_SEND => reply(cloud_tasks::send(daemon, parse(params)?)),
        method::SCREENS_LIST => reply(screens::list(daemon, parse(params)?)),
        method::SETTINGS_GET => reply(settings::get(daemon)),
        method::SETTINGS_UPDATE => reply(settings::update(daemon, parse(params)?)),
        method::INSTRUCTIONS_GET => reply(service::instructions::get(daemon)),
        method::INSTRUCTIONS_SET => reply(service::instructions::set(daemon, parse(params)?)),
        method::AGENTS_SET_PATH => reply(agents::set_path(daemon, parse(params)?)),
        method::USAGE_TOKENS => reply(usage::tokens(daemon, parse(params)?)),
        method::USAGE_COSTS => reply(usage::costs(daemon, parse(params)?)),
        method::USAGE_PLANS => reply(crate::plan_usage::plans::read(daemon)),
        method::STORAGE_USAGE => reply(storage::usage(daemon, parse(params)?)),
        method::STORAGE_CLEAN => reply(storage::clean(daemon, parse(params)?)),
        method::SESSION_HELLO => Err(RpcError::new(
            error_code::CONFLICT,
            "this connection is already authenticated",
        )),
        other => Err(RpcError::new(
            error_code::METHOD_NOT_FOUND,
            format!("unknown method {other}"),
        )),
    }
}

pub(super) fn parse<T: DeserializeOwned>(params: Option<Value>) -> Result<T, RpcError> {
    serde_json::from_value(params.unwrap_or_else(empty_params))
        .map_err(|err| RpcError::new(error_code::INVALID_PARAMS, format!("invalid params: {err}")))
}

fn reply<T: Serialize>(result: ApiResult<T>) -> Result<Value, RpcError> {
    let value = result.map_err(RpcError::from)?;
    serde_json::to_value(value)
        .map_err(|err| RpcError::new(error_code::INTERNAL_ERROR, err.to_string()))
}
