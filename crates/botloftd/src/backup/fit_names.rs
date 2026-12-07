//! Names a backup from another system brings and Windows refuses (spec
//! 14.2): a Mac or Linux file may have `:` or `?` in its name, end in a dot
//! or a space, or be called `con`. Each such part of a path gets a name
//! Windows takes; elsewhere names stay as they are.

use std::path::{Component, Path, PathBuf};

/// Characters Windows refuses in a name.
const REFUSED: &[char] = &['<', '>', ':', '"', '|', '?', '*', '\\'];
/// Names Windows keeps for devices, with or without an extension.
const DEVICES: &[&str] = &[
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8",
    "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

/// `name` as Windows takes it: refused characters become `_`, dots and
/// spaces at the end go, a device name gets `_` in front.
pub fn fit_name(name: &str) -> String {
    let mut fitted: String = name
        .chars()
        .map(|ch| {
            if REFUSED.contains(&ch) || ch.is_control() {
                '_'
            } else {
                ch
            }
        })
        .collect();
    let kept = fitted.trim_end_matches(['.', ' ']).len();
    fitted.truncate(kept);
    if fitted.is_empty() {
        return "_".to_owned();
    }
    let stem = fitted.split('.').next().unwrap_or_default();
    if DEVICES.contains(&stem.trim_end().to_ascii_lowercase().as_str()) {
        fitted.insert(0, '_');
    }
    fitted
}

/// `relative` with every part fitted on Windows; as it is elsewhere.
pub fn fit_path(relative: &Path) -> PathBuf {
    if !cfg!(windows) {
        return relative.to_path_buf();
    }
    relative
        .components()
        .map(|part| match part {
            Component::Normal(name) => PathBuf::from(fit_name(&name.to_string_lossy())),
            other => PathBuf::from(other.as_os_str()),
        })
        .collect()
}

/// An attachment's stored path (forward slashes, under the agent's folder)
/// as `fit_path` left its file, when that changed it.
pub fn fit_stored(path: &str) -> Option<String> {
    if !cfg!(windows) {
        return None;
    }
    let fitted: Vec<String> = path.split('/').map(fit_name).collect();
    let fitted = fitted.join("/");
    (fitted != path).then_some(fitted)
}

#[cfg(test)]
mod tests {
    use super::fit_name;

    #[test]
    fn names_windows_refuses_get_ones_it_takes() {
        assert_eq!(fit_name("notas 10:30.md"), "notas 10_30.md");
        assert_eq!(fit_name("resumo?.md"), "resumo_.md");
        assert_eq!(fit_name("a<b>c|d*e\"f"), "a_b_c_d_e_f");
        assert_eq!(fit_name("Rascunho final."), "Rascunho final");
        assert_eq!(fit_name("trailing space "), "trailing space");
        assert_eq!(fit_name("..."), "_");
        assert_eq!(fit_name("con.md"), "_con.md");
        assert_eq!(fit_name("LPT1"), "_LPT1");
        assert_eq!(fit_name("tab\there"), "tab_here");
    }

    #[test]
    fn names_windows_takes_stay() {
        for name in [
            "Relatório final.pdf",
            "console.md",
            "com10.txt",
            ".gitignore",
            "a.b.c",
        ] {
            assert_eq!(fit_name(name), name);
        }
    }
}
