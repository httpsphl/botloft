//! Between the phone and the owner's own flows (spec 28.5): what happens in
//! the chat and the question box reaches the phone as a card, and what the
//! phone answers goes through the same code as the app's answer, with a few
//! more rules.

use std::sync::Arc;

use botloft_core::protocol::{
    ApprovalStatus, BotConversationParams, ChatBody, FromPhone, QuestionStatus, ReactionsSetParams,
    RunStatus, SEALED_MAX, ToPhone,
};
use serde_json::json;
use tracing::{debug, warn};

use super::cards;
use super::seal::{self, Dir};
use super::{Mobile, identity};
use crate::state::{Daemon, Event};

/// How much of a snapshot's cards go in one message: the rest follow as
/// cards of their own.
const SNAPSHOT_ROOM: usize = SEALED_MAX - 1024;

impl Mobile {
    /// Something happened in the owner's chat or question box: the phones
    /// that are on hear of it. Phones that are not ask when they open.
    pub(crate) fn on_event(&self, daemon: &Daemon, event: &Event) {
        let message = match event {
            Event::ChatItem(change) => {
                self.chat_item_changed(daemon, &change.item);
                match &change.item.body {
                    ChatBody::Approval(shown) if shown.status == ApprovalStatus::Pending => {
                        cards::approval_card(daemon, &change.item, shown)
                            .map(|card| ToPhone::ApprovalOpen { card })
                    }
                    ChatBody::Approval(shown) => Some(ToPhone::ApprovalClosed {
                        approval_id: shown.approval_id.clone(),
                        status: shown.status,
                    }),
                    _ => None,
                }
            }
            Event::QuestionChanged(question) if question.status == QuestionStatus::Open => {
                cards::question_card(daemon, question).map(|card| ToPhone::QuestionOpen { card })
            }
            Event::QuestionChanged(question) => Some(ToPhone::QuestionClosed {
                question_id: question.id.clone(),
                status: question.status,
            }),
            Event::ChatDelta(delta) => {
                self.chat_delta(daemon, delta);
                None
            }
            Event::SeatState(changed) => {
                self.seat_state(daemon, changed);
                None
            }
            Event::BotTodos(change) => {
                self.todos_changed(daemon, change);
                None
            }
            Event::ReactionChanged(change) => {
                self.reaction_changed(daemon, change);
                None
            }
            Event::ConversationChanged(conversation) => {
                self.conversation_changed(daemon, conversation);
                None
            }
            // Phones never list archived conversations: they only forget
            // what they knew of it.
            Event::ConversationDeleted(gone) => {
                self.conversation_gone(&gone.conversation_id);
                None
            }
            // A new name, color or logo (spec 43.6).
            Event::CrewChanged(crew) => Some(super::chats::mark(daemon, crew)),
            Event::CrewOrder(order) => Some(ToPhone::CrewOrder {
                crew_ids: order.crew_ids.clone(),
            }),
            Event::MainAssistant(main) => Some(ToPhone::MainAssistant {
                bot_id: main.bot_id.clone(),
            }),
            Event::RoutineRun(run) => {
                if run.status == RunStatus::Failed {
                    self.routine_failed(daemon, run);
                }
                // Its last run and next time changed (spec 28.17).
                self.routine_changed(daemon, &run.routine_id);
                None
            }
            Event::RoutineChanged(routine) => {
                self.routine_changed(daemon, &routine.id);
                None
            }
            // The main assistant's screen (spec 49.6): what it follows and
            // its news. Neither wakes a phone that is not on.
            Event::TrackerChanged(tracker) => Some(ToPhone::Tracker {
                tracker: tracker.clone(),
            }),
            Event::PostChanged(post) => Some(ToPhone::Post {
                post: super::main::for_phone(post.clone()),
            }),
            _ => None,
        };
        let Some(message) = message else {
            return;
        };
        for phone in self.online_phones(daemon) {
            self.send_to(daemon, &phone.id, &message);
        }
        // The server may wake phones that are not on (spec 28.8).
        if matches!(
            message,
            ToPhone::ApprovalOpen { .. } | ToPhone::QuestionOpen { .. }
        ) {
            self.send_frame(&json!({ "t": "wake" }));
        }
    }

    /// Sends `phone` what is waiting right now.
    fn snapshot(&self, daemon: &Daemon, phone: &str) {
        let (approvals, questions) = cards::waiting(daemon);
        let mut room = SNAPSHOT_ROOM;
        let mut fits = |size: usize| {
            if size <= room {
                room -= size;
                true
            } else {
                false
            }
        };
        let (mut first_approvals, mut later_approvals) = (Vec::new(), Vec::new());
        for card in approvals {
            let size = serde_json::to_vec(&card).map_or(usize::MAX, |bytes| bytes.len());
            if later_approvals.is_empty() && fits(size) {
                first_approvals.push(card);
            } else {
                later_approvals.push(card);
            }
        }
        let (mut first_questions, mut later_questions) = (Vec::new(), Vec::new());
        for card in questions {
            let size = serde_json::to_vec(&card).map_or(usize::MAX, |bytes| bytes.len());
            if later_questions.is_empty() && fits(size) {
                first_questions.push(card);
            } else {
                later_questions.push(card);
            }
        }
        self.send_to(
            daemon,
            phone,
            &ToPhone::Snapshot {
                approvals: first_approvals,
                questions: first_questions,
            },
        );
        for card in later_approvals {
            self.send_to(daemon, phone, &ToPhone::ApprovalOpen { card });
        }
        for card in later_questions {
            self.send_to(daemon, phone, &ToPhone::QuestionOpen { card });
        }
    }

