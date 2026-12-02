-- The logo's colors for the crew's agents (spec 44.5): a JSON array of
-- `#RRGGBB`, the largest area first. NULL until the daemon reads them from
-- the picture: at once for a new logo, at start for one saved before this.
ALTER TABLE crew_logos ADD COLUMN palette TEXT;
