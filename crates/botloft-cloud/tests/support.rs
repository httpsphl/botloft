//! Reports and messages to who answers (spec 52.6): one mail to the address in
//! `[support]`, the account's e-mail to reply to, and nothing kept.

mod common;

use axum::http::{StatusCode, header};
use botloft_cloud::{Mail, Support};
use common::{Server, server, server_with};
use serde_json::{Value, json};

const SUPPORT: &str = "support@example.org";
const ANA: &str = "ana@exemplo.com";

fn supported() -> Server {
    server_with(|config| {
        config.support = Some(Support {
            to: SUPPORT.to_owned(),
        });
    })
}

/// The mails that went to who answers, not the sign-in ones.
fn reports(s: &Server) -> Vec<Mail> {
    s.outbox
        .sent()
        .into_iter()
        .filter(|mail| mail.to == SUPPORT)
        .collect()
}

async fn report(s: &Server, token: &str, body: Value) -> common::Reply {
    s.call("POST", "/v1/support", Some(token), Some(body)).await
}

fn problem(note: &str) -> Value {
    json!({ "kind": "problem", "text": note, "details": "Botloft 1.2.3\nwindows", "locale": "pt-BR" })
}

#[tokio::test]
async fn it_needs_a_computer_of_an_account() {
    let s = supported();
    let none = s
        .call("POST", "/v1/support", None, Some(problem("x")))
        .await;
    assert_eq!(none.status, StatusCode::UNAUTHORIZED);
    let wrong = report(&s, "not-a-token", problem("x")).await;
    assert_eq!(wrong.status, StatusCode::UNAUTHORIZED);

    let computer = s.sign_in(ANA, "1.1.1.1").await;
    let phone = s.pair(&computer, 1).await;
    let refused = report(&s, &phone.token, problem("x")).await;
    assert_eq!(refused.status, StatusCode::FORBIDDEN);
    assert_eq!(refused.json()["reason"], "wrong_device");
    assert!(reports(&s).is_empty());
}

#[tokio::test]
async fn a_report_sends_one_mail_to_who_answers() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let reply = report(&s, &token, problem("The list went blank")).await;
    assert_eq!(reply.status, StatusCode::ACCEPTED, "{}", reply.body);

    let sent = reports(&s);
    assert_eq!(sent.len(), 1);
    let mail = &sent[0];
    assert_eq!(mail.reply_to.as_deref(), Some(ANA));
    assert_eq!(mail.subject, format!("[Botloft] Problem report - {ANA}"));
    assert!(mail.body.contains(&format!("Account: {ANA}")));
    assert!(mail.body.contains("Language: pt-BR"));
    assert!(mail.body.contains("The list went blank"));
    assert!(mail.body.contains("Botloft 1.2.3\nwindows"));
    assert!(mail.html.contains("<pre"));
    assert!(mail.html.contains("The list went blank"));
}

#[tokio::test]
async fn a_message_has_its_own_subject_and_may_leave_the_details_out() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let body = json!({ "kind": "message", "text": "How do I move an agent?", "locale": "en" });
    let reply = report(&s, &token, body).await;
    assert_eq!(reply.status, StatusCode::ACCEPTED, "{}", reply.body);
    let mail = &reports(&s)[0];
    assert_eq!(mail.subject, format!("[Botloft] Message - {ANA}"));
    assert!(mail.body.contains("How do I move an agent?"));
    assert!(mail.body.contains("Details:\n(none)"));
    assert_eq!(mail.reply_to.as_deref(), Some(ANA));
}

#[tokio::test]
async fn a_problem_may_have_details_and_no_note() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let body = json!({ "kind": "problem", "text": "", "details": "TypeError: x", "locale": "es" });
    let reply = report(&s, &token, body).await;
    assert_eq!(reply.status, StatusCode::ACCEPTED, "{}", reply.body);
    assert!(reports(&s)[0].body.contains("Note:\n(none)"));
}

