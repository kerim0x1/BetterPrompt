use std::{fs, path::PathBuf, ptr};
use tauri::{AppHandle, Manager};
use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    },
};
use zeroize::{Zeroize, Zeroizing};

// Only the opt-in personal build contains this Windows-account-bound DPAPI blob.
// The installer has a separate identifier and is built without this feature.
#[cfg(feature = "personal-key")]
const PRESET: &[u8] = include_bytes!("../../.local/deepgram.dpapi");
#[cfg(not(feature = "personal-key"))]
const PRESET: &[u8] = &[];

fn dpapi(input: &[u8], encrypt: bool) -> Result<Zeroizing<Vec<u8>>, &'static str> {
    if input.is_empty() || input.len() > 4096 {
        return Err("settings");
    }
    let source = CRYPT_INTEGER_BLOB {
        cbData: input.len() as u32,
        pbData: input.as_ptr().cast_mut(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // SAFETY: Both Win32 calls read the source synchronously. The output is a
    // fresh, writable LocalAlloc buffer, which we clear and free after copying.
    unsafe {
        let ok = if encrypt {
            CryptProtectData(
                &source,
                ptr::null(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &source,
                ptr::null_mut(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 || output.pbData.is_null() {
            return Err("settings");
        }
        let bytes = std::slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
        let copy = Zeroizing::new(bytes.to_vec());
        bytes.zeroize();
        LocalFree(output.pbData.cast());
        Ok(copy)
    }
}

fn path(app: &AppHandle) -> Result<PathBuf, &'static str> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|_| "settings")?
        .join("deepgram.dpapi"))
}

fn valid(key: &[u8]) -> bool {
    (16..=256).contains(&key.len()) && key.iter().all(u8::is_ascii_graphic)
}

fn decrypt(blob: &[u8]) -> Option<Zeroizing<Vec<u8>>> {
    dpapi(blob, false).ok().filter(|key| valid(key))
}

fn resolve(app: &AppHandle) -> Option<(&'static str, Zeroizing<Vec<u8>>)> {
    if let Some(key) = path(app)
        .ok()
        .and_then(|p| fs::read(p).ok())
        .and_then(|b| decrypt(&b))
    {
        return Some(("saved", key));
    }
    decrypt(PRESET).map(|key| ("personal", key))
}

pub fn status(app: &AppHandle) -> &'static str {
    resolve(app).map_or("missing", |(source, _)| source)
}

pub fn deepgram(app: &AppHandle) -> Result<Zeroizing<Vec<u8>>, &'static str> {
    resolve(app).map(|(_, key)| key).ok_or("voiceKeyMissing")
}

#[cfg(all(test, feature = "personal-key"))]
pub(super) fn test_preset() -> Zeroizing<Vec<u8>> {
    decrypt(PRESET).expect("No personal credential for this account")
}

#[tauri::command]
pub fn set_deepgram_key(app: AppHandle, key: String) -> Result<(), &'static str> {
    let secret = Zeroizing::new(key);
    let file = path(&app)?;
    if secret.is_empty() {
        return match fs::remove_file(file) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(_) => Err("settings"),
        };
    }
    let key = secret.trim().as_bytes();
    if !valid(key) {
        return Err("voiceKeyInvalid");
    }
    let protected = dpapi(key, true)?;
    let dir = file.parent().ok_or("settings")?;
    fs::create_dir_all(dir).map_err(|_| "settings")?;
    let temp = tempfile::NamedTempFile::new_in(dir).map_err(|_| "settings")?;
    fs::write(temp.path(), &*protected).map_err(|_| "settings")?;
    temp.persist(file).map_err(|_| "settings")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protected_secret_roundtrips_and_rejects_tampering() {
        let key = b"unit-test-credential-never-used";
        let mut blob = dpapi(key, true).unwrap();
        assert!(!blob.windows(key.len()).any(|w| w == key));
        assert!(decrypt(&blob).is_some_and(|decoded| decoded.as_slice() == key));
        // Change the integrity tag, not the non-secret provider GUID in the header.
        *blob.last_mut().unwrap() ^= 1;
        assert!(decrypt(&blob).is_none());
        assert!(!valid(b"short"));
        assert!(!valid(b"invalid-key\r\nCookie: foo"));
    }

    #[cfg(not(feature = "personal-key"))]
    #[test]
    fn public_build_has_no_preset() {
        assert!(decrypt(PRESET).is_none());
    }

    #[cfg(feature = "personal-key")]
    #[test]
    fn personal_preset_matches_this_windows_account() {
        assert!(decrypt(PRESET).is_some());
    }
}
