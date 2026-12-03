//! The server's calls about a new computer asking for the copy key (spec
//! 47.4). The server only passes the sealed key on.

use serde_json::{Value, json};

use super::CloudError;
use super::client::{CALL, Server};

/// A request of another computer, still waiting.
pub struct Waiting {
    pub id: String,
    pub device_name: String,
    pub public_key: String,
    pub created: i64,
}

/// Where the asking computer's request stands.
pub enum Answer {
    Pending,
    Refused,
    Expired,
    Answered(String),
}

fn text(answer: &Value, field: &str) -> String {
    answer[field].as_str().unwrap_or_default().to_owned()
}

impl Server {
    /// `POST /v1/keys/requests {public_key}`: `(id, expires)`.
    pub async fn ask_key(
        &self,
        token: &str,
        public_key: &str,
    ) -> Result<(String, i64), CloudError> {
        let answer = self
            .json(
                self.http
                    .post(self.url("/v1/keys/requests"))
                    .bearer_auth(token)
                    .json(&json!({ "public_key": public_key })),
            )
            .await?;
        Ok((text(&answer, "id"), answer["expires"].as_i64().unwrap_or(0)))
    }

    /// `GET /v1/keys/requests/<id>`, by the computer that asked.
    pub async fn key_answer(&self, token: &str, id: &str) -> Result<Answer, CloudError> {
        let answer = self
            .json(
                self.http
                    .get(self.url(&format!("/v1/keys/requests/{id}")))
                    .bearer_auth(token),
            )
            .await?;
        Ok(match answer["status"].as_str() {
            Some("answered") => Answer::Answered(text(&answer, "sealed")),
            Some("pending") => Answer::Pending,
            Some("refused") => Answer::Refused,
            _ => Answer::Expired,
        })
    }

    /// `GET /v1/keys/requests`: what the account's other computers ask.
    pub async fn key_requests(&self, token: &str) -> Result<Vec<Waiting>, CloudError> {
        let answer = self
            .json(
                self.http
                    .get(self.url("/v1/keys/requests"))
                    .bearer_auth(token),
            )
            .await?;
        let list = answer["requests"].as_array().cloned().unwrap_or_default();
        Ok(list
            .iter()
            .map(|request| Waiting {
                id: text(request, "id"),
                device_name: text(request, "device_name"),
                public_key: text(request, "public_key"),
                created: request["created"].as_i64().unwrap_or(0),
            })
            .collect())
    }

    /// `POST /v1/keys/requests/<id>/answer {sealed}`
    pub async fn answer_key(&self, token: &str, id: &str, sealed: &str) -> Result<(), CloudError> {
        self.send(
            self.http
                .post(self.url(&format!("/v1/keys/requests/{id}/answer")))
                .bearer_auth(token)
                .json(&json!({ "sealed": sealed }))
                .timeout(CALL),
        )
        .await
        .map(|_| ())
    }

    /// `DELETE /v1/keys/requests/<id>`: the asker gives up, or another
    /// computer says no.
    pub async fn drop_key_request(&self, token: &str, id: &str) -> Result<(), CloudError> {
        self.send(
            self.http
                .delete(self.url(&format!("/v1/keys/requests/{id}")))
                .bearer_auth(token)
                .timeout(CALL),
        )
        .await
        .map(|_| ())
    }
}
