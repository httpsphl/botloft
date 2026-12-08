//! Files from the computer to the phone (spec 28.14): the phone asks for a
//! file of a conversation; a picture's small version comes in the answer,
//! and the file itself waits on the server, sealed for that phone.

mod common;

use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit};
use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD as B64};
use botloft_core::protocol::{
    FromPhone, PhoneChatFile, PhoneFile, PhoneFileRef, PhoneItem, ToPhone,
};
use common::bots::ready_bot;
use common::cloud_server::CloudServer;
use common::mobile::{Phone, connect_phone, setup};
use common::stream;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

fn bot_id(bot: &Value) -> botloft_core::ids::BotId {
    bot["id"].as_str().expect("id").parse().expect("bot id")
}

async fn hello(phone: &mut Phone, caps: &[&str]) {
    phone
        .send(&FromPhone::Hello {
            caps: caps.iter().map(|cap| (*cap).to_owned()).collect(),
            pin: false,
        })
        .await;
    loop {
        if let ToPhone::Hello { caps, .. } = phone.next().await {
            assert!(caps.contains(&"files".to_owned()));
            return;
        }
    }
}

/// The newest page of the bot's chat, as the phone sees it.
async fn page(phone: &mut Phone, bot: &Value, req: u32) -> Vec<PhoneItem> {
    phone
        .send(&FromPhone::History {
            req,
            bot_id: bot_id(bot),
            before: None,
            until: None,
            conversation_id: None,
        })
        .await;
    let mut items = Vec::new();
    loop {
        if let ToPhone::History {
            req: answered,
            items: part,
            done,
            ..
        } = phone.next().await
            && answered == req
        {
            items.extend(part);
            if done {
                return items;
            }
        }
    }
}

/// Asks for `file`; gives back the answer.
async fn get(phone: &mut Phone, req: u32, file: &PhoneFileRef, thumb: bool) -> ToPhone {
    phone
        .send(&FromPhone::FileGet {
            req,
            file: file.clone(),
            thumb: thumb.then_some(true),
        })
        .await;
    loop {
        let message = phone.next().await;
        if matches!(message, ToPhone::File { req: answered, .. } if answered == req) {
            return message;
        }
    }
}

/// Takes the file from the server as the phone's page does: checked,
/// opened with its key, and removed.
async fn take(cloud: &CloudServer, phone: &Phone, file: &PhoneFile) -> Vec<u8> {
    let http = reqwest::Client::new();
    let url = format!("{}/v1/files/{}", cloud.url, file.id);
    let response = http
        .get(&url)
        .bearer_auth(&phone.token)
        .send()
        .await
        .expect("get");
    assert_eq!(response.status(), 200);
    let hash = response.headers()["x-botloft-sha256"]
        .to_str()
        .expect("hash")
        .to_owned();
    let sealed = response.bytes().await.expect("bytes");
    assert_eq!(hash, hex::encode(Sha256::digest(&sealed)));
    let key = B64.decode(&file.key).expect("key");
    let plain = Aes256Gcm::new_from_slice(&key)
        .expect("cipher")
        .decrypt(
            &[0u8; 12].into(),
            Payload {
                msg: &sealed,
                aad: b"botloft-file-down-1",
            },
        )
        .expect("it opens");
    let gone = http
        .delete(&url)
        .bearer_auth(&phone.token)
        .send()
        .await
        .expect("delete");
    assert_eq!(gone.status(), 204);
    plain
}

fn png() -> Vec<u8> {
    let picture = image::RgbaImage::from_pixel(640, 480, image::Rgba([30, 120, 200, 255]));
    let mut bytes = std::io::Cursor::new(Vec::new());
    picture
        .write_to(&mut bytes, image::ImageFormat::Png)
        .expect("png");
    bytes.into_inner()
}

