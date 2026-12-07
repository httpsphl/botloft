//! News (spec 49.5): `posts.*`, the short items the owner's main assistant
//! leaves for them to read whenever they want. What writes them (the agent's
//! tool, a tracker that changed) is in `post_items`; here are the owner's
//! side and the feed, the routine that writes the agent's news.

use botloft_core::ids::{BotId, PostId, RoutineId};
use botloft_core::protocol::{
    BotIdParams, NewsFeed, POST_PAGE, POST_PAGE_MAX, Post, PostAct, PostsActParams,
    PostsListParams, PostsReadResult, PostsStartFeedParams, RoutineIdParams, RoutinesCreateParams,
    Schedule,
};
use botloft_store::{NewsFeedRecord, Store};
use tracing::warn;

use super::{ApiError, ApiResult, bots, main_assistant, routines};
use crate::state::{Daemon, Event};

pub fn find(store: &Store, id: &PostId) -> ApiResult<Post> {
    store
        .post(id)?
        .ok_or_else(|| ApiError::NotFound(format!("post {id} does not exist")))
}

/// Tells every app how the item is now. It is never a push.
pub(super) fn announce(daemon: &Daemon, post: Post) {
    daemon.emit(Event::PostChanged(post));
}

/// The agent's items not taken off the list, newest first.
pub fn list(daemon: &Daemon, params: PostsListParams) -> ApiResult<Vec<Post>> {
    let store = daemon.store();
    bots::find(&store, &params.bot_id)?;
    let limit = params.limit.unwrap_or(POST_PAGE).clamp(1, POST_PAGE_MAX);
    Ok(store.posts(&params.bot_id, params.before.as_ref(), limit)?)
}

/// What the owner does with an item. Liking one that was taken off the list
/// is a conflict; taking it off again changes nothing.
pub fn act(daemon: &Daemon, params: PostsActParams) -> ApiResult<Post> {
    let now = daemon.clock.now_ms();
    let post = {
        let store = daemon.store();
        let post = find(&store, &params.post_id)?;
        let changed = match params.action {
            PostAct::Dismiss => {
                if post.dismissed_at.is_some() {
                    return Ok(post);
                }
                store.dismiss_post(&params.post_id, now)?
            }
            PostAct::Like | PostAct::Unlike => {
                if post.dismissed_at.is_some() {
                    return Err(ApiError::Conflict(
                        "this item is not on the list any more".to_owned(),
                    ));
                }
                let liked = params.action == PostAct::Like;
                if post.liked == liked {
                    return Ok(post);
                }
                store.set_post_liked(&params.post_id, liked, now)?
            }
        };
        changed
            .ok_or_else(|| ApiError::NotFound(format!("post {} does not exist", params.post_id)))?
    };
    announce(daemon, post.clone());
    Ok(post)
}

/// The owner saw the list: every unread item of the agent is read now.
pub fn read(daemon: &Daemon, params: BotIdParams) -> ApiResult<PostsReadResult> {
    let now = daemon.clock.now_ms();
    let changed = {
        let store = daemon.store();
        bots::find(&store, &params.bot_id)?;
        store.mark_posts_read(&params.bot_id, now)?
    };
    let read = u32::try_from(changed.len()).unwrap_or(u32::MAX);
    for post in changed {
        announce(daemon, post);
    }
    Ok(PostsReadResult { read })
}

/// The routine of the feed while it exists and is not archived.
fn live_feed(store: &Store, bot: &BotId) -> ApiResult<Option<RoutineId>> {
    let Some(feed) = store.news_feed(bot)? else {
        return Ok(None);
    };
    let routine = store.routine(&feed.routine_id)?;
    Ok(routine
        .filter(|routine| routine.archived_at.is_none())
        .map(|_| feed.routine_id))
}

pub fn feed(daemon: &Daemon, params: BotIdParams) -> ApiResult<NewsFeed> {
    let store = daemon.store();
    bots::find(&store, &params.bot_id)?;
    let routine_id = live_feed(&store, &params.bot_id)?;
    Ok(NewsFeed {
        bot_id: params.bot_id,
        routine_id,
    })
}

/// Makes the main assistant's feed: an enabled routine of its own, made as
/// `routines.create` makes one, that writes the owner's news from their
/// request. The owner then edits it as any routine.
pub fn start_feed(daemon: &Daemon, params: PostsStartFeedParams) -> ApiResult<NewsFeed> {
    if !matches!(
        params.schedule,
        Schedule::Weekly { .. } | Schedule::Interval { .. } | Schedule::Cron { .. }
    ) {
        return Err(ApiError::validation(
            "a news feed needs a time of its own: weekly, interval or cron",
        ));
    }
    let bot = params.bot_id.clone();
    {
        let store = daemon.store();
        bots::active(&store, &bot)?;
        if !main_assistant::is_main(&store, &bot)? {
            return Err(ApiError::validation(
                "only the main assistant has a news feed",
            ));
        }
        if live_feed(&store, &bot)?.is_some() {
            return Err(already());
        }
    }
    let routine = routines::create(
        daemon,
        RoutinesCreateParams {
            bot_id: bot.clone(),
            name: params.name,
            prompt: params.prompt,
            schedule: params.schedule,
            timezone: params.timezone,
            overlap: None,
            missed: None,
        },
    )?;
    let kept = (|| -> ApiResult<()> {
        let store = daemon.store();
        // Looked at again with the write: two requests answered at once do
        // not both make a feed.
        if live_feed(&store, &bot)?.is_some() {
            return Err(already());
        }
        store.upsert_news_feed(&NewsFeedRecord {
            bot_id: bot.clone(),
            routine_id: routine.id.clone(),
            created_at: daemon.clock.now_ms(),
        })?;
        Ok(())
    })();
    if let Err(err) = kept {
        // Nothing writes to it: its routine does not stay behind.
        let routine_id = routine.id;
        let _ = routines::archive(daemon, RoutineIdParams { routine_id });
        return Err(err);
    }
    Ok(NewsFeed {
        bot_id: bot,
        routine_id: Some(routine.id),
    })
}

fn already() -> ApiError {
    ApiError::Conflict(
        "this agent already has a news routine (it may be off): turn it on or change it".to_owned(),
    )
}

/// `bot` is no longer the main assistant: its feed stops, and stays off
/// when it comes back (the owner turns it on). Nothing is archived.
pub(crate) fn stop_feed(daemon: &Daemon, bot: &BotId) {
    let store = daemon.store();
    stop_feed_held(daemon, &store, bot);
}

/// The same under the caller's lock on the store: the agent was archived or
/// moved into a crew. Its routine may be archived already; it is switched
/// off all the same, so it is off if the agent comes back.
pub(crate) fn stop_feed_held(daemon: &Daemon, store: &Store, bot: &BotId) {
    let stopped = (|| -> ApiResult<()> {
        let Some(feed) = store.news_feed(bot)? else {
            return Ok(());
        };
        let Some(mut routine) = store.routine(&feed.routine_id)? else {
            return Ok(());
        };
        if !routine.enabled {
            return Ok(());
        }
        routine.enabled = false;
        routine.next_run_at = None;
        routine.updated_at = daemon.clock.now_ms();
        store.update_routine(&routine)?;
        routines::changed(daemon, store, routine);
        Ok(())
    })();
    if let Err(err) = stopped {
        warn!(bot = %bot, "could not switch the news feed off: {err}");
    }
}
