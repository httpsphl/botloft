//! Questions a bot asks the owner without waiting (spec 23), and the notes
//! it leaves them (`tell_owner`, spec 23.10), with the params of the
//! `questions.*` methods.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, CrewId, QuestionId};

/// Longest question, in characters (spec 23.2).
pub const QUESTION_MAX_CHARS: usize = 2_000;
/// Longest ready answer, in characters.
pub const QUESTION_OPTION_MAX_CHARS: usize = 100;
/// Longest line on what the bot does until the owner answers, in characters.
pub const QUESTION_MEANWHILE_MAX_CHARS: usize = 150;
/// Longest lesson the owner may teach with an answer, in characters.
pub const QUESTION_LESSON_MAX_CHARS: usize = 500;
/// Fewest and most ready answers a question may offer.
pub const QUESTION_OPTIONS_MIN: usize = 2;
pub const QUESTION_OPTIONS_MAX: usize = 5;
/// Most questions one bot may have open at once.
pub const OPEN_QUESTIONS_MAX: usize = 5;
/// Most notes one bot may leave the owner in an hour (spec 23.10).
pub const NOTES_PER_HOUR: usize = 10;

text_enum!(
    QuestionKind, "question kind" {
        /// Waits for the owner's answer (`ask_owner`).
        Question => "question",
        /// Tells the owner something and asks nothing (`tell_owner`).
        Note => "note",
    }
);

/// Rows and chat items saved before notes existed are questions.
impl Default for QuestionKind {
    fn default() -> Self {
        Self::Question
    }
}

text_enum!(
    QuestionStatus, "question status" {
        /// Waiting for the owner.
        Open => "open",
        Answered => "answered",
        /// Closed by the owner without an answer; the bot is not told. A
        /// note seen, or whose bot the owner wrote to since, is this too.
        Dismissed => "dismissed",
    }
);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Question {
    pub id: QuestionId,
    pub crew_id: CrewId,
    pub bot_id: BotId,
    /// A question or a note.
    #[serde(default)]
    pub kind: QuestionKind,
    /// What the bot asks, or tells, markdown.
    pub text: String,
    /// Ready answers the owner may pick; empty for a free answer only, and
    /// for a note.
    pub options: Vec<String>,
    /// The option the bot would pick: always one of `options`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub recommended: Option<String>,
    /// What the bot does until the owner answers, one line for the owner.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub meanwhile: Option<String>,
    pub status: QuestionStatus,
    /// What the owner answered; `null` unless `answered`.
    pub answer: Option<String>,
    /// What the owner taught with the answer, for the bot to settle the same
    /// thing by itself next time (spec 23.11): empty when the answer alone
    /// is the lesson, absent when they taught nothing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub lesson: Option<String>,
    /// Unix time in milliseconds.
    pub created_at: i64,
    /// Unix time in milliseconds the owner answered or dismissed it.
    pub answered_at: Option<i64>,
}

/// Newest first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct QuestionsListParams {
    /// `open` when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub status: Option<QuestionStatus>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct QuestionsAnswerParams {
    pub question_id: QuestionId,
    pub answer: String,
    /// Teaches the bot to settle the same thing by itself next time (spec
    /// 23.11): what it needs to know, or empty to repeat this answer. Kept
    /// in its memory.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub lesson: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct QuestionIdParams {
    pub question_id: QuestionId,
}
