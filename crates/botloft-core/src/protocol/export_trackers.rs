//! The tracker part of the TypeScript bindings (spec 49.4).

use std::fmt::Write as _;

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<TrackerKind>();
    out.decl::<TrackerState>();
    out.decl::<UpdateLevel>();
    out.decl::<Tracker>();
    out.decl::<TrackerUpdate>();
    out.decl::<TrackersListParams>();
    out.decl::<TrackersSetStateParams>();
    out.decl::<TrackerIdParams>();
    out.decl::<TrackersUpdatesParams>();
}

pub(super) fn methods(out: &mut Out) {
    let tracker = out.name::<Tracker>();
    out.method(
        method::TRACKERS_LIST,
        &out.name::<TrackersListParams>(),
        &out.name::<Vec<Tracker>>(),
    );
    out.method(
        method::TRACKERS_SET_STATE,
        &out.name::<TrackersSetStateParams>(),
        &tracker,
    );
    out.method(
        method::TRACKERS_SEEN,
        &out.name::<TrackerIdParams>(),
        &tracker,
    );
    out.method(
        method::TRACKERS_ARCHIVE,
        &out.name::<TrackerIdParams>(),
        &tracker,
    );
    out.method(
        method::TRACKERS_UPDATES,
        &out.name::<TrackersUpdatesParams>(),
        &out.name::<Vec<TrackerUpdate>>(),
    );
}

pub(super) fn notifications(out: &mut Out) {
    let tracker = out.name::<Tracker>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {tracker};",
        notification::TRACKER_CHANGED
    );
}
