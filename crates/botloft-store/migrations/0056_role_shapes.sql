-- The toys' shapes follow what each bot does (spec 44.2), no longer which
-- shape its crew used least: every bot loses the one it had, and the
-- daemon gives it the shape of its role when it starts.
UPDATE bots SET shape = NULL;
