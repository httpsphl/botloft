//! `cloud.profile_set`, `cloud.photo_set`, `cloud.photo_clear` and
//! `cloud.photo` (spec 47.6): the account's name and picture, which the rail
//! and Settings show, kept on the server and copied here.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use botloft_core::protocol::{CloudPhoto, CloudPhotoParams, CloudProfile, CloudProfileParams};

use super::cloud::{fail, run, signed_in};
use super::{ApiError, ApiResult};
use crate::cloud::profile::{self, Profile};
use crate::cloud::{Me, Server};
use crate::state::{Daemon, Event};

fn tell(daemon: &Daemon, seen: &Profile) {
    daemon.emit(Event::CloudProfile(CloudProfile {
        name: seen.name.clone(),
        photo_at: seen.photo_at,
    }));
}

/// What the server said of the profile: the copy here follows it, and the
/// apps hear of a change.
pub(super) fn seen(daemon: &Daemon, server: &Server, token: &str, me: &Me) {
    let seen = Profile {
        name: me.name.clone(),
        photo_at: me.photo_at,
    };
    let changed = run(daemon
        .cloud
        .sync_profile(&daemon.paths.home, server, token, seen.clone()));
    if matches!(changed, Ok(true)) {
        tell(daemon, &seen);
    }
}

/// Asks the server again after a change made here.
fn refresh(daemon: &Daemon) -> ApiResult<()> {
    let (server, credentials) = signed_in(daemon)?;
    let me = run(server.me(&credentials.token, std::time::Duration::from_secs(30)))
        .map_err(|err| fail(daemon, err))?;
    seen(daemon, &server, &credentials.token, &me);
    Ok(())
}

/// The account's name, for the rail, while this computer is in the account.
pub(super) fn owner_name(daemon: &Daemon) -> Option<String> {
    daemon.cloud.credentials(&daemon.paths.secrets())?;
    profile::cached(&daemon.paths.home).name
}

/// `cloud.profile_set`
pub fn set_name(daemon: &Daemon, params: CloudProfileParams) -> ApiResult<()> {
    let (server, credentials) = signed_in(daemon)?;
    run(server.set_name(&credentials.token, params.name.trim()))
        .map_err(|err| fail(daemon, err))?;
    refresh(daemon)
}

/// `cloud.photo_set`: any picture, kept as a PNG of at most 256 px.
pub fn set_photo(daemon: &Daemon, params: CloudPhotoParams) -> ApiResult<()> {
    let bytes = STANDARD
        .decode(params.image.data.trim())
        .map_err(|_| ApiError::Rule {
            reason: "bad_photo",
            message: "the picture is not base64".to_owned(),
        })?;
    let pictures = crate::logo::normalize(&bytes).map_err(|err| ApiError::Rule {
        reason: "bad_photo",
        message: err.to_string(),
    })?;
    let (server, credentials) = signed_in(daemon)?;
    run(server.put_photo(&credentials.token, pictures.image)).map_err(|err| fail(daemon, err))?;
    refresh(daemon)
}

/// `cloud.photo_clear`
pub fn clear_photo(daemon: &Daemon) -> ApiResult<()> {
    let (server, credentials) = signed_in(daemon)?;
    run(server.delete_photo(&credentials.token)).map_err(|err| fail(daemon, err))?;
    refresh(daemon)
}

/// `cloud.photo`: the copy here, without asking the server.
pub fn photo(daemon: &Daemon) -> ApiResult<CloudPhoto> {
    let signed = daemon.cloud.credentials(&daemon.paths.secrets()).is_some();
    Ok(CloudPhoto {
        url: signed
            .then(|| profile::photo_url(&daemon.paths.home))
            .flatten(),
    })
}