#[tokio::test(flavor = "multi_thread")]
async fn a_file_the_owner_sent_comes_down_sealed_for_the_phone() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, &["files"]).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, _) = ready_bot(&t, &mut app, &crew, "Lead").await;
    drop(process);
    let plain = b"total: 42.00";
    let upload =
        json!({ "name": "receipt.txt", "mediaType": "text/plain", "data": STANDARD.encode(plain) });
    let message = json!({ "botId": bot["id"], "body": "Here", "attachments": [upload] });
    app.call("messages.send", message).await.expect("send");

    let items = page(&mut phone, &bot, 1).await;
    let Some(PhoneItem::You {
        attachments: Some(attachments),
        files,
        ..
    }) = items
        .into_iter()
        .find(|item| matches!(item, PhoneItem::You { .. }))
    else {
        panic!("the owner's message with its file");
    };
    assert_eq!(files, Some(vec!["receipt.txt".to_owned()]));
    let [
        PhoneChatFile {
            file: sent,
            name,
            size,
            ..
        },
    ] = attachments.as_slice()
    else {
        panic!("one file");
    };
    assert_eq!((name.as_str(), *size), ("receipt.txt", plain.len() as u64));

    let ToPhone::File {
        ok: true,
        file: Some(file),
        ..
    } = get(&mut phone, 2, sent, false).await
    else {
        panic!("the file");
    };
    assert_eq!(file.name, "receipt.txt");
    assert_eq!(file.media_type, "text/plain");
    assert_eq!(take(&cloud, &phone, &file).await, plain);

    // Not a picture: no small version.
    let ToPhone::File { ok, reason, .. } = get(&mut phone, 3, sent, true).await else {
        unreachable!()
    };
    assert!(!ok);
    assert_eq!(reason.as_deref(), Some("no_thumb"));
}

#[tokio::test(flavor = "multi_thread")]
async fn a_shared_picture_comes_small_and_whole_only_to_a_phone_that_can() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, &["files"]).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, mut mcp) = ready_bot(&t, &mut app, &crew, "Lead").await;
    let workspace = std::path::PathBuf::from(bot["workspace"].as_str().expect("workspace"));
    let picture = png();
    std::fs::write(workspace.join("chart.png"), &picture).expect("write");

    // The bot shares the picture in a turn of its chat.
    let ask = json!({ "botId": bot["id"], "body": "The chart, please" });
    app.call("messages.send", ask).await.expect("send");
    let lines = process.wait_lines(1).await;
    let shared = mcp
        .tool("share_file", json!({ "files": ["chart.png"] }))
        .await
        .expect("shared");
    process.emit(stream::init("session-1")).await;
    process.emit(stream::replay(&lines[0])).await;
    let call = json!({ "files": ["chart.png"] });
    process
        .emit(stream::tool_use(
            "toolu_1",
            "mcp__botloft__share_file",
            call,
        ))
        .await;
    process
        .emit(stream::tool_result("toolu_1", &shared.to_string(), false))
        .await;
    process.emit(stream::text("Here it is.")).await;
    process.emit(stream::result(false)).await;

    let mut req = 10;
    let files = loop {
        req += 1;
        let found = page(&mut phone, &bot, req)
            .await
            .into_iter()
            .find_map(|item| match item {
                PhoneItem::Files { files, .. } => Some(files),
                _ => None,
            });
        if let Some(files) = found {
            break files;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        assert!(req < 200, "the shared file never reached the phone");
    };
    let [chart] = files.as_slice() else {
        panic!("one file");
    };
    assert_eq!(chart.name, "chart.png");
    assert_eq!(chart.media_type, "image/png");
    assert!(matches!(&chart.file, PhoneFileRef::BotFile { bot_id: id, .. } if *id == bot_id(&bot)));

    let ToPhone::File {
        ok: true,
        thumb: Some(thumb),
        file: None,
        ..
    } = get(&mut phone, 1, &chart.file, true).await
    else {
        panic!("a small picture");
    };
    assert!(thumb.starts_with("data:image/jpeg;base64,"));
    let ToPhone::File {
        ok: true,
        file: Some(file),
        ..
    } = get(&mut phone, 2, &chart.file, false).await
    else {
        panic!("the file");
    };
    assert_eq!(take(&cloud, &phone, &file).await, picture);

    // Nothing of the computer's outside the agent's folders comes down.
    let elsewhere = tempfile::tempdir().expect("tempdir");
    let private = elsewhere.path().join("private.png");
    std::fs::write(&private, &picture).expect("write");
    let outside = PhoneFileRef::BotFile {
        bot_id: bot_id(&bot),
        path: private.to_string_lossy().into_owned(),
    };
    let ToPhone::File { ok, reason, .. } = get(&mut phone, 3, &outside, false).await else {
        unreachable!()
    };
    assert!(!ok);
    assert_eq!(reason.as_deref(), Some("not_found"));

    // A page that cannot open files gets the tool line, with the names.
    hello(&mut phone, &[]).await;
    let items = page(&mut phone, &bot, 500).await;
    assert!(
        !items
            .iter()
            .any(|item| matches!(item, PhoneItem::Files { .. }))
    );
    assert!(
        items
            .iter()
            .any(|item| matches!(item, PhoneItem::Tool { summary, .. } if summary == "chart.png"))
    );
}
