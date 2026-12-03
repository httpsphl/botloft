//! The copy key on its way from one computer to another (spec 47.4). The new
//! computer sends a public key; the one that agrees seals the copy key to it
//! (ECDH P-256, HKDF-SHA-256, AES-256-GCM, bound to the request's id), with a
//! key pair made for this answer alone. Both screens show a code made from
//! the new computer's public key, so a server that swapped it is caught.

use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest, Sha256};

use crate::backup::copy_key::CopyKey;
use crate::mobile::kdf::hkdf;
use crate::mobile::seal::Keypair;

const SALT: &[u8] = b"botloft key request v1";
const POINT: usize = 65;
const NONCE: usize = 12;

/// The six digits both screens show for the public key `public`.
pub fn code_of(public: &[u8]) -> String {
    let digest = Sha256::digest(public);
    let n = u32::from_be_bytes([digest[0], digest[1], digest[2], digest[3]]) % 1_000_000;
    format!("{n:06}")
}

fn cipher(mine: &Keypair, theirs: &[u8], id: &str) -> Option<Aes256Gcm> {
    let shared = mine.shared(theirs).ok()?;
    let key = hkdf(&shared, SALT, id.as_bytes(), 32);
    Aes256Gcm::new_from_slice(&key).ok()
}

/// `key` sealed for the computer whose public key is `theirs`, as the server
/// passes it on: this answer's public key, the nonce and the sealed key.
pub fn seal_for(theirs: &[u8], id: &str, key: &CopyKey) -> Option<String> {
    let mine = Keypair::generate().ok()?;
    let mut nonce = [0u8; NONCE];
    getrandom::fill(&mut nonce).ok()?;
    let sealed = cipher(&mine, theirs, id)?
        .encrypt(
            &nonce.into(),
            Payload {
                msg: key.bytes(),
                aad: id.as_bytes(),
            },
        )
        .ok()?;
    Some(URL_SAFE_NO_PAD.encode([mine.public(), &nonce, &sealed].concat()))
}

/// The copy key from an answer to the request `id`, if it opens with `mine`.
pub fn open(mine: &Keypair, id: &str, sealed: &str) -> Option<CopyKey> {
    let bytes = URL_SAFE_NO_PAD.decode(sealed).ok()?;
    if bytes.len() <= POINT + NONCE {
        return None;
    }
    let (theirs, rest) = bytes.split_at(POINT);
    let (nonce, sealed) = rest.split_at(NONCE);
    let nonce: [u8; NONCE] = nonce.try_into().ok()?;
    let plain = cipher(mine, theirs, id)?
        .decrypt(
            &nonce.into(),
            Payload {
                msg: sealed,
                aad: id.as_bytes(),
            },
        )
        .ok()?;
    Some(CopyKey::from_bytes(plain.try_into().ok()?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_asking_computer_opens_the_answer_and_only_for_its_request() {
        let asking = Keypair::generate().expect("pair");
        let key = CopyKey::generate().expect("key");
        let sealed = seal_for(asking.public(), "krq_1", &key).expect("seal");
        assert!(sealed.len() <= 512, "fits what the server passes on");
        assert_eq!(open(&asking, "krq_1", &sealed), Some(key.clone()));
        assert_eq!(open(&asking, "krq_2", &sealed), None);
        let stranger = Keypair::generate().expect("other");
        assert_eq!(open(&stranger, "krq_1", &sealed), None);
        assert_eq!(open(&asking, "krq_1", "AAAA"), None);
    }

    #[test]
    fn the_code_is_six_digits_and_follows_the_public_key() {
        let one = Keypair::generate().expect("one");
        let two = Keypair::generate().expect("two");
        let code = code_of(one.public());
        assert_eq!(code.len(), 6);
        assert!(code.bytes().all(|b| b.is_ascii_digit()));
        assert_eq!(code_of(one.public()), code);
        assert_ne!(code_of(two.public()), code_of(one.public()));
    }
}
