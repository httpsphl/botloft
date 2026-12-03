//! The account's copy key (spec 47.2): 32 random bytes that seal the cloud
//! copies. It never reaches the server, which knows only its id.

use std::fmt;
use std::io;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest, Sha256};

#[derive(Clone, PartialEq, Eq)]
pub struct CopyKey([u8; 32]);

impl CopyKey {
    pub fn generate() -> io::Result<Self> {
        Ok(Self(super::seal::random()?))
    }

    pub fn from_bytes(bytes: [u8; 32]) -> Self {
        Self(bytes)
    }

    pub fn bytes(&self) -> &[u8; 32] {
        &self.0
    }

    /// The first 8 bytes of its SHA-256.
    pub fn id_bytes(&self) -> [u8; 8] {
        let digest = Sha256::digest(self.0);
        let mut id = [0u8; 8];
        id.copy_from_slice(&digest[..8]);
        id
    }

    /// Its id as the server keeps it: 16 lowercase hexadecimal characters.
    pub fn id(&self) -> String {
        self.id_bytes()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    }

    /// As it is kept on this computer and in the owner's Drive.
    pub fn to_text(&self) -> String {
        URL_SAFE_NO_PAD.encode(self.0)
    }

    pub fn from_text(text: &str) -> Option<Self> {
        let bytes = URL_SAFE_NO_PAD.decode(text.trim()).ok()?;
        Some(Self(bytes.try_into().ok()?))
    }
}

impl fmt::Debug for CopyKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "CopyKey({})", self.id())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_goes_to_text_and_back_and_never_prints_itself() {
        let key = CopyKey::generate().expect("key");
        let back = CopyKey::from_text(&key.to_text()).expect("back");
        assert_eq!(back, key);
        assert_eq!(key.id().len(), 16);
        assert!(key.id().bytes().all(|b| b.is_ascii_hexdigit()));
        assert!(!format!("{key:?}").contains(&key.to_text()));
        assert!(CopyKey::from_text("short").is_none());
        assert_ne!(CopyKey::generate().expect("other").id(), key.id());
    }
}
