//! The STREAM part of the sealed form (spec 14.2, 47.2): the archive in
//! chunks of `CHUNK` bytes, each encrypted with XChaCha20-Poly1305 (big-endian
//! 32-bit counter, last-chunk flag), whatever made the key.

use std::io::{self, Read, Write};

use chacha20poly1305::aead::stream::{DecryptorBE32, EncryptorBE32};
use chacha20poly1305::{KeyInit, XChaCha20Poly1305};

use super::seal::{NONCE_LEN, SealError};

const TAG_LEN: usize = 16;
/// Plaintext per chunk.
pub const CHUNK: usize = 64 * 1024;

/// The STREAM encryption of `plain`, after the header.
pub fn encrypt(
    key: &[u8; 32],
    nonce: &[u8; NONCE_LEN],
    plain: &mut impl Read,
    out: &mut impl Write,
) -> Result<(), SealError> {
    let cipher = XChaCha20Poly1305::new(key.as_ref().into());
    let mut stream = EncryptorBE32::from_aead(cipher, nonce.as_ref().into());
    let mut chunk = read_chunk(plain, CHUNK)?;
    loop {
        let next = read_chunk(plain, CHUNK)?;
        if next.is_empty() {
            let last = stream
                .encrypt_last(chunk.as_slice())
                .map_err(|_| io::Error::other("could not encrypt"))?;
            out.write_all(&last)?;
            return Ok(out.flush()?);
        }
        let sealed = stream
            .encrypt_next(chunk.as_slice())
            .map_err(|_| io::Error::other("could not encrypt"))?;
        out.write_all(&sealed)?;
        chunk = next;
    }
}

/// The STREAM decryption of what follows the header; `wrong` is the error
/// of a chunk that does not open.
pub fn decrypt(
    key: &[u8; 32],
    nonce: &[u8; NONCE_LEN],
    sealed: &mut impl Read,
    out: &mut impl Write,
    wrong: impl Fn() -> SealError,
) -> Result<(), SealError> {
    let cipher = XChaCha20Poly1305::new(key.as_ref().into());
    let mut stream = DecryptorBE32::from_aead(cipher, nonce.as_ref().into());
    let mut chunk = read_chunk(sealed, CHUNK + TAG_LEN)?;
    loop {
        let next = read_chunk(sealed, CHUNK + TAG_LEN)?;
        if next.is_empty() {
            let last = stream.decrypt_last(chunk.as_slice()).map_err(|_| wrong())?;
            out.write_all(&last)?;
            return Ok(out.flush()?);
        }
        let plain = stream.decrypt_next(chunk.as_slice()).map_err(|_| wrong())?;
        out.write_all(&plain)?;
        chunk = next;
    }
}

/// Up to `size` bytes; fewer only at the end.
fn read_chunk(from: &mut impl Read, size: usize) -> io::Result<Vec<u8>> {
    let mut chunk = vec![0u8; size];
    let mut filled = 0;
    while filled < size {
        match from.read(&mut chunk[filled..])? {
            0 => break,
            read => filled += read,
        }
    }
    chunk.truncate(filled);
    Ok(chunk)
}
