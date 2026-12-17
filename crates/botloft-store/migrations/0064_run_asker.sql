-- What made a routine run (spec 20.3): 'schedule', 'owner', 'signal' or
-- 'wait'. NULL for a run saved before this was kept, unless the run already
-- said it: a signal or a wait.
ALTER TABLE routine_runs ADD COLUMN asked_by TEXT;
UPDATE routine_runs SET asked_by = 'signal' WHERE signal_name IS NOT NULL;
UPDATE routine_runs SET asked_by = 'wait' WHERE waited IS NOT NULL;
