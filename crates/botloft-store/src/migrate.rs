//! Schema migrations. Each file in `migrations/` runs once, in order. Every
//! one still to run goes in a single transaction that also sets `PRAGMA
//! user_version`: a database is at the version a build wrote or at this
//! build's, never in between (spec 12).

use rusqlite::Connection;

use crate::{Result, StoreError};

/// `(version, sql)`; versions are consecutive and match the file prefix.
pub(crate) const MIGRATIONS: &[(u32, &str)] = &[
    (1, include_str!("../migrations/0001_init.sql")),
    (2, include_str!("../migrations/0002_messages.sql")),
    (3, include_str!("../migrations/0003_chat.sql")),
    (4, include_str!("../migrations/0004_permission_mode.sql")),
    (5, include_str!("../migrations/0005_bot_model.sql")),
    (6, include_str!("../migrations/0006_crew_work_folder.sql")),
    (7, include_str!("../migrations/0007_crew_lead.sql")),
    (8, include_str!("../migrations/0008_routines.sql")),
    (9, include_str!("../migrations/0009_browser_sites.sql")),
    (10, include_str!("../migrations/0010_bot_effort.sql")),
    (11, include_str!("../migrations/0011_turn_tokens.sql")),
    (12, include_str!("../migrations/0012_perf_indexes.sql")),
    (13, include_str!("../migrations/0013_reply_index.sql")),
    (14, include_str!("../migrations/0014_allow_rules.sql")),
    (15, include_str!("../migrations/0015_questions.sql")),
    (16, include_str!("../migrations/0016_chat_search.sql")),
    (17, include_str!("../migrations/0017_routine_signals.sql")),
    (18, include_str!("../migrations/0018_message_reply.sql")),
    (19, include_str!("../migrations/0019_reactions.sql")),
    (20, include_str!("../migrations/0020_desktop_grants.sql")),
    (21, include_str!("../migrations/0021_crew_access.sql")),
    (22, include_str!("../migrations/0022_crew_access_files.sql")),
    (23, include_str!("../migrations/0023_plan_share.sql")),
    (24, include_str!("../migrations/0024_mcp_servers.sql")),
    (25, include_str!("../migrations/0025_crew_color.sql")),
    (26, include_str!("../migrations/0026_bot_agent.sql")),
    (27, include_str!("../migrations/0027_bot_agent_model.sql")),
    (
        28,
        include_str!("../migrations/0028_bot_allowed_commands.sql"),
    ),
    (29, include_str!("../migrations/0029_read_through.sql")),
    (30, include_str!("../migrations/0030_crew_auto_mode.sql")),
    (31, include_str!("../migrations/0031_bot_plan_first.sql")),
    (32, include_str!("../migrations/0032_agent_keys.sql")),
    (
        33,
        include_str!("../migrations/0033_key_requests_index.sql"),
    ),
    (34, include_str!("../migrations/0034_agent_git_events.sql")),
    (35, include_str!("../migrations/0035_bot_connectors.sql")),
    (36, include_str!("../migrations/0036_site_logins.sql")),
    (37, include_str!("../migrations/0037_maker.sql")),
    (38, include_str!("../migrations/0038_imports.sql")),
    (39, include_str!("../migrations/0039_bot_chrome.sql")),
    (40, include_str!("../migrations/0040_bot_skills.sql")),
    (41, include_str!("../migrations/0041_build_undo.sql")),
    (
        42,
        include_str!("../migrations/0042_routine_nothing_new.sql"),
    ),
    (43, include_str!("../migrations/0043_bot_versions.sql")),
    (44, include_str!("../migrations/0044_question_kind.sql")),
    (45, include_str!("../migrations/0045_routine_waited.sql")),
    (46, include_str!("../migrations/0046_conversations.sql")),
    (
        47,
        include_str!("../migrations/0047_conversation_replies.sql"),
    ),
    (48, include_str!("../migrations/0048_conversation_read.sql")),
    (49, include_str!("../migrations/0049_skills_everyone.sql")),
    (50, include_str!("../migrations/0050_bot_plugins.sql")),
    (51, include_str!("../migrations/0051_turn_cost_parts.sql")),
    (52, include_str!("../migrations/0052_devices.sql")),
    (53, include_str!("../migrations/0053_device_ssh_key.sql")),
    (54, include_str!("../migrations/0054_crew_logo.sql")),
    (55, include_str!("../migrations/0055_mascot.sql")),
    (56, include_str!("../migrations/0056_role_shapes.sql")),
    (57, include_str!("../migrations/0057_logo_palette.sql")),
    (58, include_str!("../migrations/0058_logo_shades.sql")),
    (59, include_str!("../migrations/0059_crew_icon.sql")),
    (60, include_str!("../migrations/0060_crew_links.sql")),
    (61, include_str!("../migrations/0061_moved_rows.sql")),
    (62, include_str!("../migrations/0062_trackers.sql")),
    (63, include_str!("../migrations/0063_posts.sql")),
    (64, include_str!("../migrations/0064_run_asker.sql")),
    (65, include_str!("../migrations/0065_question_hints.sql")),
    (66, include_str!("../migrations/0066_memory_forgets.sql")),
    (67, include_str!("../migrations/0067_model_versions.sql")),
    (68, include_str!("../migrations/0068_recaps.sql")),
    (69, include_str!("../migrations/0069_cloud_tasks.sql")),
    (70, include_str!("../migrations/0070_cloud_routines.sql")),
];

