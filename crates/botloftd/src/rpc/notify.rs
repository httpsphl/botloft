//! What changed, as the notification the apps get (spec 11).

use botloft_core::protocol::notification;

use super::jsonrpc;
use crate::state::Event;

/// `None` for what only the daemon hears.
pub(super) fn to_notification(event: &Event) -> Option<String> {
    use jsonrpc::notification as note;
    Some(match event {
        Event::CrewChanged(crew) => note(notification::CREW_CHANGED, crew),
        Event::CrewDeleted(crew) => note(notification::CREW_DELETED, crew),
        Event::CrewOrder(order) => note(notification::CREWS_ORDERED, order),
        Event::CrewFolds(folds) => note(notification::CREWS_FOLDED, folds),
        Event::MainAssistant(main) => note(notification::ASSISTANTS_MAIN_CHANGED, main),
        Event::BotChanged(bot) => note(notification::BOT_CHANGED, bot),
        Event::BotDeleted(bot) => note(notification::BOT_DELETED, bot),
        Event::FolderRecycled(folder) => note(notification::FOLDER_RECYCLED, folder),
        Event::BotState(state) => note(notification::BOT_STATE, state),
        Event::BotContext(context) => note(notification::BOT_CONTEXT, context),
        Event::BotBackground(tasks) => note(notification::BOT_BACKGROUND, tasks),
        Event::BotTodos(todos) => note(notification::BOT_TODOS, todos),
        Event::BotRules(rules) => note(notification::BOT_RULES, rules),
        Event::BotDesktop(desktop) => note(notification::BOT_DESKTOP, desktop),
        Event::BotSites(sites) => note(notification::BOT_SITES, sites),
        Event::LinksChanged(links) => note(notification::LINKS_CHANGED, links),
        Event::BotChrome(chrome) => note(notification::BOT_CHROME, chrome),
        Event::ChromeTurn(turn) => note(notification::CHROME_TURN, turn),
        Event::McpServers(overview) => note(notification::MCP_SERVERS, overview),
        Event::BotMcp(bot) => note(notification::BOT_MCP, bot),
        Event::LoginsChanged(changed) => note(notification::LOGINS_CHANGED, changed),
        Event::ModelsChanged(models) => note(notification::MODELS_CHANGED, models),
        Event::DesktopChanged(state) => note(notification::DESKTOP_CHANGED, state),
        Event::DesktopAway(uses) => note(notification::DESKTOP_AWAY, uses),
        Event::ChatItem(item) => note(notification::CHAT_ITEM, item),
        Event::ChatDelta(delta) => note(notification::CHAT_DELTA, delta),
        Event::MessageCreated(message) => note(notification::MESSAGE_CREATED, message),
        Event::DeliveryChanged(delivery) => note(notification::DELIVERY_CHANGED, delivery),
        Event::TaskChanged(task) => note(notification::TASK_CHANGED, task),
        Event::RoutineChanged(routine) => note(notification::ROUTINE_CHANGED, routine),
        Event::RoutineRun(run) => note(notification::ROUTINE_RUN, run),
        Event::TrackerChanged(tracker) => note(notification::TRACKER_CHANGED, tracker),
        Event::PostChanged(post) => note(notification::POST_CHANGED, post),
        Event::VersionCreated(version) => note(notification::VERSION_CREATED, version),
        Event::BrowserChanged(state) => note(notification::BROWSER_CHANGED, state),
        Event::BrowserAction(action) => note(notification::BROWSER_ACTION, action),
        Event::ScreenDraft(draft) => note(notification::SCREEN_DRAFT, draft),
        Event::QuestionChanged(question) => note(notification::QUESTION_CHANGED, question),
        Event::ReactionChanged(change) => note(notification::REACTION_CHANGED, change),
        Event::CloudSignedIn(signed) => note(notification::CLOUD_SIGNED_IN, signed),
        Event::CloudProgress(progress) => note(notification::CLOUD_PROGRESS, progress),
        Event::CloudSigninExpired => note(notification::CLOUD_SIGNIN_EXPIRED, &()),
        Event::CloudSigninFailed(failed) => note(notification::CLOUD_SIGNIN_FAILED, failed),
        Event::DriveConnected(connected) => note(notification::DRIVE_CONNECTED, connected),
        Event::CloudKeyRequests(requests) => note(notification::CLOUD_KEY_REQUESTS, requests),
        Event::CloudProfile(profile) => note(notification::CLOUD_PROFILE, profile),
        Event::CloudSignedOut => note(notification::CLOUD_SIGNED_OUT, &()),
        Event::AutoBackupChanged(status) => note(notification::AUTOBACKUP_CHANGED, status),
        Event::MobileChanged(status) => note(notification::MOBILE_CHANGED, status),
        Event::MobilePairRequest(request) => note(notification::MOBILE_PAIR_REQUEST, request),
        Event::DevicesChanged(list) => note(notification::DEVICES_CHANGED, list),
        Event::ConversationChanged(conversation) => {
            note(notification::CONVERSATION_CHANGED, conversation)
        }
        Event::ConversationDeleted(gone) => note(notification::CONVERSATION_DELETED, gone),
        Event::SeatState(_) | Event::ConversationTouched(_) | Event::DeviceRevoked(_) => {
            return None;
        }
    })
}
