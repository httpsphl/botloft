-- A crew's icon (spec 43.8): the name of one of the app's line icons
-- (`rocket`, `clapperboard`...), shown in place of the initial; NULL for
-- none. A crew with a logo has no icon.
ALTER TABLE crews ADD COLUMN icon TEXT;
