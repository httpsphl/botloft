//! The TypeScript bindings of what spans every crew: the home's (spec 15.1),
//! `cards.list` and `activity.today`, and the library's (spec 51).

use super::super::*;
use super::Out;

/// After the mobile cards, which `Cards` holds.
pub(super) fn decls(out: &mut Out) {
    out.decl::<KeyCard>();
    out.decl::<Cards>();
    out.decl::<ActivityTodayParams>();
    out.decl::<BusyBot>();
    out.decl::<DayActivity>();
    out.decl::<LibraryFile>();
    out.decl::<Library>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(method::CARDS_LIST, "undefined", &out.name::<Cards>());
    out.method(
        method::ACTIVITY_TODAY,
        &out.name::<ActivityTodayParams>(),
        &out.name::<DayActivity>(),
    );
    out.method(method::LIBRARY_LIST, "undefined", &out.name::<Library>());
}
