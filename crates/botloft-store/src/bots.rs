//! `bots` table.

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{
    AgentKind, BotEffort, BotModel, BotShape, ModelEffort, PermissionMode, Wear,
};
use rusqlite::{OptionalExtension, Row, params};

use crate::mascot::{shape_of, wear_json, wear_of};
use crate::{Result, Store, parse_column, unique_as_duplicate};

/// A bot as stored. The protocol `Bot` adds runtime state and the workspace
/// path, which the daemon derives.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BotRecord {
    pub id: BotId,
    pub crew_id: CrewId,
    pub name: String,
    pub handle: String,
    pub slug: String,
    pub role: String,
    pub instructions: String,
    pub color: String,
    /// The shape of its toy; `None` until the daemon picks one (spec 44.2).
    pub shape: Option<BotShape>,
    /// What its toy wears; `None` wears the crew's (spec 44.3).
    pub wear: Option<Wear>,
    pub paused: bool,
    pub permission_mode: PermissionMode,
    pub agent: AgentKind,
    /// The model of a bot not on Claude Code; `None` for the default.
    pub agent_model: Option<String>,
    /// Command prefixes the bot may run without asking (spec 30).
    pub allowed_commands: Vec<String>,
    /// Shows its plan before a long task (spec 10.5).
    pub plan_first: bool,
    pub model: BotModel,
    /// The version `model` is held at (spec 53.4); `None` when it is a
    /// version itself, and until the first list of models.
    pub model_version: Option<String>,
    /// The newer version the owner chose not to move it to.
    pub model_declined: Option<String>,
    /// What Claude Code last reported; written by [`Store::set_model_in_use`]
    /// and left alone by [`Store::update_bot`].
    pub model_in_use: Option<String>,
    pub effort: BotEffort,
    /// What Claude Code last reported; written by
    /// [`Store::set_effort_default`] and left alone by [`Store::update_bot`].
    pub effort_default: Option<ModelEffort>,
    pub created_at: i64,
    pub archived_at: Option<i64>,
}

const COLUMNS: &str = "id, crew_id, name, handle, slug, role, instructions, color, paused, created_at, archived_at, \
     permission_mode, model, model_in_use, effort, effort_default, agent, agent_model, allowed_commands, plan_first, \
     shape, wear, model_version, model_declined";

fn from_row(row: &Row<'_>) -> rusqlite::Result<BotRecord> {
    Ok(BotRecord {
        id: parse_column(row, 0)?,
        crew_id: parse_column(row, 1)?,
        name: row.get(2)?,
        handle: row.get(3)?,
        slug: row.get(4)?,
        role: row.get(5)?,
        instructions: row.get(6)?,
        color: row.get(7)?,
        shape: shape_of(row.get(20)?),
        wear: wear_of(row.get(21)?),
        paused: row.get(8)?,
        created_at: row.get(9)?,
        archived_at: row.get(10)?,
        permission_mode: parse_column(row, 11)?,
        // Text no model can have reads as the plan's default.
        model: row
            .get::<_, String>(12)?
            .parse()
            .unwrap_or(BotModel::Default),
        model_version: row.get(22)?,
        model_declined: row.get(23)?,
        model_in_use: row.get(13)?,
        effort: parse_column(row, 14)?,
        // A level this build does not know reads as not known.
        effort_default: row
            .get::<_, Option<String>>(15)?
            .and_then(|level| level.parse().ok()),
        agent: parse_column(row, 16)?,
        agent_model: row.get(17)?,
        allowed_commands: serde_json::from_str(&row.get::<_, String>(18)?).unwrap_or_default(),
        plan_first: row.get(19)?,
    })
}

fn commands_json(commands: &[String]) -> String {
    serde_json::to_string(commands).unwrap_or_else(|_| "[]".to_owned())
}

impl Store {
    pub fn insert_bot(&self, bot: &BotRecord) -> Result<()> {
        self.conn
            .execute(
                &format!(
                    "INSERT INTO bots ({COLUMNS}) \
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, \
                     ?23, ?24)"
                ),
                params![
                    bot.id.as_str(),
                    bot.crew_id.as_str(),
                    bot.name,
                    bot.handle,
                    bot.slug,
                    bot.role,
                    bot.instructions,
                    bot.color,
                    bot.paused,
                    bot.created_at,
                    bot.archived_at,
                    bot.permission_mode.as_str(),
                    bot.model.as_str(),
                    bot.model_in_use,
                    bot.effort.as_str(),
                    bot.effort_default.map(ModelEffort::as_str),
                    bot.agent.as_str(),
                    bot.agent_model,
                    commands_json(&bot.allowed_commands),
                    bot.plan_first,
                    bot.shape.map(BotShape::as_str),
                    bot.wear.as_ref().map(wear_json),
                    bot.model_version,
                    bot.model_declined
                ],
            )
            .map_err(|err| unique_as_duplicate(err, "bot handle or slug"))?;
        // Every bot has a main conversation (spec 40).
        Self::ensure_main_in(&self.conn, &bot.id, bot.created_at)?;
        Ok(())
    }

