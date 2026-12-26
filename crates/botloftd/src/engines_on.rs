//! Which engines are on (spec 30.6): what `config.toml` says, and whether
//! one still matters although it is off.

use botloft_core::protocol::{AgentKind, EnginesOn};

use crate::config::Config;
use crate::service::maker;
use crate::state::Daemon;

/// The engines `config` switches on. Without `engines`, Claude Code and the
/// ones the older `experimental_agents` lists; a name this build does not
/// know is left out, and with none it knows there is still Claude Code.
pub fn from_config(config: &Config) -> EnginesOn {
    let known = |names: &[String], start: EnginesOn| {
        names
            .iter()
            .filter_map(|name| name.parse::<AgentKind>().ok())
            .fold(start, EnginesOn::with)
    };
    let listed = known(&config.engines, EnginesOn::NONE);
    if listed == EnginesOn::NONE {
        known(&config.experimental_agents, EnginesOn::default())
    } else {
        listed
    }
}

/// Whether `kind` is on, or off with an agent still on it. Any other is left
/// alone: Botloft does not run it, update it or read its plan.
pub fn wanted(daemon: &Daemon, kind: AgentKind) -> bool {
    daemon.supervisor.agent_enabled(kind) || has_agents(daemon, kind)
}

/// Whether some agent runs on `kind`. The Maker does not count: nobody chose
/// its engine. Takes the store lock.
pub fn has_agents(daemon: &Daemon, kind: AgentKind) -> bool {
    let store = daemon.store();
    let own: Vec<_> = store
        .crews(true)
        .unwrap_or_default()
        .into_iter()
        .filter(maker::is_maker_crew)
        .map(|crew| crew.id)
        .collect();
    store
        .bots(None, false)
        .unwrap_or_default()
        .iter()
        .any(|bot| bot.agent == kind && !own.contains(&bot.crew_id))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(text: &str) -> Vec<AgentKind> {
        from_config(&Config::parse(text).expect("config"))
            .kinds()
            .collect()
    }

    #[test]
    fn the_file_says_which_engines_are_on() {
        use AgentKind::{Agy, Claude, Codex};
        assert_eq!(read(""), [Claude], "a new Botloft");
        assert_eq!(read(r#"engines = ["agy"]"#), [Agy], "without Claude Code");
        assert_eq!(read(r#"engines = ["codex", "claude"]"#), [Claude, Codex]);
        // Written by a Botloft from before `engines`.
        assert_eq!(read(r#"experimental_agents = ["agy"]"#), [Claude, Agy]);
        // `engines` is the newer word.
        let both = "engines = [\"codex\"]\nexperimental_agents = [\"agy\"]\n";
        assert_eq!(read(both), [Codex]);
        assert_eq!(read(r#"engines = ["other"]"#), [Claude], "none it knows");
    }
}
