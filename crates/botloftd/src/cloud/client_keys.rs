//! The server's calls about the copy key (spec 47.2, 47.4): its id, and the
//! key sealed with the recovery code. The key itself never goes.

use serde_json::{Value, json};

use super::CloudError;
use super::client::{CALL, Server};

/// What setting the key's id ended in.
pub enum KeySet {
    Done,
    /// The account already has another key.
    Taken,
}

impl Server {
    /// `PUT /v1/keys {key_id, replace?}`
    pub async fn set_key(
        &self,
        token: &str,
        key_id: &str,
        replace: Option<&str>,
    ) -> Result<KeySet, CloudError> {
        let mut body = json!({ "key_id": key_id });
        if let Some(replace) = replace {
            body["replace"] = Value::from(replace);
        }
        let sent = self
            .send(
                self.http
                    .put(self.url("/v1/keys"))
                    .bearer_auth(token)
                    .json(&body)
                    .timeout(CALL),
            )
            .await;
        match sent {
            Ok(_) => Ok(KeySet::Done),
            Err(err) if err.reason == "key_exists" => Ok(KeySet::Taken),
            Err(err) => Err(err),
        }
    }

    /// `PUT /v1/keys/recovery {key_id, sealed}`
    pub async fn put_recovery(
        &self,
        token: &str,
        key_id: &str,
        sealed: &str,
    ) -> Result<(), CloudError> {
        let body = json!({ "key_id": key_id, "sealed": sealed });
        self.send(
            self.http
                .put(self.url("/v1/keys/recovery"))
                .bearer_auth(token)
                .json(&body)
                .timeout(CALL),
        )
        .await
        .map(|_| ())
    }

    /// `GET /v1/keys/recovery`: `(key_id, sealed)`, or `None` when the account
    /// keeps none.
    pub async fn recovery(&self, token: &str) -> Result<Option<(String, String)>, CloudError> {
        let answer = self
            .json(
                self.http
                    .get(self.url("/v1/keys/recovery"))
                    .bearer_auth(token),
            )
            .await;
        match answer {
            Ok(answer) => Ok(Some((
                answer["key_id"].as_str().unwrap_or_default().to_owned(),
                answer["sealed"].as_str().unwrap_or_default().to_owned(),
            ))),
            Err(err) if err.reason == "not_found" => Ok(None),
            Err(err) => Err(err),
        }
    }
}