#[tokio::test]
async fn an_empty_report_is_refused_before_it_costs_anything() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let bad = [
        json!({ "kind": "message", "text": "", "details": "TypeError", "locale": "en" }),
        json!({ "kind": "message", "text": " \n\t ", "locale": "en" }),
        json!({ "kind": "problem", "text": "  ", "details": "\r\n", "locale": "en" }),
        json!({ "kind": "complaint", "text": "x", "locale": "en" }),
        json!({ "text": "x" }),
    ];
    for body in bad {
        let reply = report(&s, &token, body.clone()).await;
        assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{body}");
        assert_eq!(reply.json()["reason"], "bad_report");
    }
    assert!(reports(&s).is_empty());
    // None of those used the hour's ten.
    for _ in 0..10 {
        let ok = report(&s, &token, problem("x")).await;
        assert_eq!(ok.status, StatusCode::ACCEPTED);
    }
}

#[tokio::test]
async fn the_limits_count_characters_not_bytes() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let at_the_limit = json!({
        "kind": "problem", "text": "é".repeat(4000), "details": "ã".repeat(12000), "locale": "en",
    });
    let ok = report(&s, &token, at_the_limit).await;
    assert_eq!(ok.status, StatusCode::ACCEPTED, "{}", ok.body);

    for body in [
        json!({ "kind": "message", "text": "x".repeat(4001), "details": "", "locale": "en" }),
        json!({ "kind": "problem", "text": "x", "details": "x".repeat(12001), "locale": "en" }),
    ] {
        let over = report(&s, &token, body).await;
        assert_eq!(over.status, StatusCode::PAYLOAD_TOO_LARGE);
        assert_eq!(over.json()["reason"], "too_big");
    }
    assert_eq!(reports(&s).len(), 1);
}

#[tokio::test]
async fn the_eleventh_in_an_hour_waits_and_the_clock_frees_it() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let other = s.sign_in("bia@exemplo.com", "2.2.2.2").await;
    for _ in 0..10 {
        let ok = report(&s, &token, problem("x")).await;
        assert_eq!(ok.status, StatusCode::ACCEPTED);
    }
    let held = report(&s, &token, problem("x")).await;
    assert_eq!(held.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(held.json()["reason"], "rate_limited");
    assert!(held.json()["retry_after"].as_u64().unwrap_or(0) > 0);
    assert!(held.headers.contains_key(header::RETRY_AFTER));
    assert_eq!(reports(&s).len(), 10);

    // Another account has its own ten.
    let free = report(&s, &other, problem("x")).await;
    assert_eq!(free.status, StatusCode::ACCEPTED);

    s.clock.advance(3_601_000);
    let later = report(&s, &token, problem("x")).await;
    assert_eq!(later.status, StatusCode::ACCEPTED, "{}", later.body);
}

#[tokio::test]
async fn the_whole_server_has_three_hundred_a_day() {
    let s = supported();
    // Thirty accounts, ten each.
    for n in 0..30 {
        let token = s
            .sign_in(&format!("user{n}@exemplo.com"), &format!("9.9.9.{n}"))
            .await;
        for _ in 0..10 {
            let ok = report(&s, &token, problem("x")).await;
            assert_eq!(ok.status, StatusCode::ACCEPTED, "{}", ok.body);
        }
    }
    let fresh = s.sign_in("late@exemplo.com", "8.8.8.8").await;
    let held = report(&s, &fresh, problem("x")).await;
    assert_eq!(held.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(held.json()["reason"], "rate_limited");
    assert!(held.json()["retry_after"].as_u64().unwrap_or(0) > 3600);
    assert_eq!(reports(&s).len(), 300);

    // The day count outlives the hourly clean-up of other counts: a new
    // sign-in two hours on runs the purge, and the report is still refused.
    s.clock.advance(7_200_000);
    let _ = s.sign_in("newer@exemplo.com", "7.7.7.7").await;
    let still = report(&s, &fresh, problem("x")).await;
    assert_eq!(still.status, StatusCode::TOO_MANY_REQUESTS);

    s.clock.advance(86_400_000);
    let freed = report(&s, &fresh, problem("x")).await;
    assert_eq!(freed.status, StatusCode::ACCEPTED, "{}", freed.body);
}

#[tokio::test]
async fn one_account_has_thirty_a_day_and_the_others_still_get_through() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let other = s.sign_in("bia@exemplo.com", "2.2.2.2").await;
    // Three batches of ten, an hour and a bit apart, so the hourly brake is
    // not what refuses the next one.
    for _ in 0..3 {
        for _ in 0..10 {
            let ok = report(&s, &token, problem("x")).await;
            assert_eq!(ok.status, StatusCode::ACCEPTED, "{}", ok.body);
        }
        s.clock.advance(3_700_000);
    }
    let held = report(&s, &token, problem("x")).await;
    assert_eq!(held.status, StatusCode::TOO_MANY_REQUESTS);
    assert!(held.json()["retry_after"].as_u64().unwrap_or(0) > 3600);
    let free = report(&s, &other, problem("x")).await;
    assert_eq!(free.status, StatusCode::ACCEPTED, "{}", free.body);
    assert_eq!(reports(&s).len(), 31);
}

