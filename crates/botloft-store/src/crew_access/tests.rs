use botloft_core::ids::CrewId;
use botloft_core::protocol::{Crew, LinkEnd};

use super::AccessKinds;
use crate::tests::Fixture;

const TALK: AccessKinds = AccessKinds {
    talk: true,
    read: false,
    edit: false,
};

fn crew_end(crew: &CrewId) -> LinkEnd {
    LinkEnd::Crew {
        crew_id: crew.clone(),
    }
}

fn bot_end(bot: &botloft_core::ids::BotId) -> LinkEnd {
    LinkEnd::Bot {
        bot_id: bot.clone(),
    }
}

/// A second crew, "Blog", next to the fixture's.
fn blog(fx: &Fixture) -> CrewId {
    let blog = CrewId::generate();
    fx.store
        .insert_crew(&Crew {
            id: blog.clone(),
            slug: "blog".into(),
            ..fx.crew.clone()
        })
        .expect("blog");
    blog
}

#[test]
fn access_is_kept_per_bot_and_reach_and_only_grows() {
    let fx = Fixture::new();
    let (scout, writer) = (&fx.bots[0].id, &fx.bots[1].id);
    let blog = blog(&fx);
    let me = bot_end(scout);
    fx.store
        .grant_crew_access(&me, &bot_end(writer), TALK, 10)
        .expect("bot");
    fx.store
        .grant_crew_access(&me, &crew_end(&blog), AccessKinds::default(), 20)
        .expect("crew");
    fx.store
        .grant_crew_access(&me, &crew_end(&blog), TALK, 30)
        .expect("crew again");
    let edit = AccessKinds {
        edit: true,
        ..AccessKinds::default()
    };
    fx.store
        .grant_crew_access(&me, &crew_end(&blog), edit, 40)
        .expect("and files");
    let access = fx.store.crew_access(scout).expect("list");
    assert_eq!(access.len(), 2);
    assert_eq!(access[0].to, bot_end(writer));
    assert_eq!(access[1].to, crew_end(&blog));
    assert!(access[1].kinds.talk && access[1].kinds.edit && !access[1].kinds.read);
    assert_eq!(access[1].created_at, 20);
    assert!(fx.store.crew_access(writer).expect("none").is_empty());

    let revoked = fx.store.revoke_crew_access(&access[0].id).expect("revoke");
    assert_eq!(revoked.as_ref(), Some(scout));
    assert!(
        fx.store
            .revoke_crew_access(&access[0].id)
            .expect("again")
            .is_none()
    );
    assert_eq!(fx.store.crew_access(scout).expect("list").len(), 1);
}

#[test]
fn a_link_allows_just_what_was_set_and_nothing_takes_it_away() {
    let fx = Fixture::new();
    let (scout, writer) = (&fx.bots[0].id, &fx.bots[1].id);
    let blog = blog(&fx);
    let (ops, to_blog) = (crew_end(&fx.crew.id), crew_end(&blog));
    let files = AccessKinds {
        talk: true,
        read: true,
        edit: true,
    };
    fx.store
        .set_crew_link(&ops, &to_blog, files, 10)
        .expect("link");
    // Less than before, and the time it was made stays.
    fx.store
        .set_crew_link(&ops, &to_blog, TALK, 20)
        .expect("less");
    // The other way round is a link of its own.
    fx.store
        .set_crew_link(&to_blog, &bot_end(writer), TALK, 30)
        .expect("back");
    let links = fx.store.crew_links().expect("links");
    assert_eq!(links.len(), 2);
    assert_eq!((&links[0].from, &links[0].to), (&ops, &to_blog));
    assert_eq!(links[0].kinds, TALK);
    assert_eq!(links[0].created_at, 10);
    assert_eq!(links[1].to, bot_end(writer));

    // A bot reaches through its crew's links, and the bot's details list
    // only its own.
    let through = fx
        .store
        .crew_access_through(scout, Some(&fx.crew.id))
        .expect("through");
    assert_eq!(through.len(), 1);
    assert_eq!(through[0].to, to_blog);
    assert!(fx.store.crew_access(scout).expect("own").is_empty());
    // A crew's link is not one bot's to give back.
    assert!(
        fx.store
            .revoke_crew_access(&links[0].id)
            .expect("revoke")
            .is_none()
    );

    fx.store
        .set_crew_link(&ops, &to_blog, AccessKinds::default(), 40)
        .expect("unlink");
    let left = fx.store.crew_links().expect("left");
    assert_eq!(left.len(), 1);
    assert_eq!(left[0].from, to_blog);
}

#[test]
fn deleting_a_crew_or_a_bot_takes_its_links_with_it() {
    let fx = Fixture::new();
    let writer = &fx.bots[1].id;
    let blog = blog(&fx);
    fx.store
        .set_crew_link(&crew_end(&blog), &crew_end(&fx.crew.id), TALK, 10)
        .expect("from blog");
    fx.store
        .set_crew_link(&bot_end(writer), &crew_end(&blog), TALK, 20)
        .expect("to blog");
    fx.store
        .set_crew_link(&crew_end(&blog), &bot_end(writer), TALK, 30)
        .expect("to the writer");
    assert!(fx.store.delete_bot(writer).expect("bot"));
    assert_eq!(fx.store.crew_links().expect("links").len(), 1);
    assert!(fx.store.delete_crew(&blog).expect("crew"));
    assert!(fx.store.crew_links().expect("links").is_empty());
}
