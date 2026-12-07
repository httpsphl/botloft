//! Which assistant is the owner's main one (spec 49.1): one id for every app
//! and the phone, kept with the settings.

use botloft_core::ids::BotId;
use rusqlite::params;

use crate::{Result, Store};

const MAIN_ASSISTANT: &str = "main_assistant";
/// Set once Botloft made a main assistant, or the owner chose theirs first.
const MADE: &str = "main_assistant_made";
/// Set once the main assistant of an older version got Opus at medium.
const OPUS_GIVEN: &str = "main_assistant_opus_given";

impl Store {
    /// The main assistant as last chosen; `None` when the owner chose none
    /// or the id does not read. The caller checks it is still an assistant.
    pub fn main_assistant(&self) -> Result<Option<BotId>> {
        Ok(self.setting(MAIN_ASSISTANT)?.and_then(|id| id.parse().ok()))
    }

    /// Keeps `bot` as the main assistant; `None` takes the choice out.
    pub fn set_main_assistant(&self, bot: Option<&BotId>) -> Result<()> {
        let Some(bot) = bot else {
            self.conn.execute(
                "DELETE FROM settings WHERE key = ?1",
                params![MAIN_ASSISTANT],
            )?;
            return Ok(());
        };
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            params![MAIN_ASSISTANT, bot.as_str()],
        )?;
        Ok(())
    }

    /// Whether Botloft already made a main assistant here (spec 49.1): it
    /// makes one once, and none again after the owner let it go.
    pub fn main_assistant_made(&self) -> Result<bool> {
        Ok(self.setting(MADE)?.is_some())
    }

    pub fn set_main_assistant_made(&self) -> Result<()> {
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, '1')
             ON CONFLICT (key) DO NOTHING",
            params![MADE],
        )?;
        Ok(())
    }

    /// Whether the main assistant already got its model once (spec 49.1).
    pub fn main_assistant_opus_given(&self) -> Result<bool> {
        Ok(self.setting(OPUS_GIVEN)?.is_some())
    }

    pub fn set_main_assistant_opus_given(&self) -> Result<()> {
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, '1')
             ON CONFLICT (key) DO NOTHING",
            params![OPUS_GIVEN],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_main_assistant_is_kept_replaced_and_taken_out() {
        let store = Store::open_in_memory().expect("store");
        assert_eq!(store.main_assistant().expect("none"), None);
        let (ana, rui) = (BotId::generate(), BotId::generate());
        store.set_main_assistant(Some(&ana)).expect("set");
        store.set_main_assistant(Some(&rui)).expect("replace");
        assert_eq!(store.main_assistant().expect("read"), Some(rui));
        store.set_main_assistant(None).expect("take out");
        assert_eq!(store.main_assistant().expect("gone"), None);
    }

    #[test]
    fn that_one_was_made_is_remembered_apart_from_which_one_it_is() {
        let store = Store::open_in_memory().expect("store");
        assert!(!store.main_assistant_made().expect("not yet"));
        store.set_main_assistant_made().expect("made");
        store.set_main_assistant_made().expect("again");
        store.set_main_assistant(None).expect("none");
        assert!(store.main_assistant_made().expect("still"));
    }
}
