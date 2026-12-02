//! The mascot part of the TypeScript bindings (spec 44).

use super::super::*;
use super::Out;

/// Before [`Crew`] and [`Bot`], which name them.
pub(super) fn decls(out: &mut Out) {
    out.decl::<BotShape>();
    out.decl::<Hat>();
    out.decl::<Glasses>();
    out.decl::<Wear>();
    out.decl::<BotsSetMascotParams>();
    out.decl::<CrewsSetWearParams>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::BOTS_SET_MASCOT,
        &out.name::<BotsSetMascotParams>(),
        &out.name::<Bot>(),
    );
    out.method(
        method::CREWS_SET_WEAR,
        &out.name::<CrewsSetWearParams>(),
        &out.name::<Crew>(),
    );
}
