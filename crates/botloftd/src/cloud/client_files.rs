//! The server's calls about the files between this computer and its phones
//! (spec 28.14). What goes and comes is sealed; the keys never pass here.

use futures_util::StreamExt;
use reqwest::header::CONTENT_LENGTH;
use sha2::{Digest, Sha256};

use super::CloudError;
use super::client::{CALL, Server};

/// A sealed file of 20 MiB goes up in this long, or gives up.
const UPLOAD: std::time::Duration = std::time::Duration::from_secs(300);

impl Server {
    /// The sealed bytes of a file a phone left for this computer (spec
    /// 28.14), `most` bytes at most.
    pub async fn phone_file(
        &self,
        token: &str,
        id: &str,
        most: u64,
    ) -> Result<Vec<u8>, CloudError> {
        let response = self
            .send(
                self.http
                    .get(self.url(&format!("/v1/files/{id}")))
                    .bearer_auth(token),
            )
            .await?;
        let too_big = || CloudError::other("the file is bigger than the phone said".to_owned());
        if response
            .content_length()
            .is_some_and(|length| length > most)
        {
            return Err(too_big());
        }
        let mut body = response.bytes_stream();
        let mut bytes = Vec::new();
        while let Some(chunk) = body.next().await {
            bytes.extend_from_slice(&chunk.map_err(|_| CloudError::offline())?);
            if bytes.len() as u64 > most {
                return Err(too_big());
            }
        }
        Ok(bytes)
    }

    /// The computer took the file: the server forgets it.
    pub async fn delete_phone_file(&self, token: &str, id: &str) -> Result<(), CloudError> {
        self.send(
            self.http
                .delete(self.url(&format!("/v1/files/{id}")))
                .bearer_auth(token)
                .timeout(CALL),
        )
        .await
        .map(|_| ())
    }

    /// Leaves `sealed` on the server for `phone`, one of this computer's;
    /// gives back the file's id there.
    pub async fn send_phone_file(
        &self,
        token: &str,
        phone: &str,
        sealed: Vec<u8>,
    ) -> Result<String, CloudError> {
        let hash = hex::encode(Sha256::digest(&sealed));
        let answer = self
            .send(
                self.http
                    .put(self.url("/v1/files"))
                    .bearer_auth(token)
                    .header(CONTENT_LENGTH, sealed.len())
                    .header("x-botloft-sha256", hash)
                    .header("x-botloft-to", phone)
                    .body(sealed)
                    .timeout(UPLOAD),
            )
            .await?
            .json::<serde_json::Value>()
            .await
            .map_err(|_| CloudError::other("the server's answer was not understood".to_owned()))?;
        answer["id"]
            .as_str()
            .map(str::to_owned)
            .ok_or_else(|| CloudError::other("the server gave the file no id".to_owned()))
    }
}
