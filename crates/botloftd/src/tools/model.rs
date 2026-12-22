//! The `model` argument of the tools that make or change a bot (spec 53.3).
//! The versions change without a new Botloft, so the schema says the names
//! that always work and `claude_models::choose` checks the rest.

use serde_json::{Value, json};

/// The argument's schema, after `about`, what the tool says of it.
pub(super) fn schema(about: &str) -> Value {
    json!({
        "type": "string",
        "maxLength": 200,
        "description": format!(
            "{about}{}\"fable\", \"opus\", \"sonnet\" and \"haiku\" are the newest of each \
                family and \"default\" the owner's plan default; one version's id, such as \
                \"claude-opus-5-5\", only when the owner asks for that version.",
            if about.is_empty() { "" } else { " " },
        ),
    })
}
