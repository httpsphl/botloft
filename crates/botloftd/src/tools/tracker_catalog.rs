//! The tools the main assistant follows things with for the owner
//! (spec 49.4), as `tools/list` describes them.

use botloft_core::protocol::{
    TRACKER_CATEGORY_MAX, TRACKER_CHECK_MAX, TRACKER_NOTE_MAX, TRACKER_STATUS_MAX,
    TRACKER_TITLE_MAX,
};
use serde_json::{Value, json};

pub const TRACK: &str = "track";
pub const TRACKER_UPDATE: &str = "tracker_update";
pub const MY_TRACKERS: &str = "my_trackers";
pub const FINISH_TRACKER: &str = "finish_tracker";

pub(super) fn tools() -> [Value; 4] {
    [
        json!({
            "name": TRACK,
            "title": "Follow something",
            "description": "Only for the owner's main assistant. Asks the owner to let you follow \
                something for them: a thing that may change (a price, a parcel, a page, a \
                deadline: kind watch) or a goal of theirs you check in on (kind goal). Give a \
                short title, what to check each time and how often. Write `check` for yourself \
                in a later run that remembers nothing: where to look, what counts as a change \
                and what the owner should hear of at once. Each check uses up the owner's plan, \
                so pick the slowest pace that still serves. The owner sees the request in your \
                chat, may change it, and approves or declines it; the call waits for that. Say \
                you follow it only after the tool says so. Agree on the details with the owner \
                (ask_owner) before you call this.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "title": { "type": "string", "maxLength": TRACKER_TITLE_MAX },
                    "kind": { "type": "string", "enum": ["watch", "goal"] },
                    "check": { "type": "string", "maxLength": TRACKER_CHECK_MAX },
                    "schedule": super::catalog::schedule_schema(),
                    "category": {
                        "type": "string",
                        "maxLength": TRACKER_CATEGORY_MAX,
                        "description": "One or two words, in the owner's language, like \
                            travel, money or health.",
                    },
                    "timezone": {
                        "type": "string",
                        "description": "IANA name, like America/Sao_Paulo. Leave it out for \
                            the owner's own.",
                    },
                },
                "required": ["title", "kind", "check", "schedule"],
                "additionalProperties": false,
            },
        }),
        json!({
            "name": TRACKER_UPDATE,
            "title": "Say what a check found",
            "description": "Only in a run that checks something you follow: saves where it \
                stands now. `status` is one line the owner reads beside its title, in their \
                language, like \"R$ 1,240, down R$ 80 since Monday\". `note` adds what changed, \
                in a few lines. `attention` true tells the owner to look now, with a notice: \
                keep it for what cannot wait. When nothing changed, call nothing_new instead. \
                `tracker_id` is needed only when one turn brings more than one check: each \
                message gives its own.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "status": { "type": "string", "maxLength": TRACKER_STATUS_MAX },
                    "note": { "type": "string", "maxLength": TRACKER_NOTE_MAX },
                    "attention": { "type": "boolean" },
                    "tracker_id": { "type": "string" },
                },
                "required": ["status"],
                "additionalProperties": false,
            },
        }),
        json!({
            "name": MY_TRACKERS,
            "title": "What I follow",
            "description": "Lists what you follow for the owner: id, title, kind, where it \
                stands, what you check and how often, whether it is active, paused or done and \
                when it is checked next.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false },
        }),
        json!({
            "name": FINISH_TRACKER,
            "title": "Stop following something",
            "description": "Ends something you follow, when nothing is left to follow (it \
                arrived, the date passed, the goal was reached) or the owner asked you to stop: \
                its checks stop. Give its id, as my_trackers gives it, and why in one line.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "tracker_id": { "type": "string" },
                    "reason": { "type": "string", "maxLength": TRACKER_STATUS_MAX },
                },
                "required": ["tracker_id"],
                "additionalProperties": false,
            },
        }),
    ]
}
