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
        icon: None,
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
        model_version: None,
        model_declined: None,
        model_in_use: None,
        effort: BotEffort::Default,
        effort_default: None,
        created_at,
        archived_at: None,
    }
}

#[test]
fn a_new_bot_gets_the_shape_of_its_role_and_the_maker_the_flame() {
    let studio = crew("studio", None);
    let maker = crew("maker", Some(MAKER_CREW));
    assert_eq!(
        shape_for(&studio, "Ana", "Designer de interfaces"),
        BotShape::Flower
    );
    assert_eq!(shape_for(&studio, "Bob", "whatever comes"), BotShape::Flame);
    assert_eq!(shape_for(&maker, "Maker", "Designer"), BotShape::Flame);
}

#[test]
fn bots_without_a_shape_get_their_role_s_at_start_and_a_given_one_stays() {
    let store = Store::open_in_memory().expect("store");
    let writers = crew("writers", None);
    let maker = crew("maker", Some(MAKER_CREW));
    store.insert_crew(&writers).expect("crew");
    store.insert_crew(&maker).expect("crew");
    let mut given = bot(&writers.id, "chief", 1);
    given.shape = Some(BotShape::Star);
    store.insert_bot(&given).expect("bot");
    let roles = [
        ("draft", "Redator de blog", BotShape::Drop),
        ("review", "Code Reviewer", BotShape::Square),
        ("notes", "helps with whatever comes", BotShape::Flame),
    ];
    let mut ids = Vec::new();
    for (at, (handle, role, _)) in roles.iter().enumerate() {
        let mut one = bot(&writers.id, handle, i64::try_from(at).unwrap_or(0) + 2);
        one.role = (*role).to_owned();
        ids.push(one.id.clone());
        store.insert_bot(&one).expect("bot");
    }
    let builder = bot(&maker.id, "maker", 1);
    store.insert_bot(&builder).expect("bot");

    assert_eq!(give_shapes(&store).expect("give"), 4);
    for (id, (_, role, shape)) in ids.iter().zip(roles) {
        assert_eq!(
            store.bot(id).expect("read").expect("bot").shape,
            Some(shape),
            "{role}"
        );
    }
    let read = |id| store.bot(id).expect("read").expect("bot").shape;
    assert_eq!(read(&given.id), Some(BotShape::Star), "a given shape stays");
    assert_eq!(read(&builder.id), Some(BotShape::Flame));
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
