//! The server's call that relays a report or a message to support (spec
//! 52.6). What is sent is the owner's text: it goes nowhere but the request.

use serde_json::json;

use super::CloudError;
use super::client::{CALL, Server};

impl Server {
    /// `POST /v1/support {kind, text, details, locale}`
    pub async fn support(
        &self,
        token: &str,
        kind: &str,
        text: &str,
        details: &str,
        locale: &str,
    ) -> Result<(), CloudError> {
        let body = json!({ "kind": kind, "text": text, "details": details, "locale": locale });
        // A server from before the route answers a bare 404, which the shared
        // client already reports as `cloud_error` (spec 52.6).
        self.send(
            self.http
                .post(self.url("/v1/support"))
                .bearer_auth(token)
                .json(&body)
                .timeout(CALL),
        )
        .await
        .map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    use super::*;

    /// A server that answers every request with `answer`.
    async fn stub(answer: &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let url = format!("http://{}", listener.local_addr().expect("addr"));
        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    return;
                };
                let mut buffer = [0u8; 4096];
                let _ = socket.read(&mut buffer).await;
                let _ = socket.write_all(answer.as_bytes()).await;
                let _ = socket.shutdown().await;
            }
        });
        url
    }

    #[tokio::test]
    async fn a_server_without_the_route_answers_a_bare_404_and_that_is_a_cloud_error() {
        // What a server from before the route says: no body at all.
        let bare = "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
        let server = Server::new(&stub(bare).await).expect("server");
        let err = server
            .support("token", "message", "hello", "", "en")
            .await
            .expect_err("404");
        assert_eq!(err.reason, "cloud_error");
    }
}
