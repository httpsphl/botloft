//! A repository on GitHub (spec 54.5): its address as the owner may paste
//! it, and whether anyone at all can see it.

use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use reqwest::redirect::Policy;
use reqwest::{Client, StatusCode};

const TIMEOUT: Duration = Duration::from_secs(15);
const REDIRECTS_MAX: usize = 3;
const WEB: &str = "https://github.com";

/// `owner/name`, and whether the owner reaches it over ssh.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Address {
    pub name: String,
    pub ssh: bool,
}

/// The address in what the owner pasted: the page of the repository, or
/// of something in it, a clone address or `owner/name`.
pub fn parse(text: &str) -> Option<Address> {
    let text = text.trim();
    let (path, ssh) = if let Some(path) = text
        .strip_prefix("git@github.com:")
        .or_else(|| text.strip_prefix("ssh://git@github.com/"))
    {
        (path, true)
    } else {
        let path = text
            .strip_prefix("https://")
            .map_or(text, |rest| rest.strip_prefix("www.").unwrap_or(rest));
        let path = path.strip_prefix("github.com/").or_else(|| {
            // With another site in front, it is no `owner/name`.
            (!text.contains("://") && text.matches('/').count() == 1).then_some(path)
        })?;
        (path, false)
    };
    let path = path.split(['?', '#']).next()?;
    let mut parts = path.split('/');
    let owner = parts.next()?;
    let repo = parts.next()?;
    let repo = repo.strip_suffix(".git").unwrap_or(repo);
    let fits = |text: &str, max: usize, more: &[char]| {
        (1..=max).contains(&text.len())
            && text
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || more.contains(&ch))
    };
    let good = fits(owner, 39, &['-'])
        && !owner.starts_with('-')
        && fits(repo, 100, &['-', '_', '.'])
        && !matches!(repo, "." | "..");
    good.then(|| Address {
        name: format!("{owner}/{repo}"),
        ssh,
    })
}

/// Whether someone with no account can see a repository.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Seen {
    /// Anyone can.
    ByAnyone,
    /// GitHub asks who is there, as it does for a private one and for one
    /// that does not exist.
    WithAccount,
    /// GitHub did not say.
    Unknown,
}

/// Where GitHub is: tests put a folder and a small server in its place.
#[derive(Default)]
pub struct Github {
    stand_in: Mutex<Option<(String, PathBuf)>>,
}

impl Github {
    /// For tests: `web` answers for the site, and `repos` holds the
    /// repositories, as `owner/name.git`.
    pub fn stand_in(&self, web: String, repos: PathBuf) {
        *self.stand_in.lock().unwrap_or_else(PoisonError::into_inner) = Some((web, repos));
    }

    fn place(&self) -> Option<(String, PathBuf)> {
        self.stand_in
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    /// What git is given to reach it.
    pub fn remote(&self, address: &Address) -> String {
        let name = &address.name;
        match self.place() {
            Some((_, repos)) => repos
                .join(format!("{name}.git"))
                .to_string_lossy()
                .into_owned(),
            None if address.ssh => format!("git@github.com:{name}.git"),
            None => format!("{WEB}/{name}.git"),
        }
    }

    /// Asks GitHub for the repository as git would, with no sign-in at all.
    pub async fn seen(&self, name: &str) -> Seen {
        let web = self.place().map_or_else(|| WEB.to_owned(), |(web, _)| web);
        let url = format!("{web}/{name}.git/info/refs?service=git-upload-pack");
        let client = Client::builder()
            .timeout(TIMEOUT)
            .redirect(Policy::limited(REDIRECTS_MAX))
            .user_agent(concat!("botloftd/", env!("CARGO_PKG_VERSION")))
            .build();
        let Ok(client) = client else {
            return Seen::Unknown;
        };
        match client.get(url).send().await.map(|answer| answer.status()) {
            Ok(StatusCode::OK) => Seen::ByAnyone,
            Ok(StatusCode::UNAUTHORIZED) => Seen::WithAccount,
            _ => Seen::Unknown,
        }
    }
}

/// The repository's page, for the owner.
pub fn page(name: &str) -> String {
    format!("{WEB}/{name}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_is_read_however_it_was_copied() {
        for text in [
            "ana/my-tasks",
            " https://github.com/ana/my-tasks ",
            "https://www.github.com/ana/my-tasks/",
            "github.com/ana/my-tasks",
            "https://github.com/ana/my-tasks.git",
            "https://github.com/ana/my-tasks/tree/main/files?tab=readme#top",
        ] {
            let address = parse(text).expect(text);
            assert_eq!(address.name, "ana/my-tasks", "{text}");
            assert!(!address.ssh, "{text}");
        }
        for text in [
            "git@github.com:ana/my-tasks.git",
            "ssh://git@github.com/ana/my-tasks",
        ] {
            let address = parse(text).expect(text);
            assert_eq!((address.name.as_str(), address.ssh), ("ana/my-tasks", true));
        }
    }

    #[test]
    fn anything_else_is_no_address() {
        for text in [
            "",
            "ana",
            "ana/",
            "/tasks",
            "ana/..",
            "-ana/tasks",
            "ana/ta sks",
            "https://gitlab.com/ana/tasks",
            "https://github.com.evil.example/ana/tasks",
            "https://github.com/ana",
            "http://github.com/ana/tasks",
            "--upload-pack=x/y",
            "ana/tasks/more",
        ] {
            assert_eq!(parse(text), None, "{text}");
        }
    }
}
