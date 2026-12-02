//! `crew_logos` table: each crew's logo (spec 43). The crew row says only
//! whether it has one; the pictures are read here, one at a time.

use botloft_core::ids::CrewId;
use botloft_core::protocol::LogoTone;
use rusqlite::{OptionalExtension, params};

use crate::{Result, Store};

/// A logo as Botloft keeps it: PNG bytes, a small copy for the phone, how
/// the picture sits on a background and its colors for the agents.
#[derive(Clone, PartialEq, Eq)]
pub struct LogoPictures {
    pub image: Vec<u8>,
    pub thumb: Vec<u8>,
    pub tone: LogoTone,
    /// `#RRGGBB`, the largest area first (spec 44.5).
    pub palette: Vec<String>,
}

impl std::fmt::Debug for LogoPictures {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("LogoPictures")
            .field("image", &format_args!("<{} bytes>", self.image.len()))
            .field("thumb", &format_args!("<{} bytes>", self.thumb.len()))
            .field("tone", &self.tone)
            .field("palette", &self.palette)
            .finish()
    }
}

/// The palette as its column keeps it.
fn palette_json(palette: &[String]) -> String {
    serde_json::to_string(palette).unwrap_or_else(|_| "[]".to_owned())
}

/// The palette in its column; empty when it is not read yet or unreadable.
pub(crate) fn palette_of(column: Option<String>) -> Vec<String> {
    column
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

impl Store {
    /// Gives the crew its logo, in place of the one it had, or removes it.
    pub fn set_crew_logo(&self, crew: &CrewId, logo: Option<&LogoPictures>, at: i64) -> Result<()> {
        match logo {
            Some(logo) => self.conn.execute(
                "INSERT INTO crew_logos (crew_id, image, thumb, tone, updated_at, palette) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6) \
                 ON CONFLICT (crew_id) DO UPDATE SET image = excluded.image, \
                 thumb = excluded.thumb, tone = excluded.tone, updated_at = excluded.updated_at, \
                 palette = excluded.palette",
                params![
                    crew.as_str(),
                    logo.image,
                    logo.thumb,
                    logo.tone.as_str(),
                    at,
                    palette_json(&logo.palette)
                ],
            )?,
            None => self
                .conn
                .execute("DELETE FROM crew_logos WHERE crew_id = ?1", [crew.as_str()])?,
        };
        Ok(())
    }

    /// The crews whose logo has no palette read yet: saved before there was
    /// one (spec 44.5).
    pub fn crew_logos_without_palette(&self) -> Result<Vec<CrewId>> {
        let mut statement = self
            .conn
            .prepare("SELECT crew_id FROM crew_logos WHERE palette IS NULL")?;
        let ids = statement
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(ids.into_iter().filter_map(|id| id.parse().ok()).collect())
    }

    /// Keeps the palette read from the crew's logo, leaving the picture and
    /// its time as they are.
    pub fn set_crew_logo_palette(&self, crew: &CrewId, palette: &[String]) -> Result<()> {
        self.conn.execute(
            "UPDATE crew_logos SET palette = ?2 WHERE crew_id = ?1",
            params![crew.as_str(), palette_json(palette)],
        )?;
        Ok(())
    }

    /// The crew's logo as a PNG, if it has one.
    pub fn crew_logo_image(&self, crew: &CrewId) -> Result<Option<Vec<u8>>> {
        self.logo_column(crew, "image")
    }

    /// The small copy of the crew's logo for the phone, if it has one.
    pub fn crew_logo_thumb(&self, crew: &CrewId) -> Result<Option<Vec<u8>>> {
        self.logo_column(crew, "thumb")
    }

    fn logo_column(&self, crew: &CrewId, column: &'static str) -> Result<Option<Vec<u8>>> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {column} FROM crew_logos WHERE crew_id = ?1"),
                [crew.as_str()],
                |row| row.get(0),
            )
            .optional()?)
    }
}

#[cfg(test)]
mod tests {
    use botloft_core::protocol::LogoBackground;

