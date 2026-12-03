-- An agent that moved to another crew (spec 46.8) before the move took
-- what it was given along left it in the crew it came from: the messages it
-- received, the tasks it does and its questions kept that crew's id, and
-- the crew could no longer be deleted. Each row goes to its bot's crew, as
-- a move does now: a message is its recipient's crew's, a task its
-- assignee's (10.4), a question its bot's.
UPDATE messages
   SET crew_id = (SELECT b.crew_id FROM bots b WHERE b.id = messages.to_bot_id)
 WHERE crew_id <> (SELECT b.crew_id FROM bots b WHERE b.id = messages.to_bot_id);

UPDATE tasks
   SET crew_id = (SELECT b.crew_id FROM bots b WHERE b.id = tasks.assignee_bot_id)
 WHERE crew_id <> (SELECT b.crew_id FROM bots b WHERE b.id = tasks.assignee_bot_id);

UPDATE questions
   SET crew_id = (SELECT b.crew_id FROM bots b WHERE b.id = questions.bot_id)
 WHERE crew_id <> (SELECT b.crew_id FROM bots b WHERE b.id = questions.bot_id);
