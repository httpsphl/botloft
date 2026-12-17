//! What the phone answers (spec 28.5): a request, a question or a note, and
//! the name chosen in the main assistant's welcome (49.2). Each goes through
//! the same code as the app's answer, with a few more rules.

use std::sync::Arc;

use botloft_core::ids::{ApprovalId, QuestionId};
use botloft_core::protocol::{
    ApprovalStatus, ApprovalsAnswerParams, FromPhone, MeetParams, QuestionIdParams, QuestionStatus,
    QuestionsAnswerParams, ToPhone,
};
use tracing::{debug, warn};

use super::{Mobile, cards, powers};
use crate::approvals;
use crate::service::{questions, welcome};
use crate::state::Daemon;

/// How the phone answered a request: allowed or not, for good, or for
/// the turn only.
struct How {
    allow: bool,
    always: bool,
    once: bool,
}

impl Mobile {
    /// An answer from the phone, at most 30 a minute.
    pub(super) async fn answers_apply(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        message: FromPhone,
    ) {
        if !self.may_answer(daemon, phone) {
            return;
        }
        match message {
            FromPhone::ApprovalAnswer {
                approval_id,
                allow,
                note,
                always,
                once,
            } => {
                let how = How {
                    allow,
                    always,
                    once,
                };
                self.answer_approval(daemon, phone, approval_id, how, note)
                    .await;
            }
            FromPhone::QuestionAnswer {
                question_id,
                answer,
            } => {
                let params = QuestionsAnswerParams {
                    question_id: question_id.clone(),
                    answer,
                    lesson: None,
                };
                let done = blocking(daemon, move |daemon| {
                    questions::answer(daemon, params).is_ok()
                })
                .await;
                if !done {
                    self.say_question_is_closed(daemon, phone, &question_id);
                }
            }
            FromPhone::Meet {
                bot_id,
                name,
                language,
            } => {
                // The welcome closes for every phone and app as the chat moves
                // on; one that lost the race just sees it closed (spec 49.2).
                let params = MeetParams {
                    bot_id,
                    name,
                    language,
                };
                let met =
                    blocking(daemon, move |daemon| welcome::meet(daemon, params).is_ok()).await;
                if !met {
                    debug!("a phone answered a welcome that is closed");
                }
            }
            FromPhone::QuestionDismiss { question_id } => {
                let params = QuestionIdParams {
                    question_id: question_id.clone(),
                };
                let done = blocking(daemon, move |daemon| {
                    questions::dismiss(daemon, params).is_ok()
                })
                .await;
                if !done {
                    self.say_question_is_closed(daemon, phone, &question_id);
                }
            }
            _ => {}
        }
    }

    async fn answer_approval(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        id: ApprovalId,
        How {
            allow,
            always,
            once,
        }: How,
        note: Option<String>,
    ) {
        let Some((item, shown)) = cards::approval_item(daemon, &id) else {
            return;
        };
        if shown.status != ApprovalStatus::Pending {
            self.send_to(
                daemon,
                phone,
                &ToPhone::ApprovalClosed {
                    approval_id: id,
                    status: shown.status,
                },
            );
            return;
        }
        // The phone allows only what it showed whole, and the rest only
        // with its powers (28.5).
        if allow {
            let card = cards::approval_card(daemon, &item, &shown);
            let powers = self.powers_on(daemon, phone);
            if card
                .as_ref()
                .is_none_or(|card| !powers::may_allow(card, powers, always, once))
            {
                warn!("a phone tried to allow a request that is answered at the computer");
                if let Some(card) = card {
                    self.send_to(daemon, phone, &ToPhone::ApprovalOpen { card });
                }
                return;
            }
        }
        let params = ApprovalsAnswerParams {
            approval_id: id.clone(),
            allow,
            note: note.map(|note| note.chars().take(500).collect()),
            input: None,
            always: (allow && always).then_some(true),
            once: (allow && once).then_some(true),
        };
        let done = blocking(daemon, move |daemon| {
            approvals::answer(daemon, params).is_ok()
        })
        .await;
        if !done {
            let status = cards::approval_item(daemon, &id).map(|(_, shown)| shown.status);
            if let Some(status) = status.filter(|status| *status != ApprovalStatus::Pending) {
                self.send_to(
                    daemon,
                    phone,
                    &ToPhone::ApprovalClosed {
                        approval_id: id,
                        status,
                    },
                );
            }
        }
    }

    fn say_question_is_closed(&self, daemon: &Daemon, phone: &str, id: &QuestionId) {
        let status = daemon
            .store()
            .question(id)
            .ok()
            .flatten()
            .map(|record| record.question.status);
        if let Some(status) = status.filter(|status| *status != QuestionStatus::Open) {
            self.send_to(
                daemon,
                phone,
                &ToPhone::QuestionClosed {
                    question_id: id.clone(),
                    status,
                },
            );
        }
    }
}

/// Runs a service call where the store may be waited for.
async fn blocking(
    daemon: &Arc<Daemon>,
    work: impl FnOnce(&Daemon) -> bool + Send + 'static,
) -> bool {
    let daemon = Arc::clone(daemon);
    tokio::task::spawn_blocking(move || work(&daemon))
        .await
        .unwrap_or(false)
}
