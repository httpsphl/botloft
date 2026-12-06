//! News (spec 49.5): short items the owner's main assistant leaves for them
//! to read whenever they want, outside the chat. Some the agent writes with
//! `post_news`; others the daemon writes when a tracker changes (49.4). A
//! routine of the agent, its news feed, writes them on a schedule.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, ChatItemId, PostId, RoutineId, TrackerId};

use super::Schedule;

/// Longest title, in characters: one line.
pub const POST_TITLE_MAX: usize = 80;
/// Longest text, in characters (markdown).
pub const POST_TEXT_MAX: usize = 2_000;
/// Longest label of an item's button, in characters.
pub const POST_ACTION_LABEL_MAX: usize = 30;
/// Longest prompt an item's button sends to the chat, in characters.
pub const POST_ACTION_PROMPT_MAX: usize = 1_000;
/// Most items an agent writes itself in any rolling 24 hours; the ones the
/// daemon writes from trackers do not count.
pub const POSTS_PER_DAY: u32 = 10;
/// Most items kept per agent: a new one drops the oldest past this.
pub const POSTS_KEPT: u32 = 200;
/// Items in a page of `posts.list` when it does not say.
pub const POST_PAGE: u32 = 30;
/// Most items in a page of `posts.list`.
pub const POST_PAGE_MAX: u32 = 100;

/// The icons an item may have, by name; the app maps each to its own.
pub const POST_ICONS: &[&str] = &[
    "spark", "bell", "calendar", "chart", "mail", "money", "package", "travel", "health", "book",
    "check", "alert", "star", "home", "globe", "file", "eye", "target",
];
/// The icon of an item that names none.
pub const POST_ICON_DEFAULT: &str = "spark";

text_enum!(
    PostSource, "post source" {
        /// The agent wrote it with `post_news`.
        Agent => "agent",
        /// The daemon wrote it when a tracker changed.
        Tracker => "tracker",
    }
);

text_enum!(
    PostAct, "post action" {
        Like => "like",
        Unlike => "unlike",
        /// Takes it off the list; it also counts as read.
        Dismiss => "dismiss",
    }
);

/// A button on an item: pressing it sends `prompt` to the agent's chat as
/// the owner's message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PostAction {
    pub label: String,
    pub prompt: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Post {
    pub id: PostId,
    pub bot_id: BotId,
    pub title: String,
    /// Markdown.
    pub text: String,
    /// One of [`POST_ICONS`].
    pub icon: String,
    pub action: Option<PostAction>,
    /// The document card it links, shown by the same agent.
    pub card_id: Option<ChatItemId>,
    /// The tracker that wrote it, for `source: tracker`.
    pub tracker_id: Option<TrackerId>,
    pub source: PostSource,
    pub liked: bool,
    pub read_at: Option<i64>,
    /// Set once the owner took it off the list; the app drops it then.
    pub dismissed_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
}

/// An agent's news feed: the routine that writes its news.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct NewsFeed {
    pub bot_id: BotId,
    /// `null` with no feed, or when its routine was archived.
    pub routine_id: Option<RoutineId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PostsListParams {
    pub bot_id: BotId,
    /// Only items older than this one: the last of the page before.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub before: Option<PostId>,
    /// At most this many, newest first; [`POST_PAGE`] when absent, at most
    /// [`POST_PAGE_MAX`].
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub limit: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PostsActParams {
    pub post_id: PostId,
    pub action: PostAct,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PostsReadResult {
    /// How many items were unread and now are read.
    pub read: u32,
}

/// Starts the main assistant's news feed: a routine of it, made the way
/// `routines.create` makes one, that needs a time of its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PostsStartFeedParams {
    pub bot_id: BotId,
    pub name: String,
    /// The owner's news request, in their language.
    pub prompt: String,
    pub schedule: Schedule,
    pub timezone: String,
}
