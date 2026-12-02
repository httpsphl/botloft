//! The crew logo part of the TypeScript bindings (spec 43).

use super::super::*;
use super::Out;

/// Before [`Crew`], which names them.
pub(super) fn decls(out: &mut Out) {
    out.decl::<LogoTone>();
    out.decl::<LogoBackground>();
    out.decl::<AgentColors>();
    out.decl::<CrewLogo>();
    out.decl::<LogoImage>();
    out.decl::<CrewIcon>();
    out.decl::<CrewsSetIconParams>();
    out.decl::<CrewsSetLogoParams>();
    out.decl::<CrewsSetLogoBackgroundParams>();
    out.decl::<CrewsPaintAgentsParams>();
    out.decl::<CrewsFindLogoParams>();
    out.decl::<LogoCandidate>();
    out.decl::<FoundLogos>();
}

pub(super) fn methods(out: &mut Out) {
    let crew = out.name::<Crew>();
    out.method(
        method::CREWS_SET_LOGO,
        &out.name::<CrewsSetLogoParams>(),
        &crew,
    );
    out.method(
        method::CREWS_SET_ICON,
        &out.name::<CrewsSetIconParams>(),
        &crew,
    );
    out.method(
        method::CREWS_LOGO,
        &out.name::<CrewIdParams>(),
        &format!("{} | null", out.name::<LogoImage>()),
    );
    out.method(
        method::CREWS_SET_LOGO_BACKGROUND,
        &out.name::<CrewsSetLogoBackgroundParams>(),
        &crew,
    );
    out.method(
        method::CREWS_FIND_LOGO,
        &out.name::<CrewsFindLogoParams>(),
        &out.name::<FoundLogos>(),
    );
    out.method(
        method::CREWS_PAINT_AGENTS,
        &out.name::<CrewsPaintAgentsParams>(),
        &format!("{}[]", out.name::<Bot>()),
    );
}
