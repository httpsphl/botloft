use super::*;

#[test]
fn a_crew_reach_covers_its_bots_and_a_bot_reach_only_that_bot() {
    let (crew, other) = (CrewId::generate(), CrewId::generate());
    let (writer, editor) = (BotId::generate(), BotId::generate());
    let talk = AccessKinds {
        talk: true,
        ..AccessKinds::default()
    };
    let whole = Reach {
        to: LinkEnd::Crew {
            crew_id: crew.clone(),
        },
        kinds: talk,
    };
    assert!(whole.covers(&crew, Some(&writer), Need::Talk));
    assert!(whole.covers(&crew, None, Need::Talk));
    assert!(!whole.covers(&other, Some(&writer), Need::Talk));
    assert!(!whole.covers(&crew, Some(&writer), Need::Read));
    let one = Reach {
        to: LinkEnd::Bot {
            bot_id: writer.clone(),
        },
        kinds: AccessKinds {
            edit: true,
            ..AccessKinds::default()
        },
    };
    assert!(one.covers(&crew, Some(&writer), Need::Read));
    assert!(one.covers(&crew, Some(&writer), Need::Edit));
    // The bot is reached wherever it is.
    assert!(one.covers(&other, Some(&writer), Need::Edit));
    assert!(!one.covers(&crew, Some(&writer), Need::Talk));
    assert!(!one.covers(&crew, Some(&editor), Need::Read));
    assert!(!one.covers(&crew, None, Need::Read));
}

#[test]
fn access_for_the_turn_goes_when_it_ends() {
    let access = TurnAccess::default();
    let (bot, crew) = (BotId::generate(), CrewId::generate());
    let reach = |talk, read| Reach {
        to: LinkEnd::Crew {
            crew_id: crew.clone(),
        },
        kinds: AccessKinds {
            talk,
            read,
            edit: false,
        },
    };
    access.allow(&bot, reach(true, false));
    access.allow(&bot, reach(false, true));
    assert!(access.covers(&bot, &crew, None, Need::Talk));
    assert!(access.covers(&bot, &crew, None, Need::Read));
    assert!(!access.covers(&bot, &crew, None, Need::Edit));
    assert!(!access.covers(&BotId::generate(), &crew, None, Need::Talk));
    access.end_turn(&bot);
    assert!(!access.covers(&bot, &crew, None, Need::Talk));
}
