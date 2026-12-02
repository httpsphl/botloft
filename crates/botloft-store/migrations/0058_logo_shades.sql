-- A logo of one or two colors now also gives shades of them (spec 44.5):
-- the daemon reads every logo's palette again at start.
UPDATE crew_logos SET palette = NULL;
