//! `crews.order` and `crews.setOrder` (spec 15.1): the order the owner gave
//! the crews, the same for every app and the phone; `crews.folds` and
//! `crews.setFolds`: the crews they folded in the sidebar.

use std::collections::HashSet;

use botloft_core::ids::CrewId;
use botloft_core::protocol::{CrewFolds, CrewOrder};
use botloft_store::Store;

use super::{ApiError, ApiResult};
use crate::state::{Daemon, Event};

/// More crews than anyone keeps: a longer list is a mistake.
const ORDER_MAX: usize = 1000;

pub fn order(daemon: &Daemon) -> ApiResult<CrewOrder> {
    Ok(CrewOrder {
        crew_ids: daemon.store().crew_order()?,
    })
}

/// Keeps the order, without crews that no longer exist or come twice, and
/// tells every app and phone.
pub fn set_order(daemon: &Daemon, params: CrewOrder) -> ApiResult<CrewOrder> {
    let store = daemon.store();
    let crew_ids = existing(&store, params.crew_ids)?;
    store.set_crew_order(&crew_ids)?;
    drop(store);
    let order = CrewOrder { crew_ids };
    daemon.emit(Event::CrewOrder(order.clone()));
    Ok(order)
}

pub fn folds(daemon: &Daemon) -> ApiResult<CrewFolds> {
    Ok(CrewFolds {
        crew_ids: daemon.store().crew_folds()?,
    })
}

/// Keeps the folded crews, the same way as the order, and tells every app.
pub fn set_folds(daemon: &Daemon, params: CrewFolds) -> ApiResult<CrewFolds> {
    let store = daemon.store();
    let crew_ids = existing(&store, params.crew_ids)?;
    store.set_crew_folds(&crew_ids)?;
    drop(store);
    let folds = CrewFolds { crew_ids };
    daemon.emit(Event::CrewFolds(folds.clone()));
    Ok(folds)
}

/// `ids` without crews that no longer exist or come twice.
fn existing(store: &Store, ids: Vec<CrewId>) -> ApiResult<Vec<CrewId>> {
    if ids.len() > ORDER_MAX {
        return Err(ApiError::validation(format!(
            "a list names at most {ORDER_MAX} crews"
        )));
    }
    let known: HashSet<_> = store.crews(true)?.into_iter().map(|crew| crew.id).collect();
    let mut seen = HashSet::new();
    Ok(ids
        .into_iter()
        .filter(|id| known.contains(id) && seen.insert(id.clone()))
        .collect())
}
