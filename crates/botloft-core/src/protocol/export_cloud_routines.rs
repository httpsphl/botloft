//! Where a routine runs, in the TypeScript bindings (spec 54.6).

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<RoutinePlace>();
    out.decl::<CloudTaskState>();
    out.decl::<CloudProblem>();
    out.decl::<RoutineCloud>();
    out.decl::<CloudBlock>();
    out.decl::<CloudCheckParams>();
    out.decl::<CloudCheck>();
    out.decl::<RoutinesSetPlaceParams>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::ROUTINES_CLOUD_CHECK,
        &out.name::<CloudCheckParams>(),
        &out.name::<CloudCheck>(),
    );
    out.method(
        method::ROUTINES_SET_PLACE,
        &out.name::<RoutinesSetPlaceParams>(),
        &out.name::<Routine>(),
    );
}
