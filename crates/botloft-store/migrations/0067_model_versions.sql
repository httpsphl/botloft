-- The version a bot's choice of model ("opus", the plan's default) is held
-- at until the owner moves it (spec 53.4): null when the choice is a version
-- itself and until the first list of models. `model_declined` is the newer
-- version the owner chose not to move it to, so it is not offered again.
-- Turns on a model whose price Claude Code does not know keep that they had
-- none (spec 8.7), with a cost of 0.

ALTER TABLE bots ADD COLUMN model_version TEXT;
ALTER TABLE bots ADD COLUMN model_declined TEXT;
ALTER TABLE turn_costs ADD COLUMN unpriced INTEGER NOT NULL DEFAULT 0;
