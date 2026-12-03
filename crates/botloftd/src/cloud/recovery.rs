//! The recovery code (spec 47.4): 20 random bytes the owner keeps, shown as
//! eight groups of four letters and digits. A key made from it seals the
//! account's copy key, and the server keeps only that: 160 bits nobody guesses.

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chacha20poly1305::aead::{Aead, Payload};
use chacha20poly1305::{KeyInit, XChaCha20Poly1305};

use crate::backup::copy_key::CopyKey;
use crate::mobile::kdf::hkdf;

/// Crockford's base32: no I, L, O or U, so it is read aloud and typed without
/// mix-ups.
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_BYTES: usize = 20;
const SALT: &[u8] = b"botloft recovery v1";

/// A new code, as the owner sees it.
pub fn new_code() -> Option<String> {
    let mut bytes = [0u8; CODE_BYTES];
    getrandom::fill(&mut bytes).ok()?;
    let text = encode(&bytes);
    let groups: Vec<&str> = text
        .as_bytes()
        .chunks(4)
        .map(|chunk| std::str::from_utf8(chunk).unwrap_or_default())
        .collect();
    Some(groups.join("-"))
}

fn encode(bytes: &[u8; CODE_BYTES]) -> String {
    let mut out = String::with_capacity(32);
    let (mut buffer, mut bits) = (0u32, 0u32);
    for byte in bytes {
        buffer = (buffer << 8) | u32::from(*byte);
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            out.push(ALPHABET[((buffer >> bits) & 31) as usize] as char);
        }
    }
    out
}

/// The bytes of a code as the owner typed it: any case, with or without the
/// dashes and spaces, O read as 0 and I or L as 1.
pub fn parse(typed: &str) -> Option<[u8; CODE_BYTES]> {
    let mut bytes = Vec::with_capacity(CODE_BYTES);
    let (mut buffer, mut bits) = (0u32, 0u32);
    let mut count = 0;
    for c in typed.chars() {
        let c = match c.to_ascii_uppercase() {
            ' ' | '-' => continue,
            'O' => '0',
            'I' | 'L' => '1',
            other => other,
        };
        let value = ALPHABET.iter().position(|a| *a as char == c)? as u32;
        buffer = (buffer << 5) | value;
        bits += 5;
        count += 1;
        if bits >= 8 {
            bits -= 8;
            bytes.push((buffer >> bits) as u8);
        }
    }
    if count != 32 {
        return None;
    }
    bytes.try_into().ok()
}

fn cipher(code: &[u8; CODE_BYTES]) -> Option<XChaCha20Poly1305> {
    let key = hkdf(code, SALT, b"copy key", 32);
    XChaCha20Poly1305::new_from_slice(&key).ok()
}

/// The copy key sealed with `code`, as the server keeps it: the nonce and the
/// sealed key, in base64 url-safe text. The key's id is bound in.
pub fn seal(code: &[u8; CODE_BYTES], key: &CopyKey) -> Option<String> {
    let mut nonce = [0u8; 24];
    getrandom::fill(&mut nonce).ok()?;
    let id = key.id();
    let sealed = cipher(code)?
        .encrypt(
            nonce.as_ref().into(),
            Payload {
                msg: key.bytes(),
                aad: id.as_bytes(),
            },
        )
        .ok()?;
    Some(URL_SAFE_NO_PAD.encode([nonce.as_slice(), &sealed].concat()))
}

/// The copy key back, if `code` opens what the server kept for `key_id`.
pub fn open(code: &[u8; CODE_BYTES], key_id: &str, sealed: &str) -> Option<CopyKey> {
    let bytes = URL_SAFE_NO_PAD.decode(sealed).ok()?;
    if bytes.len() <= 24 {
        return None;
    }
    let (nonce, sealed) = bytes.split_at(24);
    let plain = cipher(code)?
        .decrypt(
            nonce.into(),
            Payload {
                msg: sealed,
                aad: key_id.as_bytes(),
            },
        )
        .ok()?;
    let key = CopyKey::from_bytes(plain.try_into().ok()?);
    (key.id() == key_id).then_some(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_code_reads_back_however_it_is_typed() {
        let code = new_code().expect("code");
        assert_eq!(code.len(), 39);
        assert_eq!(code.split('-').count(), 8);
        let bytes = parse(&code).expect("parse");
        assert_eq!(parse(&code.to_lowercase()), Some(bytes));
        assert_eq!(parse(&code.replace('-', " ")), Some(bytes));
        assert_eq!(parse(&code.replace('0', "o")), Some(bytes));
        assert_eq!(parse("too short"), None);
        assert_eq!(parse(&format!("{code}X")), None);
    }

    #[test]
    fn only_the_code_opens_the_key_and_only_for_its_id() {
        let key = CopyKey::generate().expect("key");
        let code = parse(&new_code().expect("code")).expect("parse");
        let sealed = seal(&code, &key).expect("seal");
        assert!(sealed.len() <= 512, "fits what the server keeps");
        assert_eq!(open(&code, &key.id(), &sealed), Some(key.clone()));
        let other = parse(&new_code().expect("other")).expect("parse");
        assert_eq!(open(&other, &key.id(), &sealed), None);
        assert_eq!(open(&code, "0000000000000000", &sealed), None);
        assert_eq!(open(&code, &key.id(), "AAAA"), None);
    }
}
