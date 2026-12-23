//! What a turn of Codex uses (spec 8.7): the server says how much each thread
//! used in all, the bot's and its helpers', and a turn is what they add up to
//! until it ends.

use std::collections::HashMap;

use botloft_core::protocol::TokenUsage;
use serde_json::Value;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
struct Tokens {
    input: u64,
    /// The parts of `input` that came from the cache and that went to it.
    cached: u64,
    written: u64,
    /// What it thought is counted in it.
    output: u64,
}

impl Tokens {
    fn of(value: &Value) -> Self {
        let count = |key: &str| value[key].as_u64().unwrap_or_default();
        Self {
            input: count("inputTokens"),
            cached: count("cachedInputTokens"),
            written: count("cacheWriteInputTokens"),
            output: count("outputTokens"),
        }
    }

    fn since(self, before: Self) -> Self {
        Self {
            input: self.input.saturating_sub(before.input),
            cached: self.cached.saturating_sub(before.cached),
            written: self.written.saturating_sub(before.written),
            output: self.output.saturating_sub(before.output),
        }
    }
}

#[derive(Default)]
pub(super) struct Tally {
    /// What each thread had used by its last word on it.
    known: HashMap<String, Tokens>,
    turn: Tokens,
    /// A turn ran in this process: before one, what comes is what the
    /// conversation used in earlier ones.
    began: bool,
}

impl Tally {
    pub(super) fn turn_began(&mut self) {
        self.began = true;
    }

    /// A `thread/tokenUsage/updated` of `thread`.
    pub(super) fn updated(&mut self, thread: &str, usage: &Value) {
        let total = Tokens::of(&usage["total"]);
        let before = self.known.insert(thread.to_owned(), total);
        if !self.began {
            return;
        }
        let more = match before {
            Some(before) => total.since(before),
            // The first word on a conversation that was resumed counts all
            // it ever used: only its last request is of this turn.
            None => Tokens::of(&usage["last"]),
        };
        self.turn.input += more.input;
        self.turn.cached += more.cached;
        self.turn.written += more.written;
        self.turn.output += more.output;
    }

    /// What the turn used, once; the next one starts from nothing.
    pub(super) fn take(&mut self) -> Option<TokenUsage> {
        let used = std::mem::take(&mut self.turn);
        (used != Tokens::default()).then(|| TokenUsage {
            input: used.input.saturating_sub(used.cached + used.written),
            cache_write: used.written,
            reloaded: 0,
            cache_read: used.cached,
            output: used.output,
        })
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn usage(total: [u64; 3], last: [u64; 3]) -> Value {
        let tokens = |[input, cached, output]: [u64; 3]| json!({ "inputTokens": input, "cachedInputTokens": cached, "outputTokens": output });
        json!({ "total": tokens(total), "last": tokens(last) })
    }

    fn used(tally: &mut Tally) -> Option<(u64, u64, u64)> {
        tally
            .take()
            .map(|used| (used.input, used.cache_read, used.output))
    }

    #[test]
    fn a_turn_is_what_its_threads_used_since_the_one_before() {
        let mut tally = Tally::default();
        tally.turn_began();
        tally.updated("main", &usage([100, 40, 5], [100, 40, 5]));
        tally.updated("main", &usage([300, 140, 9], [200, 100, 4]));
        tally.updated("helper", &usage([50, 0, 2], [50, 0, 2]));
        assert_eq!(used(&mut tally), Some((210, 140, 11)));
        assert_eq!(used(&mut tally), None);
        // A helper that ends after the turn counts in the next one.
        tally.updated("helper", &usage([60, 0, 3], [10, 0, 1]));
        assert_eq!(used(&mut tally), Some((10, 0, 1)));
    }

    #[test]
    fn the_cache_and_the_thinking_are_inside_the_two_counts() {
        // What Codex 0.165 said on 2026-12-23 of an answer with these tokens.
        let told = json!({ "totalTokens": 1220, "inputTokens": 1200, "cachedInputTokens": 300,
            "cacheWriteInputTokens": 100, "outputTokens": 20, "reasoningOutputTokens": 15 });
        let mut tally = Tally::default();
        tally.turn_began();
        tally.updated("main", &json!({ "total": told, "last": told }));
        let used = tally.take().expect("tokens");
        assert_eq!(
            (used.input, used.cache_read, used.cache_write, used.output),
            (800, 300, 100, 20)
        );
    }

    #[test]
    fn what_a_resumed_conversation_used_before_is_not_of_this_turn() {
        // Told as the thread opens...
        let mut tally = Tally::default();
        tally.updated("main", &usage([1000, 0, 50], [100, 0, 5]));
        tally.turn_began();
        tally.updated("main", &usage([1200, 0, 60], [200, 0, 10]));
        assert_eq!(used(&mut tally), Some((200, 0, 10)));
        // ...or only with the first request.
        let mut tally = Tally::default();
        tally.turn_began();
        tally.updated("main", &usage([1200, 0, 60], [200, 0, 10]));
        assert_eq!(used(&mut tally), Some((200, 0, 10)));
    }
}
