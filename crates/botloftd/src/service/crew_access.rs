//! A bot reaching another crew (spec 10.4). Crews never see each other,
//! except where the owner allowed it: for good, in the `crew_access`
//! table, or for the bot's current turn only, kept here in memory until
//! the turn ends.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{Crew, CrewAccess, CrewAccessIdParams, CrewAccessListParams};
use botloft_store::{AccessKinds, BotRecord, Store};

use super::{ApiError, ApiResult};
use crate::state::Daemon;

/// What a bot needs to do in another crew.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Need {
    Talk,
    Read,
    Edit,
}

impl Need {
    /// Whether `kinds` allows it. Editing files includes reading them.
    fn met_by(self, kinds: AccessKinds) -> bool {
        match self {
            Self::Talk => kinds.talk,
            Self::Read => kinds.read || kinds.edit,
            Self::Edit => kinds.edit,
        }
    }
}

/// What a bot may reach in another crew: the whole crew, or one bot of it,
/// and what it may do there.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reach {
    pub crew: CrewId,
    pub target: Option<BotId>,
    pub kinds: AccessKinds,
}

impl Reach {
    fn covers(&self, crew: &CrewId, bot: Option<&BotId>, need: Need) -> bool {
        self.crew == *crew
            && need.met_by(self.kinds)
            && match (&self.target, bot) {
                (None, _) => true,
                (Some(target), Some(bot)) => target == bot,
                (Some(_), None) => false,
            }
    }
}

/// Access the owner gave "only now": it lasts until the bot's turn ends.
#[derive(Default)]
pub struct TurnAccess {
    turns: Mutex<HashMap<BotId, Vec<Reach>>>,
}

impl TurnAccess {
    pub fn allow(&self, bot: &BotId, reach: Reach) {
        let mut turns = self.turns.lock().unwrap_or_else(PoisonError::into_inner);
        let list = turns.entry(bot.clone()).or_default();
        match list
            .iter_mut()
            .find(|had| had.crew == reach.crew && had.target == reach.target)
        {
            Some(had) => had.kinds = had.kinds.with(reach.kinds),
            None => list.push(reach),
        }
    }

    /// The bot's turn ended, or its process did: what it had for the turn
    /// goes.
    pub fn end_turn(&self, bot: &BotId) {
        self.turns
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(bot);
    }

    fn covers(&self, bot: &BotId, crew: &CrewId, target: Option<&BotId>, need: Need) -> bool {
        self.turns
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(bot)
            .is_some_and(|list| list.iter().any(|reach| reach.covers(crew, target, need)))
    }
}

/// `crewAccess.list`: what the bot may reach in other crews for good.
pub fn list(daemon: &Daemon, params: CrewAccessListParams) -> ApiResult<Vec<CrewAccess>> {
    let store = daemon.store();
    if store.bot(&params.bot_id)?.is_none() {
        return Err(ApiError::NotFound(format!("bot {}", params.bot_id)));
    }
    described(&store, &params.bot_id)
}

/// `crewAccess.revoke`: takes one back. The bot's list after it.
pub fn revoke(daemon: &Daemon, params: CrewAccessIdParams) -> ApiResult<Vec<CrewAccess>> {
    let store = daemon.store();
    let bot = store
        .revoke_crew_access(&params.access_id)?
        .ok_or_else(|| ApiError::NotFound(format!("access {}", params.access_id)))?;
    described(&store, &bot)
}

pub(super) fn described(store: &Store, bot: &BotId) -> ApiResult<Vec<CrewAccess>> {
    store
        .crew_access(bot)?
        .into_iter()
        .map(|access| {
            let crew_name = store.crew(&access.crew_id)?.map(|crew| crew.name);
            let target_name = match &access.target_bot_id {
                Some(target) => store.bot(target)?.map(|bot| bot.name),
                None => None,
            };
            Ok(CrewAccess {
                id: access.id,
                bot_id: access.bot_id,
                crew_id: access.crew_id,
                crew_name: crew_name.unwrap_or_default(),
                target_bot_id: access.target_bot_id,
                target_name,
                talk: access.kinds.talk,
                read: access.kinds.read || access.kinds.edit,
                edit: access.kinds.edit,
                created_at: access.created_at,
            })
        })
        .collect()
}

