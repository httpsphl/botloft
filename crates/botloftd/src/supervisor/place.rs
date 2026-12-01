//! Where an agent's box lets it be (spec 42.5): its crew's folders, the
//! folder the crew works in, and a home of its own.

use std::io;

use botloft_core::protocol::Crew;
use botloft_store::BotRecord;

use crate::agent::Agent;
use crate::platform::{self, Place};
use crate::state::Daemon;

pub(super) fn of(
    daemon: &Daemon,
    crew: &Crew,
    bot: &BotRecord,
    agent: &dyn Agent,
) -> io::Result<Place> {
    // Its crew's folder (its own and the others' of the crew, the shared
    // one) and the folder the crew works in, when the owner chose another.
    let work_folder = daemon.paths.work_folder(crew);
    let mut writable = vec![daemon.paths.crew_dir(&crew.slug)];
    if !writable
        .iter()
        .any(|folder| work_folder.starts_with(folder))
    {
        writable.push(work_folder);
    }
    if !platform::boxed() {
        return Ok(Place {
            writable,
            ..Place::default()
        });
    }
    // In a box, a home of its own: what another agent leaves in a home
    // (its conversations, a shell's start files) never reaches it.
    let home = daemon.paths.own_home(&bot.id);
    #[cfg(unix)]
    platform::make_own_home(&home)?;
    Ok(Place {
        writable,
        home: Some(home),
        logins: agent.login_files().iter().map(Into::into).collect(),
    })
}
