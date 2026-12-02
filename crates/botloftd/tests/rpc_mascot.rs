//! An agent's toy over RPC (spec 44): the shape new bots get, the owner's
//! own pick, what a crew and a bot wear, and the crown kept for the chief.

mod common;

use common::TestDaemon;
use serde_json::{Value, json};

async fn new_bot(app: &mut common::Client, crew: &Value, name: &str) -> Value {
    app.call(
        "bots.create",
        json!({ "crewId": crew["id"], "name": name, "role": "", "instructions": "" }),
    )
    .await
    .expect("create bot")
}

#[tokio::test]
async fn a_new_bot_gets_the_shape_of_what_it_does() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Bakery" }))
        .await
        .expect("create crew");
    assert_eq!(
        crew["wear"],
        json!({ "hat": "none", "glasses": "none", "headphones": false })
    );
    for (name, role, shape) in [
        ("Ana", "Designer de interfaces", "flower"),
        ("Leo", "Programador backend", "square"),
        ("Bia", "Redatora do blog", "drop"),
        ("Bob", "helps with whatever comes", "flame"),
    ] {
        let bot = app
            .call(
                "bots.create",
                json!({ "crewId": crew["id"], "name": name, "role": role, "instructions": "" }),
            )
            .await
            .expect("create bot");
        assert_eq!(bot["shape"], shape, "{role}");
        assert_eq!(bot["wear"], Value::Null, "it wears the crew's");
    }

    // From the catalog, the sheet's kind of work counts, whatever the words.
    let reviewer = app
        .call(
            "catalog.add",
            json!({ "crewId": crew["id"], "templateId": "code-reviewer", "name": "Zé", "role": "Olha tudo" }),
        )
        .await
        .expect("add");
    assert_eq!(reviewer["shape"], "square");

    let chosen = app
        .call(
            "bots.create",
            json!({ "crewId": crew["id"], "name": "Ghost", "role": "", "instructions": "", "shape": "ghost" }),
        )
        .await
        .expect("create bot");
    assert_eq!(chosen["shape"], "ghost");
}

#[tokio::test]
async fn the_owner_picks_a_bot_s_shape_and_what_it_and_its_crew_wear() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let mut watcher = daemon.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Studio" }))
        .await
        .expect("create crew");
    watcher.notification("crew.changed").await;
    let bot = new_bot(&mut app, &crew, "Writer").await;
    watcher.notification("bot.changed").await;

    let beret = json!({ "hat": "beret", "glasses": "round", "headphones": false });
    let dressed = app
        .call(
            "bots.setMascot",
            json!({ "botId": bot["id"], "shape": "cloud", "wear": beret }),
        )
        .await
        .expect("set mascot");
    assert_eq!(dressed["shape"], "cloud");
    assert_eq!(dressed["wear"], beret);
    assert_eq!(watcher.notification("bot.changed").await, dressed);

    // Back to the crew's wear.
    let plain = app
        .call(
            "bots.setMascot",
            json!({ "botId": bot["id"], "shape": "cloud", "wear": null }),
        )
        .await
        .expect("set mascot");
    assert_eq!(plain["wear"], Value::Null);
    watcher.notification("bot.changed").await;

    let phones = json!({ "hat": "none", "glasses": "none", "headphones": true });
    let crew = app
        .call(
            "crews.setWear",
            json!({ "crewId": crew["id"], "wear": phones }),
        )
        .await
        .expect("set wear");
    assert_eq!(crew["wear"], phones);
    assert_eq!(watcher.notification("crew.changed").await, crew);
    let listed = app.call("crews.list", json!({})).await.expect("list");
    assert!(listed.to_string().contains("\"headphones\":true"));
}

#[tokio::test]
async fn the_crown_is_kept_for_the_chief() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Studio" }))
        .await
        .expect("create crew");
    let bot = new_bot(&mut app, &crew, "Writer").await;
    let crown = json!({ "hat": "crown", "glasses": "none", "headphones": false });
    app.call(
        "bots.setMascot",
        json!({ "botId": bot["id"], "shape": "star", "wear": crown }),
    )
    .await
    .expect_err("the chief's");
    app.call(
        "crews.setWear",
        json!({ "crewId": crew["id"], "wear": crown }),
    )
    .await
    .expect_err("the chief's");
    app.call(
        "bots.setMascot",
        json!({ "botId": bot["id"], "shape": "dragon", "wear": null }),
    )
    .await
    .expect_err("not a shape");
}
