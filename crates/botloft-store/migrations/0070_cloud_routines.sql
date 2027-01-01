-- Routines that run in Claude's own cloud (spec 54.6): the scheduled task
-- that stands for each one on the owner's account. A row outlives its
-- routine while the task is on, so it is switched off there too.
CREATE TABLE cloud_routines (
    routine_id TEXT PRIMARY KEY,
    -- The task's id at claude.ai.
    task_id    TEXT NOT NULL UNIQUE,
    -- `owner/name` of the repository it works in.
    repo       TEXT NOT NULL,
    -- The cron it repeats by; NULL for one that runs once.
    cron       TEXT,
    -- The routine is back on the computer: the task stays, switched off.
    away       INTEGER NOT NULL DEFAULT 0,
    -- On at claude.ai, as its server last said.
    live       INTEGER NOT NULL,
    -- Why the last change there did not take; NULL when it did.
    problem    TEXT,
    tried_at   INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);

-- A run that happened there, and the commit its result came in: one result
-- enters once.
ALTER TABLE routine_runs ADD COLUMN cloud INTEGER NOT NULL DEFAULT 0;
ALTER TABLE routine_runs ADD COLUMN cloud_commit TEXT;
CREATE UNIQUE INDEX routine_runs_cloud_commit ON routine_runs (cloud_commit)
    WHERE cloud_commit IS NOT NULL;

-- Results from the cloud the agent was not told of yet (spec 54.7): each
-- goes with the next message to its conversation. `sent_in` is that message
-- (NULL while it waits).
CREATE TABLE cloud_results (
    id              INTEGER PRIMARY KEY,
    bot_id          TEXT NOT NULL REFERENCES bots (id),
    conversation_id TEXT NOT NULL,
    routine         TEXT NOT NULL,
    text            TEXT NOT NULL,
    ran_at          INTEGER NOT NULL,
    sent_in         TEXT
);

CREATE INDEX cloud_results_bot ON cloud_results (bot_id, sent_in);
CREATE INDEX cloud_results_sent_in ON cloud_results (sent_in) WHERE sent_in IS NOT NULL;