/// Schema version after every migration has run.
pub const LATEST_VERSION: u32 = MIGRATIONS.len() as u32;

#[cfg(test)]
pub(crate) fn run(conn: &mut Connection) -> Result<()> {
    apply(conn, MIGRATIONS)
}

/// The schema version of `conn`, refused when a build newer than
/// `migrations` wrote it.
pub(crate) fn version(conn: &Connection, migrations: &[(u32, &str)]) -> Result<u32> {
    let supported = migrations.last().map_or(0, |(version, _)| *version);
    let found: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if found > supported {
        return Err(StoreError::TooNew { found, supported });
    }
    Ok(found)
}

/// Runs what `migrations` holds past the version of `conn`, all of it or
/// none: one that fails takes the earlier ones of this run back with it, so
/// the build that wrote the database still opens it.
pub(crate) fn apply(conn: &mut Connection, migrations: &[(u32, &str)]) -> Result<()> {
    let current = version(conn, migrations)?;
    let Some(&(latest, _)) = migrations.last().filter(|(latest, _)| *latest > current) else {
        return Ok(());
    };
    let tx = conn.transaction()?;
    for &(version, sql) in migrations.iter().filter(|(v, _)| *v > current) {
        tx.execute_batch(sql)
            .map_err(|source| StoreError::Migration {
                version,
                copy: None,
                source,
            })?;
    }
    tx.pragma_update(None, "user_version", latest)?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_are_consecutive_from_one() {
        for (i, (version, _)) in MIGRATIONS.iter().enumerate() {
            assert_eq!(*version as usize, i + 1);
        }
    }

    #[test]
    fn migrating_twice_is_a_no_op() {
        let mut conn = Connection::open_in_memory().expect("open");
        run(&mut conn).expect("first run");
        run(&mut conn).expect("second run");
        let version: u32 = conn
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("version");
        assert_eq!(version, LATEST_VERSION);
    }

    #[test]
    fn chats_from_before_search_are_indexed() {
        let mut conn = Connection::open_in_memory().expect("open");
        for &(version, sql) in &MIGRATIONS[..15] {
            conn.execute_batch(sql).expect("migration");
            conn.pragma_update(None, "user_version", version)
                .expect("version");
        }
        conn.execute_batch(
            // Items without their bot: only the index is under test.
            r#"PRAGMA foreign_keys = OFF;
               INSERT INTO chat_items (id, bot_id, kind, data, created_at, updated_at) VALUES
               ('cht_1', 'bot_1', 'reply', '{"kind":"reply","text":"older answer"}', 0, 0),
               ('cht_2', 'bot_1', 'tool', '{"kind":"tool","summary":"older"}', 0, 0);"#,
        )
        .expect("items");
        run(&mut conn).expect("search migration");
        let found: Vec<String> = conn
            .prepare("SELECT c.id FROM chat_search JOIN chat_items c ON c.rowid = chat_search.rowid WHERE chat_search MATCH 'older'")
            .expect("query")
            .query_map([], |row| row.get(0))
            .expect("rows")
            .collect::<rusqlite::Result<_>>()
            .expect("ids");
        assert_eq!(found, ["cht_1"]);
    }

    #[test]
    fn access_from_before_crew_links_keeps_its_bot_and_what_it_reached() {
        use botloft_core::ids::CrewAccessId;
        use botloft_core::protocol::LinkEnd;

        let mut fx = crate::tests::Fixture::new();
        let (scout, writer) = (fx.bots[0].id.clone(), fx.bots[1].id.clone());
        let crew = fx.crew.id.clone();
        let ids: Vec<CrewAccessId> = (0..3).map(|_| CrewAccessId::generate()).collect();
        // The table as it was before links between crews, with a bot's
        // access to a crew, to one bot, and of a bot that is gone. Trackers
        // (62), news (63), who asked for a run (64), how a question was
        // framed (65), the notes a bot was made to forget (66), the version
        // of a model (67), the talk told to another engine (68) and the cloud
        // tasks (69) came later.
        let old = format!(
            "DROP TABLE cloud_results; DROP TABLE cloud_routines; DROP INDEX routine_runs_cloud_commit; \
             ALTER TABLE routine_runs DROP COLUMN cloud_commit; \
             ALTER TABLE routine_runs DROP COLUMN cloud; \
             DROP TABLE cloud_copies; DROP TABLE cloud_repos; ALTER TABLE conversations DROP COLUMN recap_until; \
             ALTER TABLE conversations DROP COLUMN recap_in; \
             ALTER TABLE bots DROP COLUMN model_version; \
             ALTER TABLE bots DROP COLUMN model_declined; \
             ALTER TABLE turn_costs DROP COLUMN unpriced; \
             DROP TABLE memory_forgets; \
             ALTER TABLE questions DROP COLUMN recommended; \
             ALTER TABLE questions DROP COLUMN meanwhile; \
             ALTER TABLE questions DROP COLUMN lesson; \
             ALTER TABLE routine_runs DROP COLUMN asked_by; \
             DROP TABLE news_feeds; DROP TABLE posts; \
             DROP TABLE tracker_updates; DROP TABLE trackers; DROP TABLE crew_access; {} {}
             PRAGMA foreign_keys = OFF;
             INSERT INTO crew_access
                 (id, bot_id, crew_id, target_bot_id, talk, read, edit, created_at) VALUES
                 ('{}', '{scout}', '{crew}', NULL, 1, 0, 0, 10),
                 ('{}', '{scout}', '{crew}', '{writer}', 0, 1, 1, 20),
                 ('{}', 'bot_gone', '{crew}', NULL, 1, 0, 0, 30);
             PRAGMA foreign_keys = ON;
             PRAGMA user_version = 59;",
            MIGRATIONS[20].1, MIGRATIONS[21].1, ids[0], ids[1], ids[2],
        );
        fx.store.conn.execute_batch(&old).expect("old table");
        run(&mut fx.store.conn).expect("migrate");
        let links = fx.store.crew_links().expect("links");
        assert_eq!(links.len(), 2);
        assert_eq!(links[0].id, ids[0]);
        assert_eq!(links[0].from, LinkEnd::Bot { bot_id: scout });
        assert_eq!(links[0].to, LinkEnd::Crew { crew_id: crew });
        assert!(links[0].kinds.talk && !links[0].kinds.read);
        assert_eq!(links[1].to, LinkEnd::Bot { bot_id: writer });
        assert!(links[1].kinds.edit && links[1].kinds.read && !links[1].kinds.talk);
        assert_eq!(links[1].created_at, 20);
    }

    #[test]
    fn what_an_agent_moved_before_left_behind_follows_it() {
        use botloft_core::ids::{CrewId, TaskId};
        use botloft_core::protocol::{MessageKind, SenderKind, Task, TaskStatus};

        let mut fx = crate::tests::Fixture::new();
        let (ops, scout, writer) = (fx.crew.id.clone(), &fx.bots[0].id, &fx.bots[1].id);
        let mut blog = fx.crew.clone();
        blog.id = CrewId::generate();
        blog.slug = "blog".to_owned();
        fx.store.insert_crew(&blog).expect("crew");
        let task = Task {
            id: TaskId::generate(),
            crew_id: ops.clone(),
            requester_bot_id: scout.clone(),
            assignee_bot_id: writer.clone(),
            status: TaskStatus::Open,
            deadline_at: 1_000,
            hops: 1,
            origin_task_id: None,
            result: None,
            created_at: 0,
            updated_at: 0,
        };
        let (mut given, delivery) = crate::tests::message_to(&ops, writer, "do it");
        given.from_kind = SenderKind::Bot;
        given.from_bot_id = Some(scout.clone());
        given.kind = MessageKind::Task;
        given.task_id = Some(task.id.clone());
        fx.store
            .insert_message(&given, &delivery, Some(&task))
            .expect("task");
        let (kept, delivery) = crate::tests::message_to(&ops, scout, "stay");
        fx.store
            .insert_message(&kept, &delivery, None)
            .expect("note");
        // The writer moved to the blog the way it did before 61, when there
        // were no trackers (62), news (63), who asked for a run (64), how a
        // question was framed (65), forgotten notes (66), the version of a
        // model (67) or the talk told to another engine (68) yet.
        let moved = format!(
            "UPDATE bots SET crew_id = '{}' WHERE id = '{writer}'; \
             DROP TABLE cloud_results; DROP TABLE cloud_routines; DROP INDEX routine_runs_cloud_commit; \
             ALTER TABLE routine_runs DROP COLUMN cloud_commit; \
             ALTER TABLE routine_runs DROP COLUMN cloud; \
             DROP TABLE cloud_copies; DROP TABLE cloud_repos; ALTER TABLE conversations DROP COLUMN recap_until; \
             ALTER TABLE conversations DROP COLUMN recap_in; \
             ALTER TABLE bots DROP COLUMN model_version; \
             ALTER TABLE bots DROP COLUMN model_declined; \
             ALTER TABLE turn_costs DROP COLUMN unpriced; \
             DROP TABLE memory_forgets; \
             DROP TABLE news_feeds; DROP TABLE posts; \
             DROP TABLE tracker_updates; DROP TABLE trackers; \
             ALTER TABLE questions DROP COLUMN recommended; \
             ALTER TABLE questions DROP COLUMN meanwhile; \
             ALTER TABLE questions DROP COLUMN lesson; \
             ALTER TABLE routine_runs DROP COLUMN asked_by; PRAGMA user_version = 60;",
            blog.id
        );
        fx.store.conn.execute_batch(&moved).expect("old move");
        run(&mut fx.store.conn).expect("migrate");

        let crew_of = |id: &str| -> String {
            let sql = "SELECT crew_id FROM messages WHERE id = ?1";
            fx.store
                .conn
                .query_row(sql, [id], |row| row.get(0))
                .expect("message")
        };
        assert_eq!(crew_of(given.id.as_str()), blog.id.as_str());
        assert_eq!(crew_of(kept.id.as_str()), ops.as_str());
        let task = fx.store.task(&task.id).expect("read").expect("task");
        assert_eq!(task.crew_id, blog.id);
        // The crew it left goes, and what the writer was given stays.
        assert!(fx.store.delete_crew(&ops).expect("delete"));
        assert_eq!(crew_of(given.id.as_str()), blog.id.as_str());
    }

    #[test]
    fn refuses_a_database_from_a_newer_build() {
        let mut conn = Connection::open_in_memory().expect("open");
        conn.pragma_update(None, "user_version", LATEST_VERSION + 1)
            .expect("set version");
        assert!(matches!(run(&mut conn), Err(StoreError::TooNew { .. })));
    }
}
