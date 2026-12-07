//! `post_news` (spec 49.5): the owner's main assistant leaves them a short
//! item to read whenever they want, outside the chat. It costs nothing but
//! the turn that wrote it, so the owner is not asked; at most
//! `POSTS_PER_DAY` a day keep it from becoming noise.

use botloft_core::ids::ChatItemId;
use botloft_core::protocol::{
    POST_ACTION_LABEL_MAX, POST_ACTION_PROMPT_MAX, POST_ICONS, POST_TEXT_MAX, POST_TITLE_MAX,
    POSTS_PER_DAY, PostAction,
};
use serde::Deserialize;
use serde_json::{Value, json};

use super::calls::explain;
use crate::seat::Seat;
use crate::service::post_items::{self, NewPost};
use crate::service::{ApiError, main_assistant};
use crate::state::Daemon;

pub const POST_NEWS: &str = "post_news";

pub(super) fn tool() -> Value {
    json!({
        "name": POST_NEWS,
        "title": "Leave the owner news",
        "description": format!(
            "Only for the owner's main assistant. Leaves the owner a short item in their \
             news, to read whenever they want, outside the chat: a finding, a summary, a \
             suggestion with a button to press. Use it for what is worth reading later and \
             needs no answer now. Use the chat for the answer to what the owner just said, \
             and tell_owner for what cannot wait. Write it in the owner's language: `title` \
             is one line, `text` is markdown and short. Add `action` for a button that sends \
             `prompt` to your chat as the owner's own message, and `document` (the card_id \
             show_document gave you) to link a document for the longer read. At most \
             {POSTS_PER_DAY} items in any 24 hours: leave only what is worth the owner's \
             time. The owner is not asked and nothing interrupts them."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": { "type": "string", "maxLength": POST_TITLE_MAX },
                "text": { "type": "string", "maxLength": POST_TEXT_MAX },
                "icon": {
                    "type": "string",
                    "enum": POST_ICONS,
                    "description": "How it looks in the list. `spark` when none fits.",
                },
                "action": {
                    "type": "object",
                    "properties": {
                        "label": { "type": "string", "maxLength": POST_ACTION_LABEL_MAX },
                        "prompt": { "type": "string", "maxLength": POST_ACTION_PROMPT_MAX },
                    },
                    "required": ["label", "prompt"],
                    "additionalProperties": false,
                },
                "document": {
                    "type": "string",
                    "description": "The card_id of a document you showed, to link it.",
                },
            },
            "required": ["title", "text"],
            "additionalProperties": false,
        },
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct PostArgs {
    title: String,
    text: String,
    #[serde(default)]
    icon: Option<String>,
    #[serde(default)]
    action: Option<ActionArgs>,
    #[serde(default)]
    document: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ActionArgs {
    label: String,
    prompt: String,
}

pub(super) fn post(daemon: &Daemon, bot: &Seat, args: PostArgs) -> Result<Value, String> {
    let main = {
        let store = daemon.store();
        main_assistant::is_main(&store, bot).map_err(explain)?
    };
    if !main {
        return Err(
            "only the owner's main assistant leaves news: answer in the chat, or use tell_owner \
             for what cannot wait"
                .to_owned(),
        );
    }
    let document = match args.document.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(id) => Some(id.parse::<ChatItemId>().map_err(|_| {
            format!("document must be the card_id show_document gave you, not \"{id}\"")
        })?),
    };
    let new = NewPost {
        title: args.title,
        text: args.text,
        icon: args.icon,
        action: args.action.map(|action| PostAction {
            label: action.label,
            prompt: action.prompt,
        }),
        document,
    };
    let (_, left) = post_items::leave(daemon, bot, new).map_err(|err: ApiError| explain(err))?;
    Ok(json!({
        "saved": true,
        "left_today": left,
        "note": format!(
            "The owner sees it in their news and reads it when they want; nothing was sent to \
             them. You can leave {left} more in the next 24 hours. Do not repeat it in the chat \
             unless they ask."
        ),
    }))
}
