//! The models Codex offers on the owner's account (spec 30.3.2): a
//! short-lived `codex app-server` of its own, asked once.

use std::io;
use std::path::Path;
use std::process::Command;
use std::time::Duration;

use botloft_core::protocol::{AgentModel, BotEffort};
use serde_json::{Value, json};

use super::codex_short::Server;

/// How long all the answers may take; they come in a few seconds.
const LIMIT: Duration = Duration::from_secs(30);

/// A line under the model's name, not a page.
const DESCRIPTION_MAX: usize = 200;

/// What `model/list` gives. The owner's apps and plugins stay off, as for a
/// bot. Signed out, Codex lists what anyone could have and not what the
/// account has, so that is an error.
pub fn models(program: &Path) -> io::Result<Vec<AgentModel>> {
    let mut server = server(program)?;
    if is_signed_out(&server.ask("account/read", json!({}))?) {
        return Err(io::Error::other("Codex is not signed in"));
    }
    Ok(parse(&server.ask("model/list", json!({}))?))
}

/// Whether an agent of this Codex could work: someone is signed in, or the
/// owner set it to a provider that needs no account.
pub(super) fn signed_in(program: &Path) -> io::Result<bool> {
    Ok(!is_signed_out(
        &server(program)?.ask("account/read", json!({}))?,
    ))
}

pub(super) fn server(program: &Path) -> io::Result<Server> {
    let off = ["features.apps=false", "features.plugins=false"].map(str::to_owned);
    Server::start(Command::new(program), &off, LIMIT)
}

/// Nobody is signed in, and the owner's Codex needs it: one set to another
/// provider (`requiresOpenaiAuth` false) has no account to say. An answer
/// in another shape is not taken for signed out.
pub(super) fn is_signed_out(account: &Value) -> bool {
    account.is_object() && account["account"].is_null() && account["requiresOpenaiAuth"] != false
}

fn parse(result: &Value) -> Vec<AgentModel> {
    let listed = result["data"].as_array().into_iter().flatten();
    listed
        .filter(|model| model["hidden"] != true)
        .filter_map(|model| {
            let id = model["model"].as_str().or_else(|| model["id"].as_str())?;
            Some(AgentModel {
                id: id.to_owned(),
                name: model["displayName"].as_str().unwrap_or(id).to_owned(),
                description: model["description"]
                    .as_str()
                    .map(|text| text.trim().chars().take(DESCRIPTION_MAX).collect())
                    .filter(|text: &String| !text.is_empty()),
                efforts: efforts(model),
                effort: effort(&model["defaultReasoningEffort"]),
            })
        })
        .collect()
}

/// The levels Botloft has a name for: "ultra" also hands work to helpers of
/// its own, so it is not one more step of the same thing.
fn efforts(model: &Value) -> Vec<BotEffort> {
    let listed = model["supportedReasoningEfforts"].as_array();
    listed
        .into_iter()
        .flatten()
        .filter_map(|level| effort(&level["reasoningEffort"]))
        .collect()
}

fn effort(level: &Value) -> Option<BotEffort> {
    let level = level.as_str()?.parse().ok()?;
    (level != BotEffort::Default).then_some(level)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_list_skips_hidden_models_and_names_the_rest() {
        let models = parse(&json!({ "data": [
            { "id": "a", "model": "gpt-a", "displayName": "GPT A", "hidden": false,
              "description": "For everyday work." },
            { "id": "b", "model": "gpt-b", "displayName": "GPT B", "hidden": true },
            { "id": "c", "model": "gpt-c", "defaultReasoningEffort": "medium",
              "supportedReasoningEfforts": [
                { "reasoningEffort": "low", "description": "Fast" },
                { "reasoningEffort": "medium", "description": "Balanced" },
                { "reasoningEffort": "ultra", "description": "With helpers" },
              ] },
        ] }));
        let ids: Vec<&str> = models.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["gpt-a", "gpt-c"]);
        assert_eq!(models[0].name, "GPT A");
        assert_eq!(models[1].name, "gpt-c");
        let what = |at: usize| models[at].description.as_deref();
        assert_eq!((what(0), what(1)), (Some("For everyday work."), None));
        assert!(models[0].efforts.is_empty() && models[0].effort.is_none());
        assert_eq!(models[1].efforts, [BotEffort::Low, BotEffort::Medium]);
        assert_eq!(models[1].effort, Some(BotEffort::Medium));
    }

    #[test]
    fn signed_out_is_no_account_where_one_is_needed() {
        let out = |account: Value| is_signed_out(&account);
        assert!(out(json!({ "account": null, "requiresOpenaiAuth": true })));
        assert!(!out(
            json!({ "account": null, "requiresOpenaiAuth": false })
        ));
        let account = json!({ "type": "chatgpt" });
        assert!(!out(
            json!({ "account": account, "requiresOpenaiAuth": true })
        ));
        assert!(!out(Value::Null), "an older Codex without the method");
    }

    /// The real list, run by hand:
    /// `BOTLOFT_TEST_CODEX=<codex.exe> cargo test -p botloftd real_codex -- --ignored --nocapture`
    #[test]
    #[ignore = "needs a real Codex"]
    fn a_real_codex_lists_its_models() {
        let program = std::env::var_os("BOTLOFT_TEST_CODEX").expect("BOTLOFT_TEST_CODEX");
        for model in models(Path::new(&program)).expect("models") {
            println!("{}\t{}", model.id, model.name);
        }
    }
}
