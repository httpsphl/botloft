//! The main assistant part of the TypeScript bindings (spec 49.1).

use std::fmt::Write as _;

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<MainAssistant>();
    out.decl::<MeetParams>();
}

pub(super) fn methods(out: &mut Out) {
    let main = out.name::<MainAssistant>();
    out.method(method::ASSISTANTS_MAIN, "undefined", &main);
    out.method(method::ASSISTANTS_SET_MAIN, &main, &main);
    let meet = out.name::<MeetParams>();
    let bot = out.name::<Bot>();
    out.method(method::ASSISTANTS_MEET, &meet, &bot);
}

pub(super) fn notifications(out: &mut Out) {
    let main = out.name::<MainAssistant>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {main};",
        notification::ASSISTANTS_MAIN_CHANGED
    );
}
