//! A stand-in for Google (spec 47.3): an RSA key that signs ID tokens, and
//! the JWKS document that publishes it.

use aws_lc_rs::rand::SystemRandom;
use aws_lc_rs::rsa::KeySize;
use aws_lc_rs::signature::{KeyPair, RSA_PKCS1_SHA256, RsaKeyPair};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::{Value, json};

/// The client id the test server takes.
pub const CLIENT: &str = "botloft-test.apps.googleusercontent.com";

pub struct FakeGoogle {
    key: RsaKeyPair,
    pub kid: String,
}

impl FakeGoogle {
    pub fn new() -> Self {
        Self {
            key: RsaKeyPair::generate(KeySize::Rsa2048).expect("rsa key"),
            kid: "test-key-1".to_owned(),
        }
    }

    /// What Google publishes at its `certs` address.
    pub fn jwks(&self) -> Value {
        let public = self.key.public_key();
        let n = public.modulus().big_endian_without_leading_zero().to_vec();
        let e = public.exponent().big_endian_without_leading_zero().to_vec();
        json!({ "keys": [{
            "kid": self.kid,
            "kty": "RSA",
            "alg": "RS256",
            "use": "sig",
            "n": URL_SAFE_NO_PAD.encode(n),
            "e": URL_SAFE_NO_PAD.encode(e),
        }]})
    }

    /// What a good ID token says, `now_s` seconds since 1970.
    pub fn claims(sub: &str, email: &str, now_s: i64) -> Value {
        json!({
            "iss": "https://accounts.google.com",
            "aud": CLIENT,
            "sub": sub,
            "email": email,
            "email_verified": true,
            "name": "Ana Lima",
            "picture": "https://lh3.googleusercontent.com/a/photo",
            "iat": now_s,
            "exp": now_s + 3600,
        })
    }

    /// `claims` signed by this key.
    pub fn token(&self, claims: &Value) -> String {
        self.token_with_kid(claims, &self.kid)
    }

    pub fn token_with_kid(&self, claims: &Value, kid: &str) -> String {
        let header = json!({ "alg": "RS256", "kid": kid, "typ": "JWT" });
        let signed = format!(
            "{}.{}",
            URL_SAFE_NO_PAD.encode(header.to_string()),
            URL_SAFE_NO_PAD.encode(claims.to_string())
        );
        let mut signature = vec![0u8; self.key.public_modulus_len()];
        self.key
            .sign(
                &RSA_PKCS1_SHA256,
                &SystemRandom::new(),
                signed.as_bytes(),
                &mut signature,
            )
            .expect("sign");
        format!("{signed}.{}", URL_SAFE_NO_PAD.encode(signature))
    }
}
