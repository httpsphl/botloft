//! Reactions on the phone (spec 28.12, 8.9): the owner's emoji on a reply
//! of the bot, put here or at the computer. Only the bot's main
//! conversation reaches the phone (40.7).

use std::collections::HashMap;
use std::sync::Arc;

use botloft_core::ids::{BotId, ChatItemId};
use botloft_core::protocol::{PhoneItem, ReactionChanged, ReactionsSetParams, ToPhone};

use super::bridge::blocking_result;
use super::{Mobile, hello};
use crate::service::{ApiError, reactions};
use crate::state::Daemon;

/// Puts the owner's reactions on the bot's replies among `items`.
pub(super) fn with_reactions(daemon: &Daemon, bot: &BotId, items: &mut [PhoneItem]) {
    if !items
        .iter()
        .any(|item| matches!(item, PhoneItem::Reply { .. }))
    {
        return;
    }
    let Ok(all) = daemon.store().reactions(bot) else {
        return;
    };
    if all.is_empty() {
        return;
    }
    let by_item: HashMap<ChatItemId, String> = all
        .into_iter()
        .map(|reaction| (reaction.item_id, reaction.emoji))
        .collect();
    for item in items {
        if let PhoneItem::Reply { id, reaction, .. } = item {
            *reaction = by_item.get(id).cloned();
        }
    }
}

/// Whether `item` is in `bot`'s main conversation.
fn in_main(daemon: &Daemon, bot: &BotId, item: &ChatItemId) -> bool {
    daemon
        .store()
        .chat_item(item)
        .ok()
        .flatten()
        .is_some_and(|item| item.bot_id == *bot && item.conversation_id.is_main_of(bot))
}

/// Why a reaction did not go, in the words the phone knows.
fn reason(error: &ApiError) -> &'static str {
    match error {
        ApiError::Validation(_) => "invalid",
        ApiError::NotFound(_) | ApiError::Conflict(_) => "not_found",
        _ => "failed",
    }
}

impl Mobile {
    /// `react`: the same as the app's, at most 30 a minute, counted apart.
    pub(super) async fn react(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        client_id: String,
        params: ReactionsSetParams,
    ) {
        let result = if self.within_limit(daemon, format!("react:{phone}")) {
            blocking_result(daemon, move |daemon| {
                if !in_main(daemon, &params.bot_id, &params.item_id) {
                    return Err("not_found");
                }
                reactions::set(daemon, params)
                    .map(|_| ())
                    .map_err(|error| reason(&error))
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
            },
        );
    }

    /// A reaction changed: the phones that have the bot's conversation
    /// open, and can show it, hear of it.
    pub(crate) fn reaction_changed(&self, daemon: &Daemon, change: &ReactionChanged) {
        let phones: Vec<String> = self
            .watchers(daemon, &change.bot_id)
            .into_iter()
            .filter(|phone| self.can(phone, hello::REACTIONS))
            .collect();
        if phones.is_empty() || !in_main(daemon, &change.bot_id, &change.item_id) {
            return;
        }
        let message = ToPhone::Reaction {
            bot_id: change.bot_id.clone(),
            item_id: change.item_id.clone(),
            emoji: change.reaction.as_ref().map(|one| one.emoji.clone()),
        };
        for phone in phones {
            self.send_to(daemon, &phone, &message);
        }
    }
}
