-- Files a computer sends one of its phones (spec 28.14): the same sealed
-- bytes as the other way, kept 30 minutes at most. `dir` says which way a
-- file goes: `up` from a phone to its computer, `down` from the computer to
-- the phone in `phone`. Only the side it goes to reads and removes it.
ALTER TABLE phone_files ADD COLUMN dir TEXT NOT NULL DEFAULT 'up'
    CHECK (dir IN ('up', 'down'));
