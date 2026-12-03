//! Version 2 of the sealed form (spec 47.2): sealed with the account's key
//! itself, with no passphrase to stretch. After `MAGIC` and the version byte
//! come the key's 8-byte id, so a copy of another key says so before trying,
//! and the stream nonce.

use std::io::{Read, Write};

use super::copy_key::CopyKey;
use super::seal::{MAGIC, NONCE_LEN, SealError, decrypt, encrypt, random};

pub const VERSION: u8 = 2;
const ID_LEN: usize = 8;

pub fn seal(plain: &mut impl Read, out: &mut impl Write, key: &CopyKey) -> Result<(), SealError> {
    let nonce: [u8; NONCE_LEN] = random()?;
    out.write_all(MAGIC)?;
    out.write_all(&[VERSION])?;
    out.write_all(&key.id_bytes())?;
    out.write_all(&nonce)?;
    encrypt(key.bytes(), &nonce, plain, out)
}

/// The id after the version byte, as the server writes it.
pub fn read_id(sealed: &mut impl Read) -> Result<String, SealError> {
    let mut id = [0u8; ID_LEN];
    sealed.read_exact(&mut id)?;
    Ok(id.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// What follows the version byte.
pub fn open(sealed: &mut impl Read, out: &mut impl Write, key: &CopyKey) -> Result<(), SealError> {
    let mut id = [0u8; ID_LEN];
    sealed.read_exact(&mut id)?;
    if id != key.id_bytes() {
        return Err(SealError::WrongKey);
    }
    let mut nonce = [0u8; NONCE_LEN];
    sealed.read_exact(&mut nonce)?;
    decrypt(key.bytes(), &nonce, sealed, out, || SealError::WrongKey)
}

#[cfg(test)]
mod tests {
    use super::super::seal::tests::SIZES;
    use super::super::seal::{Lock, SealedWith, open_with, seal_with, sealed_with};
    use super::*;

    #[test]
    fn what_the_key_seals_opens_with_it_at_any_size() {
        let key = CopyKey::generate().expect("key");
        for size in SIZES {
            let plain: Vec<u8> = (0..size).map(|i| (i % 251) as u8).collect();
            let mut sealed = Vec::new();
            seal_with(&mut plain.as_slice(), &mut sealed, Lock::Key(&key)).expect("seal");
            assert_eq!(
                sealed_with(&mut sealed.as_slice()).expect("header"),
                SealedWith::Key(key.id())
            );
            let mut opened = Vec::new();
            open_with(&mut sealed.as_slice(), &mut opened, Lock::Key(&key)).expect("open");
            assert_eq!(opened, plain);
        }
    }

    #[test]
    fn another_key_a_passphrase_or_a_flipped_byte_does_not_open() {
        let (key, other) = (
            CopyKey::generate().expect("key"),
            CopyKey::generate().expect("other"),
        );
        let mut sealed = Vec::new();
        seal_with(&mut &[9u8; 70_000][..], &mut sealed, Lock::Key(&key)).expect("seal");
        let try_with =
            |bytes: &[u8], lock: Lock<'_>| open_with(&mut &bytes[..], &mut Vec::new(), lock).err();
        assert!(matches!(
            try_with(&sealed, Lock::Key(&other)),
            Some(SealError::WrongKey)
        ));
        assert!(matches!(
            try_with(&sealed, Lock::Passphrase("correct horse")),
            Some(SealError::NeedsKey)
        ));
        let mut flipped = sealed.clone();
        let last = flipped.len() - 1;
        flipped[last] ^= 1;
        assert!(matches!(
            try_with(&flipped, Lock::Key(&key)),
            Some(SealError::WrongKey)
        ));
    }
}
