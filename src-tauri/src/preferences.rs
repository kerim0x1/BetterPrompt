use crate::cli;
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut};

const DEFAULT: &str = "Ctrl+O";

pub struct Hotkey {
    name: String,
    active: Option<Shortcut>,
    file: Option<PathBuf>,
}

fn parse(text: &str) -> Option<Shortcut> {
    let (keys, main) = text.rsplit_once('+')?;
    if !keys
        .split('+')
        .all(|k| matches!(k, "Ctrl" | "Shift" | "Super" | "Alt"))
    {
        return None;
    }
    if main != "Space" && !(main.len() == 1 && main.as_bytes()[0].is_ascii_alphanumeric()) {
        return None;
    }
    let shortcut: Shortcut = text.parse().ok()?;
    shortcut
        .mods
        .intersects(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER)
        .then_some(shortcut)
}

fn read_shortcut(file: Option<&Path>) -> String {
    file.and_then(|path| fs::read_to_string(path).ok())
        .filter(|text| text.is_empty() || parse(text).is_some())
        .unwrap_or_else(|| DEFAULT.to_owned())
}

pub fn setup(app: &AppHandle) {
    // On a fresh or restricted Windows profile the roaming folder may be unavailable.
    let file = app
        .path()
        .app_config_dir()
        .or_else(|_| app.path().app_local_data_dir())
        .ok()
        .map(|dir| dir.join("shortcut.txt"));
    let name = read_shortcut(file.as_deref());
    let active = parse(&name).filter(|key| app.global_shortcut().register(*key).is_ok());
    app.manage(Mutex::new(Hotkey { name, active, file }));
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    shortcut: String,
    registered: bool,
    autostart: bool,
    codex_available: bool,
    claude_available: bool,
    deepgram: &'static str,
}

#[tauri::command]
pub fn status(app: AppHandle, key: State<'_, Mutex<Hotkey>>) -> Result<Status, &'static str> {
    let key = key.lock().map_err(|_| "settings")?;
    let (codex_available, claude_available) = cli::availability();
    Ok(Status {
        shortcut: key.name.clone(),
        registered: key.active.is_some(),
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
        codex_available,
        claude_available,
        deepgram: crate::credentials::status(&app),
    })
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), &'static str> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable()
    } else {
        manager.disable()
    }
    .map_err(|_| "autostart")
}

#[tauri::command]
pub fn set_shortcut(
    app: AppHandle,
    key: State<'_, Mutex<Hotkey>>,
    shortcut: String,
) -> Result<(), &'static str> {
    let mut key = key.lock().map_err(|_| "settings")?;
    let next = if shortcut.is_empty() {
        None
    } else {
        Some(parse(&shortcut).ok_or("invalidShortcut")?)
    };
    if key.active == next && key.name == shortcut {
        return Ok(());
    }
    let manager = app.global_shortcut();
    // Keep the working shortcut if Windows rejects the new one.
    if let Some(new) = next.filter(|k| Some(*k) != key.active) {
        manager.register(new).map_err(|_| "shortcutBusy")?;
    }
    let save = || {
        let file = key.file.as_deref().ok_or("settings")?;
        let parent = file.parent().ok_or("settings")?;
        fs::create_dir_all(parent).map_err(|_| "settings")?;
        let temp = tempfile::NamedTempFile::new_in(parent).map_err(|_| "settings")?;
        fs::write(temp.path(), &shortcut).map_err(|_| "settings")?;
        temp.persist(file).map_err(|_| "settings")?;
        Ok(())
    };
    if let Err(error) = save() {
        if let Some(new) = next.filter(|k| Some(*k) != key.active) {
            let _ = manager.unregister(new);
        }
        return Err(error);
    }
    if let Some(old) = key.active.filter(|k| Some(*k) != next) {
        let _ = manager.unregister(old);
    }
    key.active = next;
    key.name = shortcut;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_profile_uses_default_and_existing_preferences_are_respected() {
        assert_eq!(read_shortcut(None), DEFAULT);
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("shortcut.txt");
        assert_eq!(read_shortcut(Some(&file)), DEFAULT);
        for (stored, expected) in [("", ""), ("Alt+P", "Alt+P"), ("invalid", DEFAULT)] {
            fs::write(&file, stored).unwrap();
            assert_eq!(read_shortcut(Some(&file)), expected);
        }
    }

    #[test]
    fn allows_ctrl_o_and_modified_printable_keys_only() {
        assert_eq!(parse(DEFAULT), Some("Ctrl+O".parse().unwrap()));
        for key in ["Super+Alt+P", "Ctrl+Shift+Space", "Alt+7"] {
            assert!(parse(key).is_some(), "{key}");
        }
        for key in [
            "",
            "O",
            "Shift+E",
            "Ctrl+F1",
            "Ctrl+",
            "Ctrl+Enter",
            "Ctrl+O+P",
        ] {
            assert!(parse(key).is_none(), "{key}");
        }
    }
}