#[tokio::test(start_paused = true)]
async fn a_mail_server_that_never_answers_is_a_502_within_twenty_seconds() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    s.outbox.stall();
    let start = tokio::time::Instant::now();
    let failed = report(&s, &token, problem("x")).await;
    // The service gives up at 30 s: an answer after that would never be seen.
    assert!(start.elapsed() <= std::time::Duration::from_secs(20));
    assert_eq!(failed.status, StatusCode::BAD_GATEWAY);
    assert_eq!(failed.json()["reason"], "mail_failed");
    assert!(reports(&s).is_empty());
}

#[tokio::test]
async fn without_support_in_the_config_the_route_says_so_and_sends_nothing() {
    let s = server();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let before = s.outbox.sent().len();
    let reply = report(&s, &token, problem("x")).await;
    assert_eq!(reply.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(reply.json()["reason"], "no_support");
    assert_eq!(s.outbox.sent().len(), before);
}

#[tokio::test]
async fn a_mail_that_does_not_go_is_a_502_and_still_counts_against_the_brake() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    s.outbox.break_it();
    for _ in 0..10 {
        let failed = report(&s, &token, problem("x")).await;
        assert_eq!(failed.status, StatusCode::BAD_GATEWAY);
        assert_eq!(failed.json()["reason"], "mail_failed");
    }
    // A broken mailer is not hammered either: the eleventh is held back.
    let held = report(&s, &token, problem("x")).await;
    assert_eq!(held.status, StatusCode::TOO_MANY_REQUESTS);
    assert!(reports(&s).is_empty());
}

#[tokio::test]
async fn what_was_typed_is_text_in_the_page_and_never_markup() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let body = json!({
        "kind": "problem", "text": "<script>alert(1)</script> & <b>", "details": "<img src=x onerror=y>", "locale": "en",
    });
    assert_eq!(report(&s, &token, body).await.status, StatusCode::ACCEPTED);
    let mail = &reports(&s)[0];
    assert!(!mail.html.contains("<script>"));
    assert!(!mail.html.contains("<img"));
    assert!(
        mail.html
            .contains("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &lt;b&gt;")
    );
    assert!(mail.html.contains("&lt;img src=x onerror=y&gt;"));
    // The plain text keeps what was typed, as typed.
    assert!(mail.body.contains("<script>alert(1)</script> & <b>"));
}

#[tokio::test]
async fn nothing_typed_can_reach_a_header_or_carry_control_characters() {
    let s = supported();
    let token = s.sign_in(ANA, "1.1.1.1").await;
    let body = json!({
        "kind": "problem",
        "text": "line one\r\nBcc: spy@example.org\r\n\u{1b}[31mred\u{0}",
        "details": "a\tb",
        "locale": "en\r\nBcc: spy@example.org",
    });
    assert_eq!(report(&s, &token, body).await.status, StatusCode::ACCEPTED);
    let mail = &reports(&s)[0];
    assert_eq!(mail.to, SUPPORT);
    assert_eq!(mail.subject, format!("[Botloft] Problem report - {ANA}"));
    assert_eq!(mail.reply_to.as_deref(), Some(ANA));
    assert!(mail.body.contains("Language: en\n"));
    assert!(
        mail.body
            .contains("line one\nBcc: spy@example.org\n[31mred")
    );
    assert!(mail.body.contains("a\tb"));
    for text in [&mail.body, &mail.html] {
        assert!(!text.contains('\r'));
        assert!(!text.contains('\u{0}'));
        assert!(!text.contains('\u{1b}'));
    }
}