/// Whether `bot` may do `need` with `target` of `crew` (with `None`, with
/// the whole crew), for good or for this turn.
pub(crate) fn reaches(
    daemon: &Daemon,
    store: &Store,
    bot: &BotId,
    crew: &CrewId,
    target: Option<&BotId>,
    need: Need,
) -> ApiResult<bool> {
    if daemon.crew_access.covers(bot, crew, target, need) {
        return Ok(true);
    }
    Ok(store.crew_access(bot)?.iter().any(|access| {
        Reach {
            crew: access.crew_id.clone(),
            target: access.target_bot_id.clone(),
            kinds: access.kinds,
        }
        .covers(crew, target, need)
    }))
}

/// How long a bot may answer a bot of another crew that wrote to it.
pub(crate) const ANSWER_WINDOW_MS: i64 = 24 * 60 * 60 * 1000;

/// Whether `from` may send to `to`, a bot of another crew: `from` was let
/// in, `to` was let in to `from`, or `to` wrote to `from` in the last day
/// and this is the answer. Bots talk in turns, so the answer usually comes
/// after the turn that was let in has ended.
pub(crate) fn may_talk(
    daemon: &Daemon,
    store: &Store,
    from: &BotRecord,
    to: &BotRecord,
) -> ApiResult<bool> {
    let since = daemon.clock.now_ms() - ANSWER_WINDOW_MS;
    Ok(reaches(
        daemon,
        store,
        &from.id,
        &to.crew_id,
        Some(&to.id),
        Need::Talk,
    )? || reaches(
        daemon,
        store,
        &to.id,
        &from.crew_id,
        Some(&from.id),
        Need::Talk,
    )? || store.wrote_to_since(&to.id, &from.id, since)?)
}

/// Another active crew, by its name or folder name, case aside: an
/// assistant's is found by the assistant's name (spec 46.4). The caller's
/// own crew is not "another", and the Maker's is no one's to reach (spec
/// 36.8).
pub(crate) fn other_crew(store: &Store, own: &CrewId, name: &str) -> ApiResult<Crew> {
    let wanted = name.trim().to_lowercase();
    let found = store.crews(false)?.into_iter().find(|crew| {
        (crew.system.is_none() || crew.is_solo())
            && (crew.name.to_lowercase() == wanted || crew.slug == wanted)
    });
    match found {
        Some(crew) if crew.id == *own => Err(ApiError::validation(
            "that is your own crew: leave out `crew` to reach its bots",
        )),
        Some(crew) => Ok(crew),
        None => Err(ApiError::NotFound(format!(
            "there is no crew called \"{}\"; ask the owner for its exact name",
            name.trim()
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_crew_reach_covers_its_bots_and_a_bot_reach_only_that_bot() {
        let (crew, other) = (CrewId::generate(), CrewId::generate());
        let (writer, editor) = (BotId::generate(), BotId::generate());
        let talk = AccessKinds {
            talk: true,
            ..AccessKinds::default()
        };
        let whole = Reach {
            crew: crew.clone(),
            target: None,
            kinds: talk,
        };
        assert!(whole.covers(&crew, Some(&writer), Need::Talk));
        assert!(whole.covers(&crew, None, Need::Talk));
        assert!(!whole.covers(&other, Some(&writer), Need::Talk));
        assert!(!whole.covers(&crew, Some(&writer), Need::Read));
        let one = Reach {
            crew: crew.clone(),
            target: Some(writer.clone()),
            kinds: AccessKinds {
                edit: true,
                ..AccessKinds::default()
            },
        };
        assert!(one.covers(&crew, Some(&writer), Need::Read));
        assert!(one.covers(&crew, Some(&writer), Need::Edit));
        assert!(!one.covers(&crew, Some(&writer), Need::Talk));
        assert!(!one.covers(&crew, Some(&editor), Need::Read));
        assert!(!one.covers(&crew, None, Need::Read));
    }

    #[test]
    fn access_for_the_turn_goes_when_it_ends() {
        let access = TurnAccess::default();
        let (bot, crew) = (BotId::generate(), CrewId::generate());
        let reach = |talk, read| Reach {
            crew: crew.clone(),
            target: None,
            kinds: AccessKinds {
                talk,
                read,
                edit: false,
            },
        };
        access.allow(&bot, reach(true, false));
        access.allow(&bot, reach(false, true));
        assert!(access.covers(&bot, &crew, None, Need::Talk));
        assert!(access.covers(&bot, &crew, None, Need::Read));
        assert!(!access.covers(&bot, &crew, None, Need::Edit));
        assert!(!access.covers(&BotId::generate(), &crew, None, Need::Talk));
        access.end_turn(&bot);
        assert!(!access.covers(&bot, &crew, None, Need::Talk));
    }
}
