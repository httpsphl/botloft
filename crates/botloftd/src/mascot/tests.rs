use std::collections::HashSet;

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{
    AgentKind, BotEffort, BotModel, BotShape, Crew, Glasses, Hat, MAKER_CREW, PermissionMode, Wear,
};
use botloft_store::{BotRecord, Store};

use super::*;

fn crew(slug: &str, system: Option<&str>) -> Crew {
    Crew {
        id: CrewId::generate(),
        name: slug.to_owned(),
        slug: slug.to_owned(),
        work_folder: String::new(),
        work_folder_chosen: false,
        lead_bot_id: None,
        paused: false,
        auto_mode: false,
        color: None,
        logo: None,
        logo_background: None,
        wear: Wear::default(),
        system: system.map(str::to_owned),
        created_at: 0,
        archived_at: None,
    }
}

fn bot(crew: &CrewId, handle: &str, created_at: i64) -> BotRecord {
    BotRecord {
        id: BotId::generate(),
        crew_id: crew.clone(),
        name: handle.to_owned(),
        handle: handle.to_owned(),
        slug: handle.to_owned(),
        role: String::new(),
        instructions: String::new(),
        color: "#FF7A59".to_owned(),
        shape: None,
        wear: None,
        paused: false,
        permission_mode: PermissionMode::Default,
        agent: AgentKind::Claude,
        agent_model: None,
        allowed_commands: Vec::new(),
        plan_first: false,
        model: BotModel::Default,
        model_in_use: None,
        effort: BotEffort::Default,
        effort_default: None,
        created_at,
        archived_at: None,
    }
}

#[test]
fn a_crew_gets_a_shape_it_does_not_use_yet() {
    let mut taken = Vec::new();
    for _ in 0..BotShape::ALL.len() {
        let shape = pick_shape(&BotId::generate(), &taken);
        assert!(!taken.contains(&shape), "{shape} came twice");
        taken.push(shape);
    }
    // Once every shape is used, any comes again.
    let again = pick_shape(&BotId::generate(), &taken);
    assert!(BotShape::ALL.contains(&again));
}

#[test]
fn the_same_bot_always_gets_the_same_shape() {
    let id = BotId::generate();
    let taken = [BotShape::Flame, BotShape::Cloud];
    assert_eq!(pick_shape(&id, &taken), pick_shape(&id, &taken));
}

#[test]
fn new_bots_spread_over_the_shapes() {
    let shapes: HashSet<BotShape> = (0..60)
        .map(|_| pick_shape(&BotId::generate(), &[]))
        .collect();
    assert!(shapes.len() > 6, "only {shapes:?}");
}

#[test]
fn bots_from_before_get_shapes_crew_by_crew_and_the_maker_keeps_the_flame() {
    let store = Store::open_in_memory().expect("store");
    let writers = crew("writers", None);
    let maker = crew("maker", Some(MAKER_CREW));
    store.insert_crew(&writers).expect("crew");
    store.insert_crew(&maker).expect("crew");
    let mut chosen = bot(&writers.id, "chief", 1);
    chosen.shape = Some(BotShape::Star);
    store.insert_bot(&chosen).expect("bot");
    for (at, handle) in ["draft", "review", "notes"].into_iter().enumerate() {
        store
            .insert_bot(&bot(
                &writers.id,
                handle,
                i64::try_from(at).unwrap_or(0) + 2,
            ))
            .expect("bot");
    }
    let builder = bot(&maker.id, "maker", 1);
    store.insert_bot(&builder).expect("bot");

    assert_eq!(give_shapes(&store).expect("give"), 4);
    let shapes: Vec<BotShape> = store
        .bots(Some(&writers.id), false)
        .expect("bots")
        .into_iter()
        .map(|bot| bot.shape.expect("a shape"))
        .collect();
    assert_eq!(shapes[0], BotShape::Star, "a chosen shape stays");
    assert_eq!(shapes.iter().collect::<HashSet<_>>().len(), 4, "{shapes:?}");
    let builder = store.bot(&builder.id).expect("read").expect("bot");
    assert_eq!(builder.shape, Some(BotShape::Flame));
    // Nothing left to give the next time.
    assert_eq!(give_shapes(&store).expect("give"), 0);
}

#[test]
fn the_crown_is_kept_for_the_chief() {
    let crowned = Wear {
        hat: Hat::Crown,
        glasses: Glasses::None,
        headphones: false,
    };
    assert!(!crown_free(&crowned));
    assert!(crown_free(&Wear {
        hat: Hat::Party,
        ..crowned
    }));
}
