//! The moving part of the TypeScript bindings (spec 46.8).

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<BotsMoveParams>();
}

pub(super) fn methods(out: &mut Out) {
    let bot = out.name::<Bot>();
    out.method(method::BOTS_MOVE, &out.name::<BotsMoveParams>(), &bot);
}
