//! The family and the version in the id of a Codex or Antigravity model
//! (spec 53.8). Neither says them apart from the id, whose shape is the same
//! in both: words and numbers, a dash apart.

/// The longest number that may be part of a version; a longer one is a date.
const DIGITS_MAX: usize = 3;

/// The family in `id` and its version: `gpt-6.2-sol` is `gpt-sol` at 6.2,
/// `gemini-3.8-flash-high` is `gemini-flash-high` at 3.8 (the effort is part
/// of the id, and an agent keeps it) and `claude-opus-5-5-high` is
/// `claude-opus-high` at 5.5. Versions compare as they are. `None` for an id
/// without a version, which is never older or newer than another.
pub fn model_line(id: &str) -> Option<(String, Vec<u32>)> {
    let mut family: Vec<&str> = Vec::new();
    let mut version: Vec<u32> = Vec::new();
    let mut ended = false;
    for part in id.split('-') {
        match numbers(part) {
            Some(more) if !ended => version.extend(more),
            // The version is the first of the numbers; the ones after it
            // are a date or a build.
            Some(_) => {}
            None => {
                ended = !version.is_empty();
                if !part.chars().all(|c| c.is_ascii_digit()) {
                    family.push(part);
                }
            }
        }
    }
    // 6 and 6.0 are the same version.
    while version.last() == Some(&0) {
        version.pop();
    }
    (!version.is_empty() && !family.is_empty()).then(|| (family.join("-"), version))
}

/// The numbers of `6.2` or `5`; `None` for anything else.
fn numbers(part: &str) -> Option<Vec<u32>> {
    part.split('.')
        .map(|number| {
            let fine = (1..=DIGITS_MAX).contains(&number.len())
                && number.chars().all(|c| c.is_ascii_digit());
            fine.then(|| number.parse().ok()).flatten()
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_family_and_version_come_from_the_id() {
        // The ids `codex` 0.178.0 and `agy` 1.3.1 list.
        for (id, family, version) in [
            ("gpt-6.2-sol", "gpt-sol", &[6, 2][..]),
            ("gpt-6-sol", "gpt-sol", &[6]),
            ("gpt-6.0-sol", "gpt-sol", &[6]),
            ("gpt-5.5", "gpt", &[5, 5]),
            ("gemini-3.8-flash-high", "gemini-flash-high", &[3, 8]),
            ("gemini-3.1-pro-low", "gemini-pro-low", &[3, 1]),
            ("claude-opus-5-5-high", "claude-opus-high", &[5, 5]),
            ("claude-haiku-4-5-20251001", "claude-haiku", &[4, 5]),
            ("gemini-2.5-flash-001", "gemini-flash", &[2, 5]),
            ("gpt-5.1-codex-2026-01-10", "gpt-codex", &[5, 1]),
        ] {
            let read = model_line(id).expect(id);
            assert_eq!(read, (family.to_owned(), version.to_vec()), "{id}");
        }
        for id in ["", "gpt", "codex-auto-review", "5.5", "o3", "x-20251001"] {
            assert_eq!(model_line(id), None, "{id}");
        }
    }

    #[test]
    fn a_later_version_is_greater() {
        let version = |id: &str| model_line(id).expect(id).1;
        assert!(version("gpt-6.2-sol") > version("gpt-6-sol"));
        assert!(version("gpt-6-sol") > version("gpt-5.6-sol"));
        assert!(version("gpt-6.10-sol") > version("gpt-6.9-sol"));
        assert!(version("claude-opus-5-6-low") > version("claude-opus-5-5-low"));
    }
}
