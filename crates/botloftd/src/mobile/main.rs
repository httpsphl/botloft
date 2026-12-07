//! The main assistant's own screen on the phone (spec 49.6): what it
//! follows (49.4) and the news it leaves (49.5), asked for and acted on
//! through the same code as the app's, and what changes reaching the phones
//! that are on. Nothing of it goes in the log.

use std::sync::Arc;

use botloft_core::protocol::BotIdParams;
use botloft_core::protocol::{
    FromPhone, PHONE_POSTS_PAGE, PHONE_UPDATES_MAX, PhoneTrackerAct, Post, PostsActParams,
    PostsListParams, RoutineIdParams, RunStatus, SEALED_MAX, SkipReason, ToPhone, Tracker,
    TrackerIdParams, TrackerState, TrackersListParams, TrackersSetStateParams,
    TrackersUpdatesParams,
};

use super::Mobile;
use super::bridge::blocking_result;
use crate::service::{ApiError, posts, routines, trackers};
use crate::state::Daemon;

/// What one answer's list may hold, leaving room for the frame around it.
const LIST_ROOM: usize = SEALED_MAX - 2048;
/// The most of a news item's text the phone gets, in bytes, so one item
/// always fits.
const POST_TEXT_MAX: usize = 4 * 1024;

/// The first of `items` while their JSON fits in `LIST_ROOM`, and whether
/// some were left out.
fn fitting<T: serde::Serialize>(items: Vec<T>) -> (Vec<T>, bool) {
    let mut room = LIST_ROOM;
    let total = items.len();
    let mut kept = Vec::new();
    for item in items {
        let size = serde_json::to_vec(&item).map_or(usize::MAX, |json| json.len() + 1);
        if size > room {
            break;
        }
        room -= size;
        kept.push(item);
    }
    let left_out = kept.len() < total;
    (kept, left_out)
}

/// `post` with its text cut on a character boundary to what the phone gets.
pub(crate) fn for_phone(mut post: Post) -> Post {
    if post.text.len() > POST_TEXT_MAX {
        let mut end = POST_TEXT_MAX;
        while !post.text.is_char_boundary(end) {
            end -= 1;
        }
        post.text.truncate(end);
        post.text.push('…');
    }
    post
}

/// Those needing the owner first, then active, paused and ended; in each,
/// the latest change first (spec 49.4), so what fits is what matters.
fn in_order(mut list: Vec<Tracker>) -> Vec<Tracker> {
    let rank = |tracker: &Tracker| match (tracker.attention, tracker.state) {
        (true, _) => 0,
        (false, TrackerState::Active) => 1,
        (false, TrackerState::Paused) => 2,
        (false, TrackerState::Done) => 3,
    };
    list.sort_by_key(|tracker| {
        (
            rank(tracker),
            std::cmp::Reverse(tracker.changed_at.unwrap_or(tracker.created_at)),
        )
    });
    list
}

/// Does what the phone asked to a followed thing; the reason a check did
/// not start, or why it failed.
fn act_on_tracker(
    daemon: &Daemon,
    tracker_id: botloft_core::ids::TrackerId,
    action: PhoneTrackerAct,
) -> Result<(), &'static str> {
    let failed = |error: ApiError| match error {
        ApiError::NotFound(_) => "not_found",
        ApiError::Conflict(_) => "conflict",
        _ => "failed",
    };
    match action {
        PhoneTrackerAct::Check => {
            let tracker = trackers::list(daemon, TrackersListParams { bot_id: None })
                .map_err(failed)?
                .into_iter()
                .find(|one| one.id == tracker_id)
                .ok_or("not_found")?;
            let run = routines::run_now(
                daemon,
                RoutineIdParams {
                    routine_id: tracker.routine_id,
                },
            )
            .map_err(failed)?;
            match (run.status, run.reason) {
                (RunStatus::Skipped, Some(SkipReason::Overlap)) => Err("checking"),
                (RunStatus::Skipped, _) => Err("not_started"),
                _ => Ok(()),
            }
        }
        PhoneTrackerAct::Pause | PhoneTrackerAct::Resume => {
            let state = if action == PhoneTrackerAct::Pause {
                TrackerState::Paused
            } else {
                TrackerState::Active
            };
            trackers::set_state(daemon, TrackersSetStateParams { tracker_id, state })
                .map(|_| ())
                .map_err(failed)
        }
        PhoneTrackerAct::Seen => trackers::seen(daemon, TrackerIdParams { tracker_id })
            .map(|_| ())
            .map_err(failed),
    }
}

