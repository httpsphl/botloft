-- News (spec 49.5): short items the main assistant leaves for the owner to
-- read whenever they want, outside the chat. `card_id` is the document an
-- item links (a chat item, emptied in the light copy) and `tracker_id` the
-- tracker that wrote it; neither is a reference, so an item outlives them.
CREATE TABLE posts (
    id            TEXT PRIMARY KEY,
    bot_id        TEXT NOT NULL REFERENCES bots (id),
    title         TEXT NOT NULL,
    body          TEXT NOT NULL,
    icon          TEXT NOT NULL,
    action_label  TEXT,
    action_prompt TEXT,
    card_id       TEXT,
    tracker_id    TEXT,
    -- 'agent' (post_news) or 'tracker' (written by the daemon).
    source        TEXT NOT NULL,
    liked         INTEGER NOT NULL DEFAULT 0,
    -- When it was last liked: the news run names the latest liked ones.
    liked_at      INTEGER,
    read_at       INTEGER,
    dismissed_at  INTEGER,
    created_at    INTEGER NOT NULL,
    updated_at    INTEGER NOT NULL
);
CREATE INDEX posts_bot ON posts (bot_id, created_at);

-- The routine that writes an agent's news, one per agent.
CREATE TABLE news_feeds (
    bot_id     TEXT PRIMARY KEY REFERENCES bots (id),
    routine_id TEXT NOT NULL REFERENCES routines (id),
    created_at INTEGER NOT NULL
);
