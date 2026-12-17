-- How a bot framed a question (spec 23.2): the option it would pick and
-- what it does until the owner answers. And what the owner taught with the
-- answer, so it is not asked again (23.11): '' when the answer alone is the
-- lesson. NULL for questions saved before.
ALTER TABLE questions ADD COLUMN recommended TEXT;
ALTER TABLE questions ADD COLUMN meanwhile TEXT;
ALTER TABLE questions ADD COLUMN lesson TEXT;
