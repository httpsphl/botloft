//! `GET /health` (spec 27.2): what Docker's `HEALTHCHECK`, the platform and
//! an uptime monitor look at. It reads the server's own database through the
//! same connection every request uses, and says only whether that worked.

use std::time::Duration;

use axum::extract::State;
use axum::http::StatusCode;

use crate::app::AppState;

/// How long the check waits for the connection to be free. Well under the
/// 5 s Docker gives the whole call, and far above what a query takes.
const WAIT: Duration = Duration::from_secs(2);

/// `200 ok` when the database answers, `503 unavailable` when it does not;
/// never why (the log has that, once per change).
pub async fn check(State(state): State<AppState>) -> (StatusCode, &'static str) {
    if state.db.usable(WAIT).await {
        (StatusCode::OK, "ok")
    } else {
        (StatusCode::SERVICE_UNAVAILABLE, "unavailable")
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use axum::body::{Body, to_bytes};
    use axum::http::Request;
    use tower::ServiceExt;

    use super::*;
    use crate::clock::Clock;
    use crate::config::Config;
    use crate::db::Db;
    use crate::db::tests::hold;
    use crate::download::Releases;
    use crate::google::GoogleKeys;
    use crate::hub::Hub;
    use crate::mailer::{Mailer, Outbox};
    use crate::push::Pusher;
    use crate::store::CopyStore;

    fn state(db: Db) -> AppState {
        AppState {
            db,
            mailer: Arc::new(Mailer::Outbox(Outbox::default())),
            clock: Clock::default(),
            config: Arc::new(Config::for_tests()),
            store: CopyStore::memory(),
            hub: Hub::default(),
            push: Pusher::off(),
            releases: Releases::new().expect("releases"),
            google: GoogleKeys::default(),
        }
    }

    async fn health(state: &AppState) -> (StatusCode, String) {
        let request = Request::get("/health")
            .body(Body::empty())
            .expect("request");
        let response = crate::app::router(state.clone())
            .oneshot(request)
            .await
            .expect("response");
        let status = response.status();
        let body = to_bytes(response.into_body(), 1024).await.expect("body");
        (status, String::from_utf8_lossy(&body).into_owned())
    }

    /// A database held past the wait, as by a write that does not end, is a
    /// server that cannot answer: 503, in time, with nothing more said.
    #[tokio::test]
    async fn a_database_that_cannot_be_used_answers_503_and_then_200_again() {
        let db = Db::memory().expect("db");
        let state = state(db.clone());
        assert_eq!(health(&state).await, (StatusCode::OK, "ok".to_owned()));

        let (free, thread) = hold(&db);
        let started = std::time::Instant::now();
        let (status, body) = health(&state).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body, "unavailable");
        assert!(started.elapsed() < WAIT + Duration::from_secs(2), "bounded");

        free.send(()).expect("free");
        thread.join().expect("thread");
        assert_eq!(health(&state).await, (StatusCode::OK, "ok".to_owned()));
    }
}
