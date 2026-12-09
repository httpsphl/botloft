//! The handshake (spec 28.3): the phone says what its page can use and
//! whether its PIN is on, and hears this computer's version first.

mod common;

use botloft_core::protocol::{FromPhone, ToPhone};
use common::mobile::{connect_phone, setup, status_where};

fn hello(pin: bool) -> FromPhone {
    FromPhone::Hello {
        caps: vec!["something-new".into()],
        pin,
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn the_computer_answers_hello_before_the_list_the_phone_asks_next() {
    let (cloud, _t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;

    phone.send(&hello(false)).await;
    phone.send(&FromPhone::Sync).await;
    let first = phone.next().await;
    assert_eq!(
        first,
        ToPhone::Hello {
            version: env!("CARGO_PKG_VERSION").into(),
            // What this computer can do, whatever the phone named.
            caps: [
                "files",
                "tools",
                "todos",
                "stop",
                "reactions",
                "conversations",
                "control",
                "routines",
                "usage",
                "search",
                "powers",
                "create",
            ]
            .map(String::from)
            .to_vec(),
            powers: false,
        }
    );
    assert!(matches!(phone.next().await, ToPhone::Snapshot { .. }));
}

#[tokio::test(flavor = "multi_thread")]
async fn the_computer_shows_a_phone_with_its_pin_on_only_while_it_is_connected() {
    let (cloud, _t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    let pin = |status: &serde_json::Value| status["phones"][0]["pin"].as_bool();

    let status = status_where(&mut app, |status| status["phones"][0]["online"] == true).await;
    assert_eq!(pin(&status), Some(false), "a phone that said nothing");

    phone.send(&hello(true)).await;
    assert!(matches!(phone.next().await, ToPhone::Hello { .. }));
    status_where(&mut app, |status| pin(status) == Some(true)).await;

    phone.send(&hello(false)).await;
    status_where(&mut app, |status| pin(status) == Some(false)).await;
    phone.send(&hello(true)).await;
    status_where(&mut app, |status| pin(status) == Some(true)).await;

    // Gone and back: what it said went with it, until it says it again.
    phone.hang_up();
    status_where(&mut app, |status| status["phones"][0]["online"] == false).await;
    phone.connect().await;
    let status = status_where(&mut app, |status| status["phones"][0]["online"] == true).await;
    assert_eq!(pin(&status), Some(false));
}