    pub fn bot(&self, id: &BotId) -> Result<Option<BotRecord>> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM bots WHERE id = ?1"),
                [id.as_str()],
                from_row,
            )
            .optional()?)
    }

    /// Bots in creation order, optionally limited to one crew.
    pub fn bots(&self, crew: Option<&CrewId>, include_archived: bool) -> Result<Vec<BotRecord>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM bots \
             WHERE (?1 IS NULL OR crew_id = ?1) AND (?2 OR archived_at IS NULL) \
             ORDER BY created_at, id"
        ))?;
        let rows = stmt.query_map(
            params![crew.map(CrewId::as_str), include_archived],
            from_row,
        )?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Whether any bot of the crew, archived or not, already uses `slug`.
    pub fn bot_slug_exists(&self, crew: &CrewId, slug: &str) -> Result<bool> {
        Ok(self.conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM bots WHERE crew_id = ?1 AND slug = ?2)",
            params![crew.as_str(), slug],
            |row| row.get(0),
        )?)
    }

    /// The active bot of the crew that answers to `handle`, if any.
    pub fn active_bot_by_handle(&self, crew: &CrewId, handle: &str) -> Result<Option<BotId>> {
        Ok(self
            .conn
            .query_row(
                "SELECT id FROM bots WHERE crew_id = ?1 AND handle = ?2 AND archived_at IS NULL",
                params![crew.as_str(), handle],
                |row| parse_column(row, 0),
            )
            .optional()?)
    }

    /// Bots ever created in the crew, archived ones included.
    pub fn count_bots(&self, crew: &CrewId) -> Result<usize> {
        let count: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM bots WHERE crew_id = ?1",
            [crew.as_str()],
            |row| row.get(0),
        )?;
        Ok(usize::try_from(count).unwrap_or(0))
    }

    /// The engine the bot runs on from its next start (spec 30.5).
    pub fn set_bot_agent(&self, bot: &BotId, agent: AgentKind) -> Result<()> {
        self.conn.execute(
            "UPDATE bots SET agent = ?2 WHERE id = ?1",
            params![bot.as_str(), agent.as_str()],
        )?;
        Ok(())
    }

    /// Saves every field except the id, crew, slug, engine and creation time.
    pub fn update_bot(&self, bot: &BotRecord) -> Result<()> {
        self.conn
            .execute(
                "UPDATE bots SET name = ?2, handle = ?3, role = ?4, instructions = ?5, \
                 color = ?6, paused = ?7, archived_at = ?8, permission_mode = ?9, model = ?10, \
                 effort = ?11, agent_model = ?12, allowed_commands = ?13, \
                 plan_first = ?14, shape = ?15, wear = ?16, model_version = ?17, \
                 model_declined = ?18 WHERE id = ?1",
                params![
                    bot.id.as_str(),
                    bot.name,
                    bot.handle,
                    bot.role,
                    bot.instructions,
                    bot.color,
                    bot.paused,
                    bot.archived_at,
                    bot.permission_mode.as_str(),
                    bot.model.as_str(),
                    bot.effort.as_str(),
                    bot.agent_model,
                    commands_json(&bot.allowed_commands),
                    bot.plan_first,
                    bot.shape.map(BotShape::as_str),
                    bot.wear.as_ref().map(wear_json),
                    bot.model_version,
                    bot.model_declined
                ],
            )
            .map_err(|err| unique_as_duplicate(err, "bot handle"))?;
        Ok(())
    }

    /// The model the bot's engine reported (spec 7.4); `None` when it is not
    /// known, as after the owner chose another.
    pub fn set_model_in_use(&self, id: &BotId, model: Option<&str>) -> Result<()> {
        self.conn.execute(
            "UPDATE bots SET model_in_use = ?2 WHERE id = ?1",
            params![id.as_str(), model],
        )?;
        Ok(())
    }

    /// The effort the bot's model uses by itself, as Claude Code reported it
    /// (spec 7.4); `None` when it is not known.
    pub fn set_effort_default(&self, id: &BotId, effort: Option<ModelEffort>) -> Result<()> {
        self.conn.execute(
            "UPDATE bots SET effort_default = ?2 WHERE id = ?1",
            params![id.as_str(), effort.map(ModelEffort::as_str)],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests;