/// A page of news: up to `PHONE_POSTS_PAGE` that fit, and whether older
/// ones are left.
fn posts_page(
    daemon: &Daemon,
    bot_id: botloft_core::ids::BotId,
    before: Option<botloft_core::ids::PostId>,
) -> Option<(Vec<Post>, bool)> {
    let list = posts::list(
        daemon,
        PostsListParams {
            bot_id,
            before,
            limit: Some(PHONE_POSTS_PAGE + 1),
        },
    )
    .ok()?;
    let more = list.len() > PHONE_POSTS_PAGE as usize;
    let page: Vec<Post> = list
        .into_iter()
        .take(PHONE_POSTS_PAGE as usize)
        .map(for_phone)
        .collect();
    let (page, left_out) = fitting(page);
    Some((page, more || left_out))
}

impl Mobile {
    pub(crate) async fn main_apply(&self, daemon: &Arc<Daemon>, phone: &str, message: FromPhone) {
        let answer = match message {
            FromPhone::Trackers { bot_id } => blocking_result(daemon, move |daemon| {
                let list = trackers::list(
                    daemon,
                    TrackersListParams {
                        bot_id: Some(bot_id.clone()),
                    },
                )
                .ok()?;
                let (trackers, _) = fitting(in_order(list));
                Some(ToPhone::Trackers { bot_id, trackers })
            })
            .await
            .flatten(),
            FromPhone::TrackerUpdates { tracker_id } => blocking_result(daemon, move |daemon| {
                let params = TrackersUpdatesParams {
                    tracker_id: tracker_id.clone(),
                    before: None,
                    limit: Some(PHONE_UPDATES_MAX),
                };
                let (updates, _) = fitting(trackers::updates(daemon, params).ok()?);
                Some(ToPhone::TrackerUpdates {
                    tracker_id,
                    updates,
                })
            })
            .await
            .flatten(),
            FromPhone::Posts { bot_id, before } => blocking_result(daemon, move |daemon| {
                let (posts, more) = posts_page(daemon, bot_id.clone(), before.clone())?;
                Some(ToPhone::Posts {
                    bot_id,
                    before,
                    posts,
                    more,
                })
            })
            .await
            .flatten(),
            FromPhone::PostsRead { bot_id } => {
                // Each item read is told to every phone as it changes.
                blocking_result(daemon, move |daemon| {
                    posts::read(daemon, BotIdParams { bot_id }).ok()
                })
                .await;
                None
            }
            FromPhone::TrackerAct {
                client_id,
                tracker_id,
                action,
            } => {
                let result = if self.may_send(daemon, phone) {
                    blocking_result(daemon, move |daemon| {
                        act_on_tracker(daemon, tracker_id, action)
                    })
                    .await
                    .unwrap_or(Err("failed"))
                } else {
                    Err("rate_limited")
                };
                Some(acted(client_id, result))
            }
            FromPhone::PostAct {
                client_id,
                post_id,
                action,
            } => {
                let result = if self.may_send(daemon, phone) {
                    blocking_result(daemon, move |daemon| {
                        posts::act(daemon, PostsActParams { post_id, action })
                            .map(|_| ())
                            .map_err(|error| match error {
                                ApiError::NotFound(_) => "not_found",
                                ApiError::Conflict(_) => "conflict",
                                _ => "failed",
                            })
                    })
                    .await
                    .unwrap_or(Err("failed"))
                } else {
                    Err("rate_limited")
                };
                Some(acted(client_id, result))
            }
            _ => None,
        };
        if let Some(answer) = answer {
            self.send_to(daemon, phone, &answer);
        }
    }
}

fn acted(client_id: String, result: Result<(), &'static str>) -> ToPhone {
    ToPhone::Acted {
        client_id,
        ok: result.is_ok(),
        reason: result.err().map(str::to_owned),
    }
}

#[cfg(test)]
mod tests {
    use super::{LIST_ROOM, fitting};

    #[test]
    fn what_does_not_fit_is_left_out() {
        let big = "x".repeat(LIST_ROOM / 3);
        let (kept, left_out) = fitting(vec![big.clone(), big.clone(), big.clone(), big]);
        assert_eq!(kept.len(), 2);
        assert!(left_out);
        let (kept, left_out) = fitting(vec!["a", "b"]);
        assert_eq!(kept, ["a", "b"]);
        assert!(!left_out);
    }
}
