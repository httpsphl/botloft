//! The sealed form of a backup (spec 14.2, 47.2): what is written to disk is
//! never readable without the owner's passphrase or the account's key.
//!
//! Layout: `MAGIC`, a version byte, then what that version needs to make the
//! key (version 1: the Argon2id salt and costs; version 2: the id of the
//! account's key, `seal_key.rs`), the stream nonce, then the archive in
//! chunks of `CHUNK` bytes, each encrypted with XChaCha20-Poly1305 in the
//! STREAM construction (big-endian 32-bit counter, last-chunk flag), so a cut
//! or reordered file fails to open.

use std::io::{self, Read, Write};

use argon2::{Algorithm, Argon2, Params, Version};

use super::copy_key::CopyKey;
use super::seal_key;
pub(super) use super::seal_stream::{decrypt, encrypt};

pub(super) const MAGIC: &[u8; 10] = b"BOTLOFTBAK";
/// Sealed with a passphrase (spec 14.2).
const PASSPHRASE: u8 = 1;
const SALT_LEN: usize = 16;
/// XChaCha20's 24-byte nonce less STREAM's 5 bytes of counter and flag.
pub(super) const NONCE_LEN: usize = 19;
/// Argon2id costs: 64 MiB, three passes, one lane.
const MEMORY_KIB: u32 = if cfg!(test) { 1024 } else { 64 * 1024 };
const PASSES: u32 = 3;
const LANES: u32 = 1;
/// The shortest passphrase accepted, in characters.
pub const PASSPHRASE_MIN: usize = 8;

#[derive(Debug, thiserror::Error)]
pub enum SealError {
    #[error("this is not a Botloft backup")]
    NotABackup,
    #[error("this backup was made by a newer Botloft; update Botloft to open it")]
    Newer,
    #[error("the passphrase is wrong, or the file is damaged")]
    WrongPassphrase,
    #[error("the passphrase must have at least {PASSPHRASE_MIN} characters")]
    ShortPassphrase,
    #[error("this copy opens with the account's key, not a passphrase")]
    NeedsKey,
    #[error("this copy opens with its passphrase")]
    NeedsPassphrase,
    #[error("this copy was sealed with another key of the account, or is damaged")]
    WrongKey,
    #[error(transparent)]
    Io(#[from] io::Error),
}

/// What seals a copy: the owner's passphrase (a file saved by hand, and the
/// cloud copies made before the account's key) or the account's key.
#[derive(Clone, Copy)]
pub enum Lock<'a> {
    Passphrase(&'a str),
    Key(&'a CopyKey),
}

/// What a sealed file asks for, read from its header alone.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SealedWith {
    Passphrase,
    /// The id of the account's key that sealed it.
    Key(String),
}

struct Header {
    salt: [u8; SALT_LEN],
    memory: u32,
    passes: u32,
    lanes: u32,
    nonce: [u8; NONCE_LEN],
}

fn key(passphrase: &str, header: &Header) -> Result<[u8; 32], SealError> {
    let params = Params::new(header.memory, header.passes, header.lanes, Some(32))
        .map_err(|_| SealError::NotABackup)?;
    let mut key = [0u8; 32];
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(passphrase.as_bytes(), &header.salt, &mut key)
        .map_err(|_| SealError::NotABackup)?;
    Ok(key)
}

pub(super) fn random<const N: usize>() -> io::Result<[u8; N]> {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes).map_err(|err| io::Error::other(err.to_string()))?;
    Ok(bytes)
}

/// Reads `plain` to its end and writes it sealed with `lock`.
pub fn seal_with(
    plain: &mut impl Read,
    out: &mut impl Write,
    lock: Lock<'_>,
) -> Result<(), SealError> {
    match lock {
        Lock::Passphrase(passphrase) => seal(plain, out, passphrase),
        Lock::Key(key) => seal_key::seal(plain, out, key),
    }
}

/// Reads `plain` to its end and writes it sealed with `passphrase`.
pub fn seal(
    plain: &mut impl Read,
    out: &mut impl Write,
    passphrase: &str,
) -> Result<(), SealError> {
    if passphrase.chars().count() < PASSPHRASE_MIN {
        return Err(SealError::ShortPassphrase);
    }
    let header = Header {
        salt: random()?,
        memory: MEMORY_KIB,
        passes: PASSES,
        lanes: LANES,
        nonce: random()?,
    };
    out.write_all(MAGIC)?;
    out.write_all(&[PASSPHRASE])?;
    out.write_all(&header.salt)?;
    for cost in [header.memory, header.passes, header.lanes] {
        out.write_all(&cost.to_le_bytes())?;
    }
    out.write_all(&header.nonce)?;
    let key = key(passphrase, &header)?;
    encrypt(&key, &header.nonce, plain, out)
}

