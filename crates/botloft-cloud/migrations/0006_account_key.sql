-- The profile the app shows (spec 47.6): a name and a picture the owner sets,
-- or that come from Google at the first sign-in there.
ALTER TABLE accounts ADD COLUMN name TEXT;
ALTER TABLE accounts ADD COLUMN photo BLOB;
ALTER TABLE accounts ADD COLUMN photo_type TEXT;
ALTER TABLE accounts ADD COLUMN photo_at INTEGER;

-- The copy key (spec 47.2) never reaches the server: only its id, set once so
-- two computers never seal with different keys, and the key sealed with the
-- recovery code, which only the owner has.
ALTER TABLE accounts ADD COLUMN key_id TEXT;
ALTER TABLE accounts ADD COLUMN recovery TEXT;
ALTER TABLE accounts ADD COLUMN recovery_at INTEGER;

-- Who signed in with Google (spec 47.3): Google's `sub`, which stays when the
-- e-mail of that Google account changes.
CREATE TABLE identities (
    provider   TEXT NOT NULL,
    subject    TEXT NOT NULL,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_by_account ON identities(account_id);

-- Which computer sent a copy (its name then, so it outlives the device) and
-- which key sealed it; both empty on the copies sealed with a passphrase.
ALTER TABLE copies ADD COLUMN device TEXT;
ALTER TABLE copies ADD COLUMN key_id TEXT;

-- A computer without the key asks the account's other computers for it
-- (spec 47.4). The answer is the key sealed to `public_key`; the server only
-- passes it on.
CREATE TABLE key_requests (
    id          TEXT PRIMARY KEY,
    account_id  INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    device_id   TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    public_key  TEXT NOT NULL,
    state       TEXT NOT NULL DEFAULT 'pending'
        CHECK (state IN ('pending', 'answered', 'refused')),
    sealed      TEXT,
    created_at  INTEGER NOT NULL,
    expires_at  INTEGER NOT NULL
);
CREATE INDEX key_requests_by_account ON key_requests(account_id);
