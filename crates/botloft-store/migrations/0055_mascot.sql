-- An agent's mascot (spec 44): the shape of its toy (`flame`, `circle`...),
-- NULL until the daemon picks one, and what it wears as JSON
-- (`{"hat":"beret","glasses":"none","headphones":false}`), NULL to wear the
-- crew's. A crew's wear is the same JSON, NULL for none.
ALTER TABLE bots ADD COLUMN shape TEXT;
ALTER TABLE bots ADD COLUMN wear TEXT;
ALTER TABLE crews ADD COLUMN wear TEXT;
