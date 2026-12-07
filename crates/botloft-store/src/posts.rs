//! `posts` and `news_feeds` tables (spec 49.5): the news an agent leaves for
//! its owner, and the routine that writes them.

use botloft_core::ids::{BotId, PostId, RoutineId, TrackerId};
use botloft_core::protocol::{POSTS_KEPT, Post, PostAction, PostSource};
use rusqlite::{OptionalExtension, Row, params};

use crate::{Result, Store, parse_column};

const COLUMNS: &str = "id, bot_id, title, body, icon, action_label, action_prompt, card_id, \
     tracker_id, source, liked, read_at, dismissed_at, created_at, updated_at";

/// An agent's news feed as it is kept: its routine may since have been
/// archived, which the daemon reads from the routine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewsFeedRecord {
    pub bot_id: BotId,
    pub routine_id: RoutineId,
    pub created_at: i64,
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<Post> {
    let label: Option<String> = row.get(5)?;
    let prompt: Option<String> = row.get(6)?;
    let card: Option<String> = row.get(7)?;
    let tracker: Option<String> = row.get(8)?;
    let liked: bool = row.get(10)?;
    Ok(Post {
        id: parse_column(row, 0)?,
        bot_id: parse_column(row, 1)?,
        title: row.get(2)?,
        text: row.get(3)?,
        icon: row.get(4)?,
        action: label
            .zip(prompt)
            .map(|(label, prompt)| PostAction { label, prompt }),
        // Neither is a reference: an id that no longer reads is one gone.
        card_id: card.and_then(|card| card.parse().ok()),
        tracker_id: tracker.and_then(|tracker| tracker.parse().ok()),
        source: parse_column(row, 9)?,
        liked,
        read_at: row.get(11)?,
        dismissed_at: row.get(12)?,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
    })
}

fn feed_from_row(row: &Row<'_>) -> rusqlite::Result<NewsFeedRecord> {
    Ok(NewsFeedRecord {
        bot_id: parse_column(row, 0)?,
        routine_id: parse_column(row, 1)?,
        created_at: row.get(2)?,
    })
}

