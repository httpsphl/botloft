//! `cloud_repos` and `cloud_copies` (spec 54.5): where a crew's tasks in
//! Claude's cloud work, and what of each agent was last sent there.

use botloft_core::ids::{BotId, CrewId};
use rusqlite::{OptionalExtension, params};

use crate::{Result, Store, parse_column, unique_as_duplicate};

/// A crew's repository on GitHub.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CloudRepo {
    pub crew_id: CrewId,
    /// `owner/name`.
    pub name: String,
    pub ssh: bool,
    pub created_at: i64,
}

/// What was last sent of an agent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CloudCopy {
    pub bot_id: BotId,
    /// The repository's `owner/name`.
    pub repo: String,
    /// The notes of its memory that went, as lines.
    pub memory: Vec<String>,
    /// The paths of the files that went.
    pub files: Vec<String>,
    pub fingerprint: String,
    pub commit: String,
    pub sent_at: i64,
}

impl Store {
    pub fn cloud_repo(&self, crew: &CrewId) -> Result<Option<CloudRepo>> {
        Ok(self
            .conn
            .query_row(
                "SELECT crew_id, name, ssh, created_at FROM cloud_repos WHERE crew_id = ?1",
                [crew.as_str()],
                |row| {
                    Ok(CloudRepo {
                        crew_id: parse_column(row, 0)?,
                        name: row.get(1)?,
                        ssh: row.get(2)?,
                        created_at: row.get(3)?,
                    })
                },
            )
            .optional()?)
    }

    /// Sets the crew's repository, over the one it had. One another crew
    /// uses is a [`crate::StoreError::Duplicate`].
    pub fn set_cloud_repo(&self, repo: &CloudRepo) -> Result<()> {
        self.conn
            .execute(
                "INSERT INTO cloud_repos (crew_id, name, ssh, created_at) \
                 VALUES (?1, ?2, ?3, ?4) \
                 ON CONFLICT (crew_id) DO UPDATE SET \
                   name = excluded.name, ssh = excluded.ssh, created_at = excluded.created_at",
                params![repo.crew_id.as_str(), repo.name, repo.ssh, repo.created_at],
            )
            .map_err(|err| unique_as_duplicate(err, "repository"))?;
        Ok(())
    }

    pub fn cloud_copy(&self, bot: &BotId) -> Result<Option<CloudCopy>> {
        Ok(self
            .conn
            .query_row(
                "SELECT bot_id, repo, memory, files, fingerprint, commit_id, sent_at \
                 FROM cloud_copies WHERE bot_id = ?1",
                [bot.as_str()],
                |row| {
                    let list = |text: String| serde_json::from_str(&text).unwrap_or_default();
                    Ok(CloudCopy {
                        bot_id: parse_column(row, 0)?,
                        repo: row.get(1)?,
                        memory: list(row.get(2)?),
                        files: list(row.get(3)?),
                        fingerprint: row.get(4)?,
                        commit: row.get(5)?,
                        sent_at: row.get(6)?,
                    })
                },
            )
            .optional()?)
    }

    pub fn set_cloud_copy(&self, copy: &CloudCopy) -> Result<()> {
        let list = |items: &[String]| serde_json::to_string(items).unwrap_or_default();
        self.conn.execute(
            "INSERT OR REPLACE INTO cloud_copies \
             (bot_id, repo, memory, files, fingerprint, commit_id, sent_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                copy.bot_id.as_str(),
                copy.repo,
                list(&copy.memory),
                list(&copy.files),
                copy.fingerprint,
                copy.commit,
                copy.sent_at,
            ],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::StoreError;

    fn store() -> Store {
        let store = Store::open_in_memory().expect("store");
        store
            .conn
            .execute_batch(
                "INSERT INTO crews (id, name, slug, created_at) VALUES \
                  ('crw_01J00000000000000000000001', 'Ops', 'ops', 1), \
                  ('crw_01J00000000000000000000002', 'Docs', 'docs', 1);
                 INSERT INTO bots (id, crew_id, name, handle, slug, role, instructions, color, \
                  token_hash, created_at) VALUES ('bot_01J00000000000000000000001', \
                  'crw_01J00000000000000000000001', 'Scout', 'scout', 'scout', '', '', 'c', 'h', 1);",
            )
            .expect("rows");
        store
    }

    fn crew(n: u8) -> CrewId {
        format!("crw_01J0000000000000000000000{n}")
            .parse()
            .expect("crew id")
    }

    fn repo(n: u8, name: &str) -> CloudRepo {
        CloudRepo {
            crew_id: crew(n),
            name: name.into(),
            ssh: false,
            created_at: 5,
        }
    }

    #[test]
    fn two_crews_never_share_a_repository() {
        let store = store();
        assert_eq!(store.cloud_repo(&crew(1)).expect("none"), None);
        store.set_cloud_repo(&repo(1, "ana/tasks")).expect("set");
        let taken = store.set_cloud_repo(&repo(2, "Ana/Tasks"));
        assert!(matches!(taken, Err(StoreError::Duplicate(_))));
        store
            .set_cloud_repo(&repo(1, "ana/other"))
            .expect("another");
        assert_eq!(
            store.cloud_repo(&crew(1)).expect("repo"),
            Some(repo(1, "ana/other"))
        );
    }

    #[test]
    fn a_copy_replaces_the_last_one_and_goes_with_its_agent() {
        let store = store();
        let bot: BotId = "bot_01J00000000000000000000001".parse().expect("bot id");
        let mut copy = CloudCopy {
            bot_id: bot.clone(),
            repo: "ana/tasks".into(),
            memory: vec!["- 2026-12-31 (me) A \"quote\".".into()],
            files: vec![r"C:\x\a.csv".into()],
            fingerprint: "f1".into(),
            commit: "c1".into(),
            sent_at: 7,
        };
        store.set_cloud_copy(&copy).expect("first");
        copy.fingerprint = "f2".into();
        store.set_cloud_copy(&copy).expect("second");
        assert_eq!(store.cloud_copy(&bot).expect("copy"), Some(copy));
        store.set_cloud_repo(&repo(1, "ana/tasks")).expect("repo");
        assert!(store.delete_crew(&crew(1)).expect("deleted"));
        assert_eq!(store.cloud_copy(&bot).expect("gone"), None);
        assert_eq!(store.cloud_repo(&crew(1)).expect("gone"), None);
    }
}
