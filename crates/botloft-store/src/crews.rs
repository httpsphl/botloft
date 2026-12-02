//! `crews` table.

use std::sync::LazyLock;

use botloft_core::ids::CrewId;
use botloft_core::protocol::{Crew, CrewLogo, Wear};
use rusqlite::{OptionalExtension, Row, params};

use crate::crew_logos::palette_of;
use crate::mascot::{wear_json, wear_of};
use crate::messages::optional_column;
use crate::{Result, Store, parse_column, unique_as_duplicate};

const COLUMNS: &str = "id, name, slug, paused, created_at, archived_at, work_dir, lead_bot_id, color, auto_mode, system, logo_background, wear, icon";

/// [`COLUMNS`] and whether the crew has a logo (spec 43), without the
/// picture itself.
static SELECT: LazyLock<String> = LazyLock::new(|| {
    let columns = COLUMNS
        .split(", ")
        .map(|column| format!("crews.{column}"))
        .collect::<Vec<_>>()
        .join(", ");
    format!(
        "SELECT {columns}, crew_logos.tone, crew_logos.updated_at, crew_logos.palette FROM crews \
         LEFT JOIN crew_logos ON crew_logos.crew_id = crews.id"
    )
});

/// A crew without a chosen folder comes back with an empty `work_folder`;
/// the daemon fills in the `shared` folder, which depends on its paths.
fn from_row(row: &Row<'_>) -> rusqlite::Result<Crew> {
    let work_dir: Option<String> = row.get(6)?;
    let logo = match (optional_column(row, 14)?, row.get::<_, Option<i64>>(15)?) {
        (Some(tone), Some(updated_at)) => Some(CrewLogo {
            tone,
            updated_at,
            palette: palette_of(row.get(16)?),
        }),
        _ => None,
    };
    Ok(Crew {
        id: parse_column(row, 0)?,
        name: row.get(1)?,
        slug: row.get(2)?,
        work_folder_chosen: work_dir.is_some(),
        work_folder: work_dir.unwrap_or_default(),
        lead_bot_id: row
            .get::<_, Option<String>>(7)?
            .and_then(|id| id.parse().ok()),
        paused: row.get(3)?,
        color: row.get(8)?,
        logo,
        logo_background: optional_column(row, 11)?,
        wear: wear_of(row.get(12)?).unwrap_or_default(),
        // An icon this daemon does not know, from a newer one, shows the
        // initial.
        icon: row
            .get::<_, Option<String>>(13)?
            .and_then(|icon| icon.parse().ok()),
        auto_mode: row.get(9)?,
        system: row.get(10)?,
        created_at: row.get(4)?,
        archived_at: row.get(5)?,
    })
}

/// A crew that wears nothing keeps its column empty.
fn crew_wear(wear: &Wear) -> Option<String> {
    (*wear != Wear::default()).then(|| wear_json(wear))
}

fn work_dir(crew: &Crew) -> Option<&str> {
    crew.work_folder_chosen.then_some(crew.work_folder.as_str())
}

impl Store {
    pub fn insert_crew(&self, crew: &Crew) -> Result<()> {
        self.conn
            .execute(
                &format!(
                    "INSERT INTO crews ({COLUMNS}) \
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)"
                ),
                params![
                    crew.id.as_str(),
                    crew.name,
                    crew.slug,
                    crew.paused,
                    crew.created_at,
                    crew.archived_at,
                    work_dir(crew),
                    crew.lead_bot_id.as_ref().map(|id| id.as_str()),
                    crew.color,
                    crew.auto_mode,
                    crew.system,
                    crew.logo_background.map(|background| background.as_str()),
                    crew_wear(&crew.wear),
                    crew.icon.map(|icon| icon.as_str())
                ],
            )
            .map_err(|err| unique_as_duplicate(err, "crew slug"))?;
        Ok(())
    }

    pub fn crew(&self, id: &CrewId) -> Result<Option<Crew>> {
        Ok(self
            .conn
            .query_row(
                &format!("{} WHERE crews.id = ?1", *SELECT),
                [id.as_str()],
                from_row,
            )
            .optional()?)
    }