    use super::*;
    use crate::tests::Fixture;

    fn pictures(tone: LogoTone) -> LogoPictures {
        LogoPictures {
            image: vec![1, 2, 3],
            thumb: vec![4],
            tone,
            palette: vec!["#2266DD".to_owned(), "#EE7733".to_owned()],
        }
    }

    #[test]
    fn the_palette_comes_with_the_crew_and_is_filled_in_later() {
        let fx = Fixture::new();
        let id = &fx.crew.id;
        fx.store
            .set_crew_logo(id, Some(&pictures(LogoTone::Dark)), 10)
            .expect("set");
        let crew = fx.store.crew(id).expect("read").expect("crew");
        assert_eq!(crew.logo.expect("logo").palette, ["#2266DD", "#EE7733"]);
        assert!(
            fx.store
                .crew_logos_without_palette()
                .expect("none")
                .is_empty()
        );

        // A logo from before the palette has none until the daemon reads it.
        fx.store
            .conn
            .execute("UPDATE crew_logos SET palette = NULL", [])
            .expect("clear");
        assert_eq!(
            fx.store.crew_logos_without_palette().expect("list"),
            std::slice::from_ref(id)
        );
        let crew = fx.store.crew(id).expect("read").expect("crew");
        assert!(crew.logo.expect("logo").palette.is_empty());
        fx.store
            .set_crew_logo_palette(id, &["#11AA55".to_owned()])
            .expect("fill");
        let crew = fx.store.crew(id).expect("read").expect("crew");
        let logo = crew.logo.expect("logo");
        assert_eq!(
            (logo.palette.as_slice(), logo.updated_at),
            (["#11AA55".to_owned()].as_slice(), 10)
        );
    }

    #[test]
    fn a_logo_is_set_replaced_and_removed() {
        let fx = Fixture::new();
        let id = &fx.crew.id;
        let crew = fx.store.crew(id).expect("read").expect("crew");
        assert_eq!(crew.logo, None);

        fx.store
            .set_crew_logo(id, Some(&pictures(LogoTone::Dark)), 10)
            .expect("set");
        let crew = fx.store.crew(id).expect("read").expect("crew");
        let logo = crew.logo.expect("logo");
        assert_eq!((logo.tone, logo.updated_at), (LogoTone::Dark, 10));
        assert_eq!(
            fx.store.crew_logo_image(id).expect("image"),
            Some(vec![1, 2, 3])
        );
        assert_eq!(fx.store.crew_logo_thumb(id).expect("thumb"), Some(vec![4]));

        fx.store
            .set_crew_logo(id, Some(&pictures(LogoTone::Opaque)), 20)
            .expect("replace");
        let listed = fx.store.crews(false).expect("list");
        let logo = listed[0].logo.clone().expect("logo");
        assert_eq!((logo.tone, logo.updated_at), (LogoTone::Opaque, 20));

        fx.store.set_crew_logo(id, None, 30).expect("remove");
        assert_eq!(fx.store.crew(id).expect("read").expect("crew").logo, None);
        assert_eq!(fx.store.crew_logo_image(id).expect("image"), None);
    }

    #[test]
    fn the_background_is_saved_with_the_crew() {
        let fx = Fixture::new();
        let mut crew = fx.crew.clone();
        crew.logo_background = Some(LogoBackground::Crew);
        fx.store.update_crew(&crew).expect("update");
        let read = fx.store.crew(&crew.id).expect("read").expect("crew");
        assert_eq!(read.logo_background, Some(LogoBackground::Crew));
    }

    #[test]
    fn deleting_the_crew_deletes_its_logo() {
        let fx = Fixture::new();
        let id = &fx.crew.id;
        fx.store
            .set_crew_logo(id, Some(&pictures(LogoTone::Light)), 10)
            .expect("set");
        assert!(fx.store.delete_crew(id).expect("delete"));
        assert_eq!(fx.store.crew_logo_image(id).expect("image"), None);
    }
}
