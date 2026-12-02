//! `crews.order` and `crews.setOrder` (spec 15.1): the order the owner gave
//! the crews, the same for every app and the phone.

use std::collections::HashSet;

use botloft_core::protocol::CrewOrder;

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
    if params.crew_ids.len() > ORDER_MAX {
        return Err(ApiError::validation(format!(
            "an order names at most {ORDER_MAX} crews"
        )));
    }
    let store = daemon.store();
    let known: HashSet<_> = store.crews(true)?.into_iter().map(|crew| crew.id).collect();
    let mut seen = HashSet::new();
    let crew_ids: Vec<_> = params
        .crew_ids
        .into_iter()
        .filter(|id| known.contains(id) && seen.insert(id.clone()))
        .collect();
    store.set_crew_order(&crew_ids)?;
    drop(store);
    let order = CrewOrder { crew_ids };
    daemon.emit(Event::CrewOrder(order.clone()));
    Ok(order)
}
