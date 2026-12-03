//! Google's ID tokens (spec 47.3): a JWT signed with RS256 by one of the keys
//! Google publishes. Only what the sign-in needs: no other algorithm, and
//! nothing is trusted before the signature is checked.

use aws_lc_rs::signature::{RSA_PKCS1_2048_8192_SHA256, RsaPublicKeyComponents};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::Deserialize;

/// One key of a JWKS document.
#[derive(Clone, Debug, Deserialize)]
pub struct Jwk {
    pub kid: String,
    #[serde(default)]
    pub kty: String,
    #[serde(default)]
    pub alg: Option<String>,
    pub n: String,
    pub e: String,
}

#[derive(Deserialize)]
pub struct Jwks {
    pub keys: Vec<Jwk>,
}

#[derive(Deserialize)]
struct Header {
    alg: String,
    #[serde(default)]
    kid: Option<String>,
}

/// A token taken apart, not yet trusted.
pub struct Unverified<'a> {
    pub kid: String,
    signed: &'a str,
    payload: Vec<u8>,
    signature: Vec<u8>,
}

/// The parts of `token`, or `None` when it is not an RS256 JWT with a key id.
pub fn split(token: &str) -> Option<Unverified<'_>> {
    let token = token.trim();
    let mut parts = token.split('.');
    let (header, payload, signature) = (parts.next()?, parts.next()?, parts.next()?);
    if parts.next().is_some() {
        return None;
    }
    let head: Header = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(header).ok()?).ok()?;
    if head.alg != "RS256" {
        return None;
    }
    Some(Unverified {
        kid: head.kid?,
        signed: &token[..header.len() + 1 + payload.len()],
        payload: URL_SAFE_NO_PAD.decode(payload).ok()?,
        signature: URL_SAFE_NO_PAD.decode(signature).ok()?,
    })
}

impl Unverified<'_> {
    /// The payload, if `key` signed the token.
    pub fn verify(self, key: &Jwk) -> Option<Vec<u8>> {
        if key.kty != "RSA" || key.alg.as_deref().is_some_and(|alg| alg != "RS256") {
            return None;
        }
        let n = URL_SAFE_NO_PAD.decode(&key.n).ok()?;
        let e = URL_SAFE_NO_PAD.decode(&key.e).ok()?;
        let public = RsaPublicKeyComponents {
            n: n.as_slice(),
            e: e.as_slice(),
        };
        public
            .verify(
                &RSA_PKCS1_2048_8192_SHA256,
                self.signed.as_bytes(),
                &self.signature,
            )
            .ok()?;
        Some(self.payload)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn part(value: &str) -> String {
        URL_SAFE_NO_PAD.encode(value)
    }

    #[test]
    fn only_rs256_with_a_key_id_is_taken_apart() {
        let body = part("{}");
        let good = format!(
            "{}.{body}.{}",
            part(r#"{"alg":"RS256","kid":"k1"}"#),
            part("s")
        );
        assert_eq!(split(&good).expect("split").kid, "k1");
        for header in [
            r#"{"alg":"none","kid":"k1"}"#,
            r#"{"alg":"HS256","kid":"k1"}"#,
            r#"{"alg":"RS256"}"#,
        ] {
            let token = format!("{}.{body}.{}", part(header), part("s"));
            assert!(split(&token).is_none(), "{header}");
        }
        assert!(split("a.b").is_none());
        assert!(split(&format!("{good}.more")).is_none());
        assert!(split("not a token at all").is_none());
    }

    #[test]
    fn a_key_of_another_kind_checks_nothing() {
        let token = format!(
            "{}.{}.{}",
            part(r#"{"alg":"RS256","kid":"k1"}"#),
            part("{}"),
            part("s")
        );
        let key = Jwk {
            kid: "k1".into(),
            kty: "EC".into(),
            alg: None,
            n: "AQAB".into(),
            e: "AQAB".into(),
        };
        assert!(split(&token).expect("split").verify(&key).is_none());
    }
}
