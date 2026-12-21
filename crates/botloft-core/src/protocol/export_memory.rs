//! The memory notes part of the TypeScript bindings (spec 8.14).

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<NoteFrom>();
    out.decl::<NoteCame>();
    out.decl::<MemoryNote>();
    out.decl::<MemoryNotes>();
    out.decl::<MemoryForgetParams>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::MEMORY_NOTES,
        &out.name::<BotIdParams>(),
        &out.name::<MemoryNotes>(),
    );
    out.method(
        method::MEMORY_FORGET,
        &out.name::<MemoryForgetParams>(),
        &out.name::<MemoryNotes>(),
    );
}
