//! `crew_access` table: the links between crews (spec 10.4). What the owner
//! let one bot, or every bot of a crew, reach in another crew for good: the
//! whole crew, or one bot of it.

use botloft_core::ids::{BotId, CrewAccessId, CrewId};
use botloft_core::protocol::LinkEnd;
use rusqlite::{OptionalExtension, Row, params};

use crate::{Result, Store, parse_column};

/// What a link allows. Editing files includes reading them.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct AccessKinds {
    /// Talking with its bots: roster, messages and tasks.
    pub talk: bool,
    /// Listing and reading their files.
    pub read: bool,
    /// Changing and adding files.
    pub edit: bool,
}

impl AccessKinds {
    /// Everything either one allows.
    pub fn with(self, other: Self) -> Self {
        Self {
            talk: self.talk || other.talk,
            read: self.read || other.read,
            edit: self.edit || other.edit,
        }
    }
}

/// One lasting link: what `from` may do with `to`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CrewAccessRecord {
    pub id: CrewAccessId,
    pub from: LinkEnd,
    pub to: LinkEnd,
    pub kinds: AccessKinds,
    pub created_at: i64,
}

const COLUMNS: &str =
    "id, bot_id, from_crew_id, crew_id, target_bot_id, talk, read, edit, created_at";

/// The end as its two columns: the bot, the crew.
fn columns(end: &LinkEnd) -> (Option<&str>, Option<&str>) {
    match end {
        LinkEnd::Bot { bot_id } => (Some(bot_id.as_str()), None),
        LinkEnd::Crew { crew_id } => (None, Some(crew_id.as_str())),
    }
}

fn end(row: &Row<'_>, bot: usize, crew: usize) -> rusqlite::Result<LinkEnd> {
    let is_bot: Option<String> = row.get(bot)?;
    Ok(match is_bot {
        Some(_) => LinkEnd::Bot {
            bot_id: parse_column(row, bot)?,
        },
        None => LinkEnd::Crew {
            crew_id: parse_column(row, crew)?,
        },
    })
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<CrewAccessRecord> {
    Ok(CrewAccessRecord {
        id: parse_column(row, 0)?,
        from: end(row, 1, 2)?,
        to: end(row, 4, 3)?,
        kinds: AccessKinds {
            talk: row.get(5)?,
            read: row.get(6)?,
            edit: row.get(7)?,
        },
        created_at: row.get(8)?,
    })
}

/// What a link is unique on: one row from one end to the other.
const UNIQUE: &str = "coalesce(bot_id, ''), coalesce(from_crew_id, ''), \
                      coalesce(crew_id, ''), coalesce(target_bot_id, '')";

impl Store {
    /// Lets `from` reach `to`. A link already there keeps what it allowed
    /// and gains what is new, as the owner's "always" in the chat does.
    pub fn grant_crew_access(
        &self,
        from: &LinkEnd,
        to: &LinkEnd,
        kinds: AccessKinds,
        now: i64,
    ) -> Result<()> {
        self.upsert_link(
            from,
            to,
            kinds,
            now,
            "talk = talk OR excluded.talk, read = read OR excluded.read, \
             edit = edit OR excluded.edit",
        )
    }

    /// Makes the link from `from` to `to` allow just `kinds`, as the
    /// Connections page does; allowing nothing takes it away. A link that
    /// stays keeps its time.
    pub fn set_crew_link(
        &self,
        from: &LinkEnd,
        to: &LinkEnd,
        kinds: AccessKinds,
        now: i64,
    ) -> Result<()> {
        if kinds == AccessKinds::default() {
            let ((bot, from_crew), (target, crew)) = (columns(from), columns(to));
            self.conn.execute(
                "DELETE FROM crew_access WHERE bot_id IS ?1 AND from_crew_id IS ?2 \
                 AND crew_id IS ?3 AND target_bot_id IS ?4",
                params![bot, from_crew, crew, target],
            )?;
            return Ok(());
        }
        self.upsert_link(
            from,
            to,
            kinds,
            now,
            "talk = excluded.talk, read = excluded.read, edit = excluded.edit",
        )
    }

    fn upsert_link(
        &self,
        from: &LinkEnd,
        to: &LinkEnd,
        kinds: AccessKinds,
        now: i64,
        update: &str,
    ) -> Result<()> {
        let ((bot, from_crew), (target, crew)) = (columns(from), columns(to));
        self.conn.execute(
            &format!(
                "INSERT INTO crew_access ({COLUMNS}) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) \
                 ON CONFLICT ({UNIQUE}) DO UPDATE SET {update}"
            ),
            params![
                CrewAccessId::generate().as_str(),
                bot,
                from_crew,
                crew,
                target,
                kinds.talk,
                kinds.read,
                kinds.edit,
                now,
            ],
        )?;
        Ok(())
    }

    /// Every link, oldest first.
    pub fn crew_links(&self) -> Result<Vec<CrewAccessRecord>> {
        let mut statement = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM crew_access ORDER BY created_at, id"
        ))?;
        let rows = statement
            .query_map([], from_row)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// The links of `bot`'s own, not its crew's, oldest first.
    pub fn crew_access(&self, bot: &BotId) -> Result<Vec<CrewAccessRecord>> {
        let mut statement = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM crew_access WHERE bot_id = ?1 ORDER BY created_at, id"
        ))?;
        let rows = statement
            .query_map([bot.as_str()], from_row)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// Every link `bot` reaches through: its own, and those of `crew`, its
    /// crew.
    pub fn crew_access_through(
        &self,
        bot: &BotId,
        crew: Option<&CrewId>,
    ) -> Result<Vec<CrewAccessRecord>> {
        let mut statement = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM crew_access WHERE bot_id = ?1 OR from_crew_id = ?2 \
             ORDER BY created_at, id"
        ))?;
        let rows = statement
            .query_map(params![bot.as_str(), crew.map(CrewId::as_str)], from_row)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// Takes back a link of one bot's own, as its details do. The bot that
    /// had it, or `None` if there is no such link of a bot.
    pub fn revoke_crew_access(&self, id: &CrewAccessId) -> Result<Option<BotId>> {
        let bot: Option<String> = self
            .conn
            .query_row(
                "DELETE FROM crew_access WHERE id = ?1 AND bot_id IS NOT NULL RETURNING bot_id",
                [id.as_str()],
                |row| row.get(0),
            )
            .optional()?;
        Ok(bot.and_then(|bot| bot.parse().ok()))
    }
}

#[cfg(test)]
mod tests;
