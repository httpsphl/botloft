//! What writes the news (spec 49.5): the agent's own items (`post_news`),
//! the ones the daemon writes when a tracker changed, and what the news
//! routine's run is told. Nothing here logs a title or a text.

use botloft_core::ids::{BotId, ChatItemId, PostId, RoutineId};
use botloft_core::protocol::{
    POST_ACTION_LABEL_MAX, POST_ACTION_PROMPT_MAX, POST_ICON_DEFAULT, POST_ICONS, POST_TEXT_MAX,
    POST_TITLE_MAX, POSTS_PER_DAY, Post, PostAction, PostSource, Tracker, TrackerKind,
};
use botloft_store::Store;
use tracing::warn;

use super::posts::announce;
use super::{ApiError, ApiResult, bots, cards};
use crate::state::Daemon;

const DAY_MS: i64 = 24 * 60 * 60 * 1000;
/// How many liked titles the news run is told of.
const LIKED_SHOWN: u32 = 5;

/// What the agent leaves with `post_news`, as it sent it.
#[derive(Debug, Clone)]
pub(crate) struct NewPost {
    pub title: String,
    pub text: String,
    pub icon: Option<String>,
    pub action: Option<PostAction>,
    pub document: Option<ChatItemId>,
}

fn text(field: &str, input: &str, max: usize, one_line: bool) -> ApiResult<String> {
    let input = input.trim();
    if input.is_empty() {
        return Err(ApiError::validation(format!("{field} must not be empty")));
    }
    if one_line && input.contains(['\n', '\r']) {
        return Err(ApiError::validation(format!(
            "{field} must be a single line"
        )));
    }
    if input.chars().count() > max {
        return Err(ApiError::validation(format!(
            "{field} must be at most {max} characters"
        )));
    }
    Ok(input.to_owned())
}

fn post(bot: &BotId, now: i64) -> Post {
    Post {
        id: PostId::generate(),
        bot_id: bot.clone(),
        title: String::new(),
        text: String::new(),
        icon: POST_ICON_DEFAULT.to_owned(),
        action: None,
        card_id: None,
        tracker_id: None,
        source: PostSource::Agent,
        liked: false,
        read_at: None,
        dismissed_at: None,
        created_at: now,
        updated_at: now,
    }
}

/// Leaves an item of the agent's, as long as it did not leave
/// `POSTS_PER_DAY` in the last 24 hours (the ones from trackers do not
/// count). Returns the item and how many it may still leave today.
pub(crate) fn leave(daemon: &Daemon, bot: &BotId, new: NewPost) -> ApiResult<(Post, u32)> {
    let mut item = post(bot, daemon.clock.now_ms());
    item.title = text("title", &new.title, POST_TITLE_MAX, true)?;
    item.text = text("text", &new.text, POST_TEXT_MAX, false)?;
    if let Some(icon) = &new.icon {
        let icon = icon.trim();
        if !POST_ICONS.contains(&icon) {
            return Err(ApiError::validation(format!(
                "icon must be one of: {}",
                POST_ICONS.join(", ")
            )));
        }
        item.icon = icon.to_owned();
    }
    if let Some(action) = &new.action {
        item.action = Some(PostAction {
            label: text("action label", &action.label, POST_ACTION_LABEL_MAX, true)?,
            prompt: text(
                "action prompt",
                &action.prompt,
                POST_ACTION_PROMPT_MAX,
                false,
            )?,
        });
    }
    item.card_id = new.document;
    let left = {
        let store = daemon.store();
        bots::active(&store, bot)?;
        if let Some(card) = &item.card_id {
            cards::check_document(&store, card, bot)?;
        }
        // Counted with the write: two calls at once do not pass the limit.
        let used = store.agent_posts_since(bot, item.created_at - DAY_MS)?;
        if used >= POSTS_PER_DAY {
            return Err(ApiError::Conflict(format!(
                "you already left {POSTS_PER_DAY} items in the last 24 hours: keep the rest \
                 for the chat, or for tomorrow"
            )));
        }
        store.insert_post(&item)?;
        POSTS_PER_DAY - used - 1
    };
    announce(daemon, item.clone());
    Ok((item, left))
}

/// A tracker's status moved without asking for attention: its agent gets
/// an item with the new status and the note, no model call. While the
/// last item of that tracker is unread it is rewritten, so a tracker that
/// changes often leaves one item. A failure is logged, never raised.
pub(crate) fn from_tracker(daemon: &Daemon, tracker: &Tracker, note: Option<&str>) {
    if let Err(err) = write_for_tracker(daemon, tracker, note) {
        warn!(tracker = %tracker.id, "could not leave a news item for a tracker: {err}");
    }
}

fn clipped(input: &str, max: usize) -> String {
    input.chars().take(max).collect()
}

fn write_for_tracker(daemon: &Daemon, tracker: &Tracker, note: Option<&str>) -> ApiResult<()> {
    let now = daemon.clock.now_ms();
    let title = clipped(&one_line(&tracker.title), POST_TITLE_MAX);
    let mut body = tracker.status.clone();
    if let Some(note) = note {
        body = format!("{body}\n\n{note}");
    }
    let body = clipped(&body, POST_TEXT_MAX);
    let post = {
        let store = daemon.store();
        let last = store.latest_post_of_tracker(&tracker.id)?;
        match last.filter(|last| last.read_at.is_none()) {
            Some(last) => store.rewrite_post(&last.id, &title, &body, now)?,
            None => {
                let mut item = post(&tracker.bot_id, now);
                item.title = title;
                item.text = body;
                item.source = PostSource::Tracker;
                item.tracker_id = Some(tracker.id.clone());
                item.icon = tracker_icon(tracker.kind).to_owned();
                store.insert_post(&item)?;
                Some(item)
            }
        }
    };
    if let Some(post) = post {
        announce(daemon, post);
    }
    Ok(())
}

fn tracker_icon(kind: TrackerKind) -> &'static str {
    match kind {
        TrackerKind::Watch => "eye",
        TrackerKind::Goal => "target",
    }
}

fn one_line(input: &str) -> String {
    input.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// What a run of the agent's news routine is told: what it is for, and
/// what the owner liked lately. `None` for any other routine, and for an
/// agent that is not the main assistant.
pub(crate) fn news_line(store: &Store, bot: &BotId, routine: &RoutineId) -> Option<String> {
    store
        .news_feed_of_routine(routine)
        .ok()
        .flatten()
        .filter(|feed| &feed.bot_id == bot)?;
    // post_news refuses anyone else: a feed switched back on for an agent
    // that is the main one no more runs as an ordinary routine.
    if !super::main_assistant::is_main(store, bot).unwrap_or(false) {
        return None;
    }
    let mut line = "This run writes the owner's news, from their request below. Leave 1 to 5 \
        items with post_news, each worth their time on its own; if nothing is, call \
        nothing_new and leave none."
        .to_owned();
    let liked = store
        .liked_post_titles(bot, LIKED_SHOWN)
        .unwrap_or_default();
    if !liked.is_empty() {
        let titles: Vec<String> = liked
            .iter()
            .map(|title| format!("\"{}\"", one_line(title)))
            .collect();
        line.push_str(&format!(" Lately they liked: {}.", titles.join("; ")));
    }
    Some(line)
}