    /// A message from a phone came through the relay: opens it, and acts on
    /// it if it is new. The relay is told it was taken either way, so what
    /// does not open is not sent again.
    pub(crate) async fn receive(
        &self,
        daemon: &Arc<Daemon>,
        from: &str,
        frame_seq: u64,
        body: &str,
    ) {
        let ack = || self.send_frame(&json!({ "t": "ack", "from": from, "upto": frame_seq }));
        let Ok((_, credentials)) = identity(daemon) else {
            return;
        };
        let known = self.phones.get(&credentials.url, &credentials.device, from);
        let Some((phone, keys)) = known.and_then(|phone| phone.keys().map(|keys| (phone, keys)))
        else {
            ack();
            return;
        };
        let Ok((seq, plain)) = seal::open(&keys.p2c, Dir::PhoneToComputer, from, body) else {
            warn!("a message from a phone did not open and was dropped");
            ack();
            return;
        };
        // The same message again (the relay repeats what it was not told
        // about), or an old one sent back.
        if seq != frame_seq || seq <= phone.received {
            ack();
            return;
        }
        let now = daemon.clock.now_ms();
        let saved = self
            .phones
            .update(&credentials.url, &credentials.device, from, |phone| {
                phone.received = seq;
                phone.last_seen_at = Some(now);
            });
        if !matches!(saved, Ok(true)) {
            return;
        }
        ack();
        let Ok(message) = serde_json::from_slice::<FromPhone>(&plain) else {
            debug!("a phone sent something this version does not know");
            return;
        };
        self.apply(daemon, from, message).await;
    }

    async fn apply(&self, daemon: &Arc<Daemon>, phone: &str, message: FromPhone) {
        match message {
            FromPhone::Hello { caps, pin } => self.hello(daemon, phone, &caps, pin),
            FromPhone::Sync => self.snapshot(daemon, phone),
            message @ (FromPhone::ApprovalAnswer { .. }
            | FromPhone::QuestionAnswer { .. }
            | FromPhone::QuestionDismiss { .. }
            | FromPhone::Meet { .. }) => self.answers_apply(daemon, phone, message).await,
            message @ (FromPhone::Chats
            | FromPhone::History { .. }
            | FromPhone::Send { .. }
            | FromPhone::Watch { .. }) => self.talk_apply(daemon, phone, message).await,
            message @ FromPhone::Search { .. } => self.search_apply(daemon, phone, message).await,
            message @ (FromPhone::Home { .. } | FromPhone::RoutineRun { .. }) => {
                self.home_apply(daemon, phone, message).await;
            }
            message @ (FromPhone::Trackers { .. }
            | FromPhone::TrackerUpdates { .. }
            | FromPhone::TrackerAct { .. }
            | FromPhone::Posts { .. }
            | FromPhone::PostAct { .. }
            | FromPhone::PostsRead { .. }) => self.main_apply(daemon, phone, message).await,
            FromPhone::ToolDetail { req, item_id } => {
                self.tool_detail(daemon, phone, req, item_id).await;
            }
            FromPhone::Stop {
                client_id,
                bot_id,
                conversation_id,
            } => {
                let params = BotConversationParams {
                    bot_id,
                    conversation_id,
                };
                self.stop(daemon, phone, client_id, params).await;
            }
            message @ (FromPhone::Conversations { .. }
            | FromPhone::ConversationNew { .. }
            | FromPhone::ConversationRename { .. }
            | FromPhone::ConversationArchive { .. }) => {
                self.conversations_apply(daemon, phone, message).await;
            }
            FromPhone::React {
                client_id,
                bot_id,
                item_id,
                emoji,
            } => {
                let params = ReactionsSetParams {
                    bot_id,
                    item_id,
                    emoji,
                };
                self.react(daemon, phone, client_id, params).await;
            }
            message @ FromPhone::CardAct { .. } => self.card_act(daemon, phone, message).await,
            message @ (FromPhone::AgentCreate(_) | FromPhone::RoutineCreate(_)) => {
                self.create_apply(daemon, phone, message).await;
            }
            FromPhone::FileGet { req, file, thumb } => {
                self.file_get(daemon, phone, req, file, thumb == Some(true));
            }
            message @ (FromPhone::Agent { .. } | FromPhone::AgentSet { .. }) => {
                self.control_apply(daemon, phone, message).await;
            }
            message @ (FromPhone::Routines
            | FromPhone::RoutineDetail { .. }
            | FromPhone::RoutineSet { .. }) => {
                self.routines_apply(daemon, phone, message).await;
            }
        }
    }
}

/// Runs `work` where the store may be waited for, and gives its result;
/// `None` if it did not finish.
pub(super) async fn blocking_result<T: Send + 'static>(
    daemon: &Arc<Daemon>,
    work: impl FnOnce(&Daemon) -> T + Send + 'static,
) -> Option<T> {
    let daemon = Arc::clone(daemon);
    tokio::task::spawn_blocking(move || work(&daemon))
        .await
        .ok()
}
