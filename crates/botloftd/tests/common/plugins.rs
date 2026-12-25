//! The plugins of an owner's Claude Code, for tests.

use std::path::{Path, PathBuf};

use serde_json::json;

pub fn write(dir: &Path, path: &str, text: &str) {
    let path = dir.join(path);
    std::fs::create_dir_all(path.parent().expect("parent")).expect("dir");
    std::fs::write(path, text).expect("write");
}

/// The owner's `.claude` folder: two plugins installed from a marketplace,
/// one of them turned off, and one from claude.ai. Answers where the
/// installed one that is on lives.
pub fn owner_plugins(claude: &Path) -> PathBuf {
    let cache = claude.join("plugins/cache/market");
    let vercel = cache.join("vercel/1.0.0");
    let manifest =
        json!({ "name": "vercel", "version": "1.0.0", "description": "Ships web apps." });
    write(&vercel, ".claude-plugin/plugin.json", &manifest.to_string());
    write(
        &vercel,
        "skills/deploy/SKILL.md",
        "---\ndescription: Deploys.\n---\nRead ${CLAUDE_PLUGIN_ROOT}/refs/steps.md\n",
    );
    write(&vercel, "refs/steps.md", "1. Build.\n");
    write(
        &vercel,
        "hooks/hooks.json",
        r#"{"hooks":{"SessionStart":[]}}"#,
    );
    write(
        &vercel,
        ".mcp.json",
        r#"{"mcpServers":{"vercel":{"type":"http"}}}"#,
    );
    let off = cache.join("off/1.0.0");
    write(&off, ".claude-plugin/plugin.json", r#"{"name":"off"}"#);
    let install = |dir: &Path| json!([{ "scope": "user", "installPath": dir }]);
    let record = json!({ "version": 2, "plugins": {
        "vercel@market": install(&vercel), "off@market": install(&off),
    }});
    write(
        claude,
        "plugins/installed_plugins.json",
        &record.to_string(),
    );
    let settings = json!({ "enabledPlugins": { "vercel@market": true, "off@market": false } });
    write(claude, "settings.json", &settings.to_string());
    let account = claude.join("plugins/synced/account-1");
    write(
        &account.join("data~g2"),
        ".claude-plugin/plugin.json",
        r#"{"name":"data"}"#,
    );
    write(&account.join("data~g2"), "skills/sql/SKILL.md", "SQL.\n");
    write(
        &account,
        "manifest.json",
        r#"{"plugins":[{"name":"data","generation":2}]}"#,
    );
    vercel
}
