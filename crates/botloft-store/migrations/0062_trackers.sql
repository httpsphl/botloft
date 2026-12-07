-- What an agent keeps watch on for its owner (spec 49.4): a thing that may
-- change, or a goal, checked by a routine. The routine holds what to check
-- and how often; whether the tracker is paused is the routine's `enabled`.
CREATE TABLE trackers (
    id          TEXT PRIMARY KEY,
    bot_id      TEXT NOT NULL REFERENCES bots (id),
    routine_id  TEXT NOT NULL REFERENCES routines (id),
    title       TEXT NOT NULL,
    kind        TEXT NOT NULL,
    category    TEXT,
    -- Where it stands now, in one line.
    status      TEXT NOT NULL DEFAULT '',
    -- The latest update asked the owner to look, and they have not yet.
    attention   INTEGER NOT NULL DEFAULT 0,
    changed_at  INTEGER,
    -- Nothing left to follow.
    finished_at INTEGER,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL,
    archived_at INTEGER
);
CREATE INDEX trackers_bot ON trackers (bot_id);
CREATE UNIQUE INDEX trackers_routine ON trackers (routine_id);

-- Its timeline. `run_id` is the routine run that found the change; the run
-- may be gone by now (history retention, spec 14.2), so it is no reference.
CREATE TABLE tracker_updates (
    id         TEXT PRIMARY KEY,
    tracker_id TEXT NOT NULL REFERENCES trackers (id),
    at         INTEGER NOT NULL,
    text       TEXT NOT NULL,
    note       TEXT,
    level      TEXT NOT NULL,
    run_id     TEXT
);
CREATE INDEX tracker_updates_tracker ON tracker_updates (tracker_id, at);
