//! The cards part of the TypeScript bindings (spec 8.11).

use super::super::*;
use super::Out;

/// Before `ChatBody`, which holds `CardItem`.
pub(super) fn decls(out: &mut Out) {
    out.decl::<CardChartKind>();
    out.decl::<CardSeries>();
    out.decl::<CardButton>();
    out.decl::<CardFieldKind>();
    out.decl::<CardField>();
    out.decl::<DocumentKind>();
    out.decl::<CardDocument>();
    out.decl::<CalloutTone>();
    out.decl::<CardStat>();
    out.decl::<StepStatus>();
    out.decl::<CardStep>();
    out.decl::<CardCheck>();
    out.decl::<CardOption>();
    out.decl::<CardBlock>();
    out.decl::<CardAnswer>();
    out.decl::<CardItem>();
    out.decl::<ChatActParams>();
    out.decl::<DocumentPdfParams>();
    out.decl::<DocumentPdf>();
    out.decl::<DocumentsListParams>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::CHAT_ACT,
        &out.name::<ChatActParams>(),
        &out.name::<ChatItem>(),
    );
    out.method(
        method::DOCUMENTS_PDF,
        &out.name::<DocumentPdfParams>(),
        &out.name::<DocumentPdf>(),
    );
    out.method(
        method::DOCUMENTS_LIST,
        &out.name::<DocumentsListParams>(),
        &out.name::<Vec<ChatItem>>(),
    );
}
