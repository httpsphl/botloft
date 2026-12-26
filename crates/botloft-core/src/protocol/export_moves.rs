//! The moving part of the TypeScript bindings (spec 46.8).

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<BotsMoveParams>();
    out.decl::<BotsSetAgentParams>();
}

pub(super) fn methods(out: &mut Out) {
    let bot = out.name::<Bot>();
    out.method(method::BOTS_MOVE, &out.name::<BotsMoveParams>(), &bot);
    let params = out.name::<BotsSetAgentParams>();
    out.method(method::BOTS_SET_AGENT, &params, &bot);
}