    /// Crews in creation order.
    pub fn crews(&self, include_archived: bool) -> Result<Vec<Crew>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "{} WHERE ?1 OR crews.archived_at IS NULL ORDER BY crews.created_at, crews.id",
            *SELECT
        ))?;
        let rows = stmt.query_map([include_archived], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Whether any crew, archived or not, already uses `slug`.
    pub fn crew_slug_exists(&self, slug: &str) -> Result<bool> {
        Ok(self.conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM crews WHERE slug = ?1)",
            [slug],
            |row| row.get(0),
        )?)
    }

    /// Saves the mutable fields: name, paused, archived_at, the chosen work
    /// folder, the chief, the color, the automatic mode, the logo's
    /// background, the mascots' wear and the icon. The logo itself changes
    /// with [`Store::set_crew_logo`].
    pub fn update_crew(&self, crew: &Crew) -> Result<()> {
        self.conn.execute(
            "UPDATE crews SET name = ?2, paused = ?3, archived_at = ?4, work_dir = ?5, \
             lead_bot_id = ?6, color = ?7, auto_mode = ?8, logo_background = ?9, wear = ?10, \
             icon = ?11 WHERE id = ?1",
            params![
                crew.id.as_str(),
                crew.name,
                crew.paused,
                crew.archived_at,
                work_dir(crew),
                crew.lead_bot_id.as_ref().map(|id| id.as_str()),
                crew.color,
                crew.auto_mode,
                crew.logo_background.map(|background| background.as_str()),
                crew_wear(&crew.wear),
                crew.icon.map(|icon| icon.as_str())
            ],
        )?;
        Ok(())
    }

    /// Archives the crew and every active bot in it, atomically.
    pub fn archive_crew(&self, id: &CrewId, at: i64) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "UPDATE crews SET archived_at = ?2 WHERE id = ?1 AND archived_at IS NULL",
            params![id.as_str(), at],
        )?;
        tx.execute(
            "UPDATE bots SET archived_at = ?2 WHERE crew_id = ?1 AND archived_at IS NULL",
            params![id.as_str(), at],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// Brings back the crew archived at `at` and the bots archived with it,
    /// atomically. A bot archived on its own before stays archived.
    pub fn unarchive_crew(&self, id: &CrewId, at: i64) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "UPDATE crews SET archived_at = NULL WHERE id = ?1",
            params![id.as_str()],
        )?;
        tx.execute(
            "UPDATE bots SET archived_at = NULL WHERE crew_id = ?1 AND archived_at = ?2",
            params![id.as_str(), at],
        )?;
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::StoreError;

    pub(crate) fn crew(slug: &str, created_at: i64) -> Crew {
        Crew {
            id: CrewId::generate(),
            name: slug.to_uppercase(),
            slug: slug.to_owned(),
            work_folder: String::new(),
            work_folder_chosen: false,
            lead_bot_id: None,
            paused: false,
            color: None,
            logo: None,
            logo_background: None,
            wear: Wear::default(),
            icon: None,
            auto_mode: false,
            system: None,
            created_at,
            archived_at: None,
        }
    }

    #[test]
    fn insert_get_and_list_in_creation_order() {
        let store = Store::open_in_memory().expect("store");
        let second = crew("second", 20);
        let first = crew("first", 10);
        store.insert_crew(&second).expect("insert");
        store.insert_crew(&first).expect("insert");

        assert_eq!(store.crew(&first.id).expect("get"), Some(first.clone()));
        assert_eq!(store.crew(&CrewId::generate()).expect("get"), None);
        assert_eq!(store.crews(false).expect("list"), vec![first, second]);
    }

    #[test]
    fn slugs_are_unique_even_after_archiving() {
        let store = Store::open_in_memory().expect("store");
        let docs = crew("docs", 1);
        store.insert_crew(&docs).expect("insert");
        store.archive_crew(&docs.id, 2).expect("archive");

        assert!(store.crew_slug_exists("docs").expect("exists"));
        assert!(!store.crew_slug_exists("other").expect("exists"));
        let clash = store.insert_crew(&crew("docs", 3));
        assert!(matches!(clash, Err(StoreError::Duplicate(_))));
    }

    #[test]
    fn update_and_archive_filter_the_listing() {
        let store = Store::open_in_memory().expect("store");
        let mut docs = crew("docs", 1);
        store.insert_crew(&docs).expect("insert");
        docs.name = "Docs team".to_owned();
        docs.paused = true;
        store.update_crew(&docs).expect("update");
        assert_eq!(store.crew(&docs.id).expect("get"), Some(docs.clone()));

        store.archive_crew(&docs.id, 5).expect("archive");
        assert!(store.crews(false).expect("list").is_empty());
        let all = store.crews(true).expect("list all");
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].archived_at, Some(5));

        store.unarchive_crew(&docs.id, 5).expect("unarchive");
        assert_eq!(store.crews(false).expect("list"), [docs]);
    }

    #[test]
    fn the_icon_is_kept_and_an_unknown_one_reads_as_none() {
        let store = Store::open_in_memory().expect("store");
        let mut docs = crew("docs", 1);
        docs.icon = Some(botloft_core::protocol::CrewIcon::Clapperboard);
        store.insert_crew(&docs).expect("insert");
        assert_eq!(store.crew(&docs.id).expect("get"), Some(docs.clone()));

        docs.icon = None;
        store.update_crew(&docs).expect("update");
        assert_eq!(store.crew(&docs.id).expect("get"), Some(docs.clone()));

        // One a newer Botloft wrote shows the initial here.
        store
            .conn
            .execute(
                "UPDATE crews SET icon = 'unicorn' WHERE id = ?1",
                [docs.id.as_str()],
            )
            .expect("write");
        assert_eq!(store.crew(&docs.id).expect("get").expect("crew").icon, None);
    }
}
