-- A crew's logo (spec 43): the picture as a PNG at most 256 px on its longer
-- side, a small copy for the phone, and how the picture sits on a
-- background (`opaque`, `dark` or `light`), measured when it was saved.
CREATE TABLE crew_logos (
    crew_id    TEXT    PRIMARY KEY NOT NULL REFERENCES crews (id),
    image      BLOB    NOT NULL,
    thumb      BLOB    NOT NULL,
    tone       TEXT    NOT NULL,
    updated_at INTEGER NOT NULL
);

-- The background the owner chose for the logo (`light`, `dark` or `crew`);
-- NULL picks it from the tone.
ALTER TABLE crews ADD COLUMN logo_background TEXT;