impl Store {
    /// Saves a new item and drops the bot's oldest past [`POSTS_KEPT`]
    /// (dismissed or not). Returns how many were dropped.
    pub fn insert_post(&self, post: &Post) -> Result<usize> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            &format!(
                "INSERT INTO posts ({COLUMNS}, liked_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)"
            ),
            params![
                post.id.as_str(),
                post.bot_id.as_str(),
                post.title,
                post.text,
                post.icon,
                post.action.as_ref().map(|action| action.label.as_str()),
                post.action.as_ref().map(|action| action.prompt.as_str()),
                post.card_id.as_ref().map(|card| card.as_str()),
                post.tracker_id.as_ref().map(TrackerId::as_str),
                post.source.as_str(),
                post.liked,
                post.read_at,
                post.dismissed_at,
                post.created_at,
                post.updated_at,
                post.liked.then_some(post.updated_at),
            ],
        )?;
        let dropped = tx.execute(
            "DELETE FROM posts WHERE bot_id = ?1 AND rowid NOT IN \
             (SELECT rowid FROM posts WHERE bot_id = ?1 \
              ORDER BY created_at DESC, rowid DESC LIMIT ?2)",
            params![post.bot_id.as_str(), POSTS_KEPT],
        )?;
        tx.commit()?;
        Ok(dropped)
    }

    pub fn post(&self, id: &PostId) -> Result<Option<Post>> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM posts WHERE id = ?1"),
                [id.as_str()],
                from_row,
            )
            .optional()?)
    }

    /// A bot's items not dismissed, newest first, optionally only those
    /// older than the item `before`. Items of the same millisecond keep the
    /// order they were written in.
    pub fn posts(&self, bot: &BotId, before: Option<&PostId>, limit: u32) -> Result<Vec<Post>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM posts \
             WHERE bot_id = ?1 AND dismissed_at IS NULL AND (?2 IS NULL OR (created_at, rowid) < \
             (SELECT created_at, rowid FROM posts WHERE id = ?2)) \
             ORDER BY created_at DESC, rowid DESC LIMIT ?3"
        ))?;
        let before = before.map(PostId::as_str);
        let rows = stmt.query_map(params![bot.as_str(), before, limit], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The newest item a tracker wrote that is not dismissed.
    pub fn latest_post_of_tracker(&self, tracker: &TrackerId) -> Result<Option<Post>> {
        Ok(self
            .conn
            .query_row(
                &format!(
                    "SELECT {COLUMNS} FROM posts WHERE tracker_id = ?1 AND dismissed_at IS NULL \
                     ORDER BY created_at DESC, rowid DESC LIMIT 1"
                ),
                [tracker.as_str()],
                from_row,
            )
            .optional()?)
    }

    /// Writes an item again in place, as if new at `at`: its title and text
    /// change, and it moves to the top of the list.
    pub fn rewrite_post(
        &self,
        id: &PostId,
        title: &str,
        text: &str,
        at: i64,
    ) -> Result<Option<Post>> {
        self.conn.execute(
            "UPDATE posts SET title = ?2, body = ?3, created_at = ?4, updated_at = ?4 \
             WHERE id = ?1",
            params![id.as_str(), title, text, at],
        )?;
        self.post(id)
    }

    /// Likes or unlikes an item; liking it records when, for
    /// [`Store::liked_post_titles`].
    pub fn set_post_liked(&self, id: &PostId, liked: bool, at: i64) -> Result<Option<Post>> {
        self.conn.execute(
            "UPDATE posts SET liked = ?2, liked_at = CASE WHEN ?2 THEN ?3 ELSE NULL END, \
             updated_at = ?3 WHERE id = ?1",
            params![id.as_str(), liked, at],
        )?;
        self.post(id)
    }

    /// Marks one item read. `None` when it was already read or is gone.
    pub fn mark_post_read(&self, id: &PostId, at: i64) -> Result<Option<Post>> {
        let changed = self.conn.execute(
            "UPDATE posts SET read_at = ?2, updated_at = ?2 WHERE id = ?1 AND read_at IS NULL",
            params![id.as_str(), at],
        )?;
        if changed == 0 {
            return Ok(None);
        }
        self.post(id)
    }

    /// Marks every unread item of a bot that is not dismissed as read, and
    /// returns them as they are now, oldest first.
    pub fn mark_posts_read(&self, bot: &BotId, at: i64) -> Result<Vec<Post>> {
        let tx = self.conn.unchecked_transaction()?;
        let ids: Vec<PostId> = {
            let mut stmt = tx.prepare(
                "SELECT id FROM posts WHERE bot_id = ?1 AND read_at IS NULL \
                 AND dismissed_at IS NULL ORDER BY created_at, rowid",
            )?;
            let rows = stmt.query_map([bot.as_str()], |row| parse_column(row, 0))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        tx.execute(
            "UPDATE posts SET read_at = ?2, updated_at = ?2 WHERE bot_id = ?1 \
             AND read_at IS NULL AND dismissed_at IS NULL",
            params![bot.as_str(), at],
        )?;
        tx.commit()?;
        let mut read = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some(post) = self.post(&id)? {
                read.push(post);
            }
        }
        Ok(read)
    }

    /// Takes an item off the list, which also marks it read. One already
    /// dismissed stays as it was.
    pub fn dismiss_post(&self, id: &PostId, at: i64) -> Result<Option<Post>> {
        self.conn.execute(
            "UPDATE posts SET dismissed_at = ?2, read_at = COALESCE(read_at, ?2), \
             updated_at = ?2 WHERE id = ?1 AND dismissed_at IS NULL",
            params![id.as_str(), at],
        )?;
        self.post(id)
    }

    /// How many items a bot wrote itself (`source` agent) from `since` on.
    pub fn agent_posts_since(&self, bot: &BotId, since: i64) -> Result<u32> {
        Ok(self.conn.query_row(
            "SELECT COUNT(*) FROM posts WHERE bot_id = ?1 AND source = ?2 AND created_at >= ?3",
            params![bot.as_str(), PostSource::Agent.as_str(), since],
            |row| row.get(0),
        )?)
    }

    /// The titles of a bot's items the owner liked, most recently liked
    /// first, dismissed ones included.
    pub fn liked_post_titles(&self, bot: &BotId, limit: u32) -> Result<Vec<String>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT title FROM posts WHERE bot_id = ?1 AND liked = 1 \
             ORDER BY liked_at DESC, rowid DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![bot.as_str(), limit], |row| row.get(0))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Records a bot's news feed, in place of the one it had.
    pub fn upsert_news_feed(&self, feed: &NewsFeedRecord) -> Result<()> {
        self.conn.execute(
            "INSERT INTO news_feeds (bot_id, routine_id, created_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT (bot_id) DO UPDATE SET routine_id = excluded.routine_id, \
             created_at = excluded.created_at",
            params![
                feed.bot_id.as_str(),
                feed.routine_id.as_str(),
                feed.created_at
            ],
        )?;
        Ok(())
    }

    pub fn news_feed(&self, bot: &BotId) -> Result<Option<NewsFeedRecord>> {
        Ok(self
            .conn
            .query_row(
                "SELECT bot_id, routine_id, created_at FROM news_feeds WHERE bot_id = ?1",
                [bot.as_str()],
                feed_from_row,
            )
            .optional()?)
    }

    /// The feed a routine writes, if it writes one.
    pub fn news_feed_of_routine(&self, routine: &RoutineId) -> Result<Option<NewsFeedRecord>> {
        Ok(self
            .conn
            .query_row(
                "SELECT bot_id, routine_id, created_at FROM news_feeds WHERE routine_id = ?1",
                [routine.as_str()],
                feed_from_row,
            )
            .optional()?)
    }
}

#[cfg(test)]
mod tests;
