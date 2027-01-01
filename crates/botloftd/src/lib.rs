//! `botloftd`: the Botloft daemon. It owns the database, runs the bots and
//! serves the app over JSON-RPC on 127.0.0.1. The binary in `main.rs` only
//! parses the command line and wires these modules together.

pub mod actions;
pub mod agent;
pub mod agent_keys;
pub mod approvals;
pub mod autobackup;
pub mod autostart;
pub mod background;
pub mod backup;
/// Sets up the agents' boxes (spec 42.5).
#[cfg(unix)]
pub mod boxes;
/// The agents' box's bridges (spec 42.5).
#[cfg(unix)]
pub mod bridge;
pub mod browser;
pub mod catalog;
pub mod changes;
pub mod chat;
pub mod chrome;
pub mod claude_models;
pub mod clock;
pub mod cloud;
pub mod cloud_tasks;
pub mod config;
pub mod connectors;
pub mod context;
pub mod courier;
pub mod desktop;
pub mod engine_checks;
pub mod engine_models;
pub mod engines_on;
pub mod failures;
pub mod gate;
pub mod history;
pub mod imports;
pub mod keep_awake;
mod kept;
pub mod limits;
pub mod local;
pub mod logging;
pub mod logins;
pub mod logo;
pub mod loops;
pub mod mascot;
pub mod mcp_secrets;
pub mod media;
pub mod memory;
pub mod memory_notes;
pub mod mobile;
pub mod pair;
pub mod paths;
pub mod plan_usage;
pub mod platform;
pub mod plugins;
pub mod routines;
pub mod rpc;
pub mod runtime;
pub mod screens;
pub mod seat;
pub mod secrets;
mod self_update;
pub mod server;
pub mod server_mode;
pub mod service;
pub mod settings;
pub mod skills;
pub mod start_failure;
pub mod state;
pub mod storage;
pub mod supervisor;
pub mod titles;
pub mod todos;
pub mod tools;
pub mod trash;
pub mod tunnel;
pub mod update;
pub mod versions;
pub mod workspace;
