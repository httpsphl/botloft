//! The other-crew access part of the TypeScript bindings (spec 10.4): a
//! bot's own, and the links of the Connections page.

use std::fmt::Write as _;

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<CrewAccess>();
    out.decl::<CrewAccessListParams>();
    out.decl::<CrewAccessIdParams>();
    out.decl::<LinkEnd>();
    out.decl::<CrewLink>();
    out.decl::<LinksSetParams>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::CREW_ACCESS_LIST,
        &out.name::<CrewAccessListParams>(),
        &out.name::<Vec<CrewAccess>>(),
    );
    out.method(
        method::CREW_ACCESS_REVOKE,
        &out.name::<CrewAccessIdParams>(),
        &out.name::<Vec<CrewAccess>>(),
    );
    let links = out.name::<Vec<CrewLink>>();
    out.method(method::LINKS_LIST, "undefined", &links);
    out.method(method::LINKS_SET, &out.name::<LinksSetParams>(), &links);
}

pub(super) fn notifications(out: &mut Out) {
    let links = out.name::<Vec<CrewLink>>();
    let _ = writeln!(out.text, "  \"{}\": {links};", notification::LINKS_CHANGED);
}
