-- A conversation its agent goes on with on another engine (spec 30.5): the
-- new one starts without what was said, so the first message there takes the
-- end of the talk along. `recap_until` is when the engine changed, and
-- `recap_in` the message that took it: a second try of that message takes it
-- again, and the next ones do not.

ALTER TABLE conversations ADD COLUMN recap_until INTEGER;
ALTER TABLE conversations ADD COLUMN recap_in TEXT;
