-- Links between crews (spec 10.4). Who reaches is one bot (`bot_id`) or
-- every bot of a crew (`from_crew_id`), also those that join it later; what
-- it reaches is a whole crew (`crew_id`) or one bot (`target_bot_id`),
-- wherever that bot is. The table is built again because each end can now
-- be either one.
CREATE TABLE crew_access_next (
    id            TEXT    PRIMARY KEY,
    bot_id        TEXT    REFERENCES bots (id),
    from_crew_id  TEXT    REFERENCES crews (id),
    crew_id       TEXT    REFERENCES crews (id),
    target_bot_id TEXT    REFERENCES bots (id),
    talk          INTEGER NOT NULL DEFAULT 0,
    read          INTEGER NOT NULL DEFAULT 0,
    edit          INTEGER NOT NULL DEFAULT 0,
    created_at    INTEGER NOT NULL,
    CHECK ((bot_id IS NULL) <> (from_crew_id IS NULL)),
    CHECK ((crew_id IS NULL) <> (target_bot_id IS NULL))
);

-- One row per link: from one end to the other.
CREATE UNIQUE INDEX crew_access_link ON crew_access_next (
    coalesce(bot_id, ''), coalesce(from_crew_id, ''),
    coalesce(crew_id, ''), coalesce(target_bot_id, '')
);

-- A bot reached before kept its crew too; now the bot alone says it. Rows
-- whose bot or crew is gone are left behind.
INSERT OR IGNORE INTO crew_access_next
    (id, bot_id, crew_id, target_bot_id, talk, read, edit, created_at)
SELECT id, bot_id, CASE WHEN target_bot_id IS NULL THEN crew_id END, target_bot_id,
       talk, read, edit, created_at
FROM crew_access
WHERE bot_id IN (SELECT id FROM bots)
  AND crew_id IN (SELECT id FROM crews)
  AND (target_bot_id IS NULL OR target_bot_id IN (SELECT id FROM bots))
ORDER BY created_at, id;

DROP TABLE crew_access;
ALTER TABLE crew_access_next RENAME TO crew_access;

-- Deleting a bot or a crew finds its links without reading the table.
CREATE INDEX crew_access_bot ON crew_access (bot_id);
CREATE INDEX crew_access_from_crew ON crew_access (from_crew_id);
CREATE INDEX crew_access_crew ON crew_access (crew_id);
CREATE INDEX crew_access_target ON crew_access (target_bot_id);
