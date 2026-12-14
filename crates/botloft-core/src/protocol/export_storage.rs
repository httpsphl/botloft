//! The disk-space part of the TypeScript bindings.

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<StorageUsageParams>();
    out.decl::<DiskSpace>();
    out.decl::<StorageKind>();
    out.decl::<StoragePart>();
    out.decl::<AgentStorage>();
    out.decl::<LeftoverFolder>();
    out.decl::<StorageUsage>();
    out.decl::<StorageClean>();
    out.decl::<StorageCleanParams>();
    out.decl::<StorageCleaned>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::STORAGE_USAGE,
        &out.name::<StorageUsageParams>(),
        &out.name::<StorageUsage>(),
    );
    out.method(
        method::STORAGE_CLEAN,
        &out.name::<StorageCleanParams>(),
        &out.name::<StorageCleaned>(),
    );
}
