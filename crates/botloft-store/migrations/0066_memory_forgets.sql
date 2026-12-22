-- Notes the owner took out of a bot's memory (spec 8.14): the bot is told
-- with the next message it gets, whoever sends it, since Claude Code does
-- not say it reads the changed CLAUDE.md in the middle of a conversation.
-- `sent_in` is that message (null while it waits).

CREATE TABLE memory_forgets (
    id         INTEGER PRIMARY KEY,
    bot_id     TEXT NOT NULL REFERENCES bots (id),
    line       TEXT NOT NULL,
    text       TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    sent_in    TEXT
);

CREATE INDEX memory_forgets_bot ON memory_forgets (bot_id, sent_in);
CREATE INDEX memory_forgets_sent_in ON memory_forgets (sent_in) WHERE sent_in IS NOT NULL;
