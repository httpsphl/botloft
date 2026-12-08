//! A card an agent showed, answered from the phone (spec 8.11, 28.12): the
//! reply carries the card's buttons and form, and `card.act` presses one or
//! sends it, the same as the app's `chat.act`.

use std::sync::Arc;

use botloft_core::protocol::{
    CARD_ACT_MAX, CardBlock, CardButton, CardItem, ChatActParams, FromPhone, PhoneCardAct,
    PhoneCardAnswered, PhoneCardForm, ToPhone,
};

use super::Mobile;
use super::bridge::blocking_result;
use super::talk::reason;
use crate::service::{ApiError, cards};
use crate::state::Daemon;

/// What the owner can answer on `card` from the phone; `None` for a card
/// with nothing to press, or with too much to fit beside its text.
pub(super) fn act_of(card: &CardItem) -> Option<PhoneCardAct> {
    let mut buttons = Vec::new();
    let mut form = None;
    for block in &card.blocks {
        match block {
            CardBlock::Buttons { buttons: some } => buttons.extend(some.iter().cloned()),
            // An option to choose is a button with its title (spec 48.3).
            CardBlock::Options { items } => {
                buttons.extend(items.iter().filter_map(|one| {
                    one.id.as_ref().map(|id| CardButton {
                        id: id.clone(),
                        label: one.title.clone(),
                    })
                }));
            }
            CardBlock::Form { fields, submit } if form.is_none() => {
                form = Some(PhoneCardForm {
                    fields: fields.clone(),
                    submit: submit.clone(),
                });
            }
            _ => {}
        }
    }
    if buttons.is_empty() && form.is_none() {
        return None;
    }
    let answered = card
        .answer
        .as_ref()
        .filter(|answer| answer.version == card.version)
        .map(|answer| PhoneCardAnswered {
            // A button's answer is its label.
            button: answer.button.as_ref().map(|_| answer.text.clone()),
            at: answer.at,
        });
    let act = PhoneCardAct {
        version: card.version,
        buttons,
        form,
        answered,
    };
    let size = serde_json::to_vec(&act).map_or(usize::MAX, |json| json.len());
    (size <= CARD_ACT_MAX).then_some(act)
}

impl Mobile {
    /// `card.act`: the app's own answer, at most 30 a minute, counted apart.
    pub(super) async fn card_act(&self, daemon: &Arc<Daemon>, phone: &str, message: FromPhone) {
        let FromPhone::CardAct {
            client_id,
            bot_id,
            item_id,
            version,
            button,
            form,
        } = message
        else {
            return;
        };
        let result = if self.within_limit(daemon, format!("card:{phone}")) {
            blocking_result(daemon, move |daemon| {
                let of_bot = daemon
                    .store()
                    .chat_item(&item_id)
                    .ok()
                    .flatten()
                    .is_some_and(|item| item.bot_id == bot_id);
                if !of_bot {
                    return Err("not_found");
                }
                let params = ChatActParams {
                    item_id,
                    version,
                    button,
                    form,
                };
                cards::act(daemon, params)
                    .map(|_| ())
                    .map_err(|error| match error {
                        // Shown again since, or answered already.
                        ApiError::Conflict(_) => "changed",
                        other => reason(&other),
                    })
            })
            .await
            .unwrap_or(Err("failed"))
        } else {
            Err("rate_limited")
        };
        self.send_to(
            daemon,
            phone,
            &ToPhone::ChatActed {
                client_id,
                ok: result.is_ok(),
                reason: result.err().map(str::to_owned),
                conversation_id: None,
                bot_id: None,
            },
        );
    }
}
