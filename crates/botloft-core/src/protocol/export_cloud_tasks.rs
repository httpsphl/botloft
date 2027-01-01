//! The cloud tasks part of the TypeScript bindings (spec 54.5).

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<TaskFolder>();
    out.decl::<TaskFolderState>();
    out.decl::<SetTaskFolderParams>();
    out.decl::<TaskFileKind>();
    out.decl::<TaskFile>();
    out.decl::<TaskProblemKind>();
    out.decl::<TaskProblem>();
    out.decl::<TaskCopyParams>();
    out.decl::<TaskCopyPreview>();
    out.decl::<TaskSendParams>();
    out.decl::<TaskSent>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::CLOUD_TASKS_FOLDER,
        &out.name::<BotIdParams>(),
        &out.name::<TaskFolderState>(),
    );
    out.method(
        method::CLOUD_TASKS_SET_FOLDER,
        &out.name::<SetTaskFolderParams>(),
        &out.name::<TaskFolderState>(),
    );
    out.method(
        method::CLOUD_TASKS_PREVIEW,
        &out.name::<TaskCopyParams>(),
        &out.name::<TaskCopyPreview>(),
    );
    out.method(
        method::CLOUD_TASKS_SEND,
        &out.name::<TaskSendParams>(),
        &out.name::<TaskSent>(),
    );
}
