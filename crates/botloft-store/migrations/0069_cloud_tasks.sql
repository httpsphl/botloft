-- Routines in Claude's own cloud (spec 54.5): the owner's private GitHub
-- repository a crew's tasks work in, one per crew, and what of each agent
-- goes there. No token is kept: git signs in as the owner does.
CREATE TABLE cloud_repos (
    crew_id    TEXT PRIMARY KEY REFERENCES crews (id),
    -- `owner/name` on GitHub.
    name       TEXT NOT NULL,
    -- Reached over ssh, as the owner gave it, and not over https.
    ssh        INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX cloud_repos_name ON cloud_repos (name COLLATE NOCASE);

-- What the owner last confirmed for an agent, as it was sent.
CREATE TABLE cloud_copies (
    bot_id      TEXT PRIMARY KEY REFERENCES bots (id),
    -- The repository it went to: after a move to another crew, another one.
    repo        TEXT NOT NULL,
    -- JSON lists: the notes of the memory, as lines, and the files' paths.
    memory      TEXT NOT NULL,
    files       TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    commit_id   TEXT NOT NULL,
    sent_at     INTEGER NOT NULL
);
