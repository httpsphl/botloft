//! `crews.setLogo`, `crews.logo`, `crews.setLogoBackground`, `crews.findLogo`
//! and `crews.setIcon` (spec 43).

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use botloft_core::ids::CrewId;
use botloft_core::now_ms;
use botloft_core::protocol::{
    Crew, CrewIdParams, CrewsFindLogoParams, CrewsSetIconParams, CrewsSetLogoBackgroundParams,
    CrewsSetLogoParams, FoundLogos, LogoCandidate, LogoImage,
};

use super::crews::{active, changed, find};
use super::{ApiError, ApiResult};
use crate::logo::find::FindError;
use crate::logo::{self, LogoError};
use crate::state::Daemon;

/// Gives the crew a logo, or removes it.
pub fn set_logo(daemon: &Daemon, params: CrewsSetLogoParams) -> ApiResult<Crew> {
    let pictures = match params.image {
        None => None,
        Some(image) => Some(pictures_of(&image.data)?),
    };
    set(daemon, &params.crew_id, pictures.as_ref())
}

/// Saves `pictures` as the crew's logo: from the owner, or from an agent
/// (spec 43.4). A logo takes the icon's place (43.8).
pub(crate) fn set(
    daemon: &Daemon,
    crew: &CrewId,
    pictures: Option<&botloft_store::LogoPictures>,
) -> ApiResult<Crew> {
    let store = daemon.store();
    let mut found = active(&store, crew)?;
    if pictures.is_some() && found.icon.take().is_some() {
        store.update_crew(&found)?;
    }
    store.set_crew_logo(crew, pictures, now_ms())?;
    let crew = find(&store, crew)?;
    Ok(changed(daemon, crew))
}

/// Gives the crew an icon in place of its initial, or back to the initial
/// (spec 43.8). An icon takes the logo's place: the crew shows one or the
/// other.
pub fn set_icon(daemon: &Daemon, params: CrewsSetIconParams) -> ApiResult<Crew> {
    let store = daemon.store();
    let mut crew = active(&store, &params.crew_id)?;
    if params.icon.is_some() && crew.logo.is_some() {
        store.set_crew_logo(&crew.id, None, now_ms())?;
    }
    crew.icon = params.icon;
    store.update_crew(&crew)?;
    let crew = find(&store, &crew.id)?;
    Ok(changed(daemon, crew))
}

/// The pictures Botloft keeps for base64 `data`, decoded and checked
/// before the store is touched: decoding a big picture takes a moment.
fn pictures_of(data: &str) -> ApiResult<botloft_store::LogoPictures> {
    // Base64 is a third longer than the bytes it carries.
    if data.len() > logo::INPUT_MAX_BYTES / 3 * 4 + 4 {
        return Err(refused(LogoError::TooBig));
    }
    let bytes = BASE64
        .decode(data.as_bytes())
        .map_err(|_| ApiError::validation("the logo is not valid base64"))?;
    logo::normalize(&bytes).map_err(refused)
}

/// A picture refused, with a reason the app words itself.
pub(crate) fn refused(error: LogoError) -> ApiError {
    let reason = match error {
        LogoError::TooBig => "logo_too_big",
        LogoError::Svg => "logo_svg",
        LogoError::NotAPicture => "logo_not_a_picture",
        LogoError::Empty => "logo_empty",
    };
    ApiError::Rule {
        reason,
        message: error.to_string(),
    }
}

/// The crew's logo as a PNG, `None` if it has none. Archived crews too:
/// Settings lists them with their logo.
pub fn logo(daemon: &Daemon, params: CrewIdParams) -> ApiResult<Option<LogoImage>> {
    let store = daemon.store();
    find(&store, &params.crew_id)?;
    Ok(store
        .crew_logo_image(&params.crew_id)?
        .map(|bytes| LogoImage {
            media_type: "image/png".to_owned(),
            data: BASE64.encode(bytes),
        }))
}

/// The background the owner chose for the logo, or back to the tone's.
pub fn set_logo_background(
    daemon: &Daemon,
    params: CrewsSetLogoBackgroundParams,
) -> ApiResult<Crew> {
    let store = daemon.store();
    let mut crew = active(&store, &params.crew_id)?;
    crew.logo_background = params.background;
    store.update_crew(&crew)?;
    Ok(changed(daemon, crew))
}

/// The pictures the website shows as its icon, for the owner to pick one
/// (spec 43.4). It waits for the network: the connection answers it aside.
pub fn find_logo(params: CrewsFindLogoParams) -> ApiResult<FoundLogos> {
    let found = tokio::runtime::Handle::current()
        .block_on(logo::find::find(&params.url))
        .map_err(|error| {
            let reason = match error {
                FindError::BadAddress => "logo_site_address",
                FindError::Unreachable => "logo_site_unreachable",
                FindError::Nothing => "logo_site_nothing",
            };
            ApiError::Rule {
                reason,
                message: error.to_string(),
            }
        })?;
    Ok(FoundLogos {
        candidates: found
            .into_iter()
            .map(|picture| LogoCandidate {
                media_type: picture.media_type,
                data: BASE64.encode(picture.bytes),
                width: picture.width,
                height: picture.height,
            })
            .collect(),
    })
}
