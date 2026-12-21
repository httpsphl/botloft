//! The Overview's actions part of the TypeScript bindings (spec 33.11).

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<ActionKind>();
    out.decl::<ActionAllowed>();
    out.decl::<OutsideAction>();
    out.decl::<OverviewActions>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::OVERVIEW_ACTIONS,
        &out.name::<BotIdParams>(),
        &out.name::<OverviewActions>(),
    );
}