/// The version byte, after checking the file is a backup at all.
fn version(sealed: &mut impl Read) -> Result<u8, SealError> {
    let mut magic = [0u8; MAGIC.len()];
    sealed
        .read_exact(&mut magic)
        .map_err(|_| SealError::NotABackup)?;
    if &magic != MAGIC {
        return Err(SealError::NotABackup);
    }
    let mut version = [0u8; 1];
    sealed.read_exact(&mut version)?;
    Ok(version[0])
}

/// What `sealed` needs to open, without opening it.
pub fn sealed_with(sealed: &mut impl Read) -> Result<SealedWith, SealError> {
    match version(sealed)? {
        PASSPHRASE => Ok(SealedWith::Passphrase),
        seal_key::VERSION => Ok(SealedWith::Key(seal_key::read_id(sealed)?)),
        _ => Err(SealError::Newer),
    }
}

/// Reads a sealed backup and writes what it holds, or fails without writing
/// a chunk that does not open.
pub fn open_with(
    sealed: &mut impl Read,
    out: &mut impl Write,
    lock: Lock<'_>,
) -> Result<(), SealError> {
    match (version(sealed)?, lock) {
        (PASSPHRASE, Lock::Passphrase(passphrase)) => open_v1(sealed, out, passphrase),
        (seal_key::VERSION, Lock::Key(key)) => seal_key::open(sealed, out, key),
        (PASSPHRASE, Lock::Key(_)) => Err(SealError::NeedsPassphrase),
        (seal_key::VERSION, Lock::Passphrase(_)) => Err(SealError::NeedsKey),
        _ => Err(SealError::Newer),
    }
}

/// `open_with` a passphrase.
pub fn open(
    sealed: &mut impl Read,
    out: &mut impl Write,
    passphrase: &str,
) -> Result<(), SealError> {
    open_with(sealed, out, Lock::Passphrase(passphrase))
}

fn open_v1(
    sealed: &mut impl Read,
    out: &mut impl Write,
    passphrase: &str,
) -> Result<(), SealError> {
    let mut salt = [0u8; SALT_LEN];
    sealed.read_exact(&mut salt)?;
    let mut costs = [0u32; 3];
    for cost in &mut costs {
        let mut bytes = [0u8; 4];
        sealed.read_exact(&mut bytes)?;
        *cost = u32::from_le_bytes(bytes);
    }
    let mut nonce = [0u8; NONCE_LEN];
    sealed.read_exact(&mut nonce)?;
    let header = Header {
        salt,
        memory: costs[0],
        passes: costs[1],
        lanes: costs[2],
        nonce,
    };
    let key = key(passphrase, &header)?;
    decrypt(&key, &header.nonce, sealed, out, || {
        SealError::WrongPassphrase
    })
}

#[cfg(test)]
pub(super) mod tests {
    use super::super::seal_stream::CHUNK;
    use super::*;

    pub(in crate::backup) const SIZES: [usize; 6] =
        [0, 1, CHUNK - 1, CHUNK, CHUNK + 1, 3 * CHUNK + 7];

    fn round_trip(size: usize) {
        let plain: Vec<u8> = (0..size).map(|i| (i % 251) as u8).collect();
        let mut sealed = Vec::new();
        seal(&mut plain.as_slice(), &mut sealed, "correct horse").expect("seal");
        assert!(
            !sealed
                .windows(16)
                .any(|w| plain.len() >= 16 && w == &plain[..16])
        );
        assert_eq!(
            sealed_with(&mut sealed.as_slice()).expect("header"),
            SealedWith::Passphrase
        );
        let mut opened = Vec::new();
        open(&mut sealed.as_slice(), &mut opened, "correct horse").expect("open");
        assert_eq!(opened, plain);
    }

    #[test]
    fn what_is_sealed_opens_with_the_passphrase_at_any_size() {
        for size in SIZES {
            round_trip(size);
        }
    }

    #[test]
    fn a_wrong_passphrase_a_cut_file_and_another_file_do_not_open() {
        let plain = vec![7u8; 2 * CHUNK + 10];
        let mut sealed = Vec::new();
        seal(&mut plain.as_slice(), &mut sealed, "correct horse").expect("seal");
        let mut out = Vec::new();
        assert!(matches!(
            open(&mut sealed.as_slice(), &mut out, "wrong horse"),
            Err(SealError::WrongPassphrase)
        ));
        // Without its last chunk, the file stops at a chunk not marked last.
        let cut = &sealed[..sealed.len() - 20];
        assert!(open(&mut &cut[..], &mut Vec::new(), "correct horse").is_err());
        assert!(matches!(
            open(
                &mut &b"PK\x03\x04 a zip"[..],
                &mut Vec::new(),
                "correct horse"
            ),
            Err(SealError::NotABackup)
        ));
        assert!(matches!(
            seal(&mut &b"x"[..], &mut Vec::new(), "short"),
            Err(SealError::ShortPassphrase)
        ));
        let key = CopyKey::generate().expect("key");
        assert!(matches!(
            open_with(&mut sealed.as_slice(), &mut Vec::new(), Lock::Key(&key)),
            Err(SealError::NeedsPassphrase)
        ));
    }
}
