//! The order of the owner's crews (spec 15.1): one list for every app and
//! the phone, kept with the settings. A crew it does not name goes last.

use botloft_core::ids::CrewId;
use rusqlite::params;

use crate::{Result, Store};

const CREW_ORDER: &str = "crew_order";

impl Store {
    /// The crews as the owner arranged them, first to last; empty before
    /// they arranged any. Ids that do not read are left out.
    pub fn crew_order(&self) -> Result<Vec<CrewId>> {
        let Some(text) = self.setting(CREW_ORDER)? else {
            return Ok(Vec::new());
        };
        let ids: Vec<String> = serde_json::from_str(&text).unwrap_or_default();
        Ok(ids.into_iter().filter_map(|id| id.parse().ok()).collect())
    }

    /// Keeps `ids` as the order; empty takes it out.
    pub fn set_crew_order(&self, ids: &[CrewId]) -> Result<()> {
        if ids.is_empty() {
            self.conn
                .execute("DELETE FROM settings WHERE key = ?1", params![CREW_ORDER])?;
            return Ok(());
        }
        let text = serde_json::to_string(&ids.iter().map(CrewId::as_str).collect::<Vec<_>>())
            .unwrap_or_else(|_| "[]".to_owned());
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            params![CREW_ORDER, text],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_order_is_kept_replaced_and_taken_out() {
        let store = Store::open_in_memory().expect("store");
        assert!(store.crew_order().expect("read").is_empty());
        let (a, b) = (CrewId::generate(), CrewId::generate());
        store.set_crew_order(&[b.clone(), a.clone()]).expect("set");
        assert_eq!(
            store.crew_order().expect("read"),
            vec![b.clone(), a.clone()]
        );
        store
            .set_crew_order(std::slice::from_ref(&a))
            .expect("replace");
        assert_eq!(store.crew_order().expect("read"), vec![a]);
        store.set_crew_order(&[]).expect("clear");
        assert!(store.crew_order().expect("read").is_empty());
    }
}
