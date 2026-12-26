//! The Claude models part of the TypeScript bindings (spec 53).

use std::fmt::Write as _;

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<ClaudeModel>();
    out.decl::<ModelNewsBot>();
    out.decl::<ModelNews>();
    out.decl::<ClaudeModels>();
    out.decl::<EngineModels>();
    out.decl::<ModelsAnswerParams>();
}

pub(super) fn methods(out: &mut Out) {
    let models = out.name::<ClaudeModels>();
    out.method(method::MODELS_LIST, "undefined", &models);
    out.method(
        method::MODELS_ANSWER,
        &out.name::<ModelsAnswerParams>(),
        &models,
    );
}

pub(super) fn notifications(out: &mut Out) {
    let models = out.name::<ClaudeModels>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {models};",
        notification::MODELS_CHANGED
    );
}
