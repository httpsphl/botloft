//! The news part of the TypeScript bindings (spec 49.5).

use std::fmt::Write as _;

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<PostSource>();
    out.decl::<PostAct>();
    out.decl::<PostAction>();
    out.decl::<Post>();
    out.decl::<NewsFeed>();
    out.decl::<PostsListParams>();
    out.decl::<PostsActParams>();
    out.decl::<PostsReadResult>();
    out.decl::<PostsStartFeedParams>();
}

pub(super) fn methods(out: &mut Out) {
    let post = out.name::<Post>();
    let feed = out.name::<NewsFeed>();
    let bot = out.name::<BotIdParams>();
    out.method(
        method::POSTS_LIST,
        &out.name::<PostsListParams>(),
        &out.name::<Vec<Post>>(),
    );
    out.method(method::POSTS_ACT, &out.name::<PostsActParams>(), &post);
    out.method(method::POSTS_READ, &bot, &out.name::<PostsReadResult>());
    out.method(method::POSTS_FEED, &bot, &feed);
    out.method(
        method::POSTS_START_FEED,
        &out.name::<PostsStartFeedParams>(),
        &feed,
    );
}

pub(super) fn notifications(out: &mut Out) {
    let post = out.name::<Post>();
    let _ = writeln!(out.text, "  \"{}\": {post};", notification::POST_CHANGED);
}
