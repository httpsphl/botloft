//! The crew order part of the TypeScript bindings (spec 15.1).

use std::fmt::Write as _;

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<CrewOrder>();
}

pub(super) fn methods(out: &mut Out) {
    let order = out.name::<CrewOrder>();
    out.method(method::CREWS_ORDER, "undefined", &order);
    out.method(method::CREWS_SET_ORDER, &order, &order);
}

pub(super) fn notifications(out: &mut Out) {
    let order = out.name::<CrewOrder>();
    let _ = writeln!(out.text, "  \"{}\": {order};", notification::CREWS_ORDERED);
}
