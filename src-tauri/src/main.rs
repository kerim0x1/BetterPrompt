#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod claude;
mod cli;
mod codex;
mod credentials;
mod dictation;
mod palette;
mod preferences;
mod research;
mod rewrite;

use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Manager, State, WindowEvent};
use tauri_plugin_global_shortcut::ShortcutState;
use tokio::sync::{oneshot, Notify};

struct Job {
    stop: Option<oneshot::Sender<()>>,
    finished: Arc<Notify>,
}

impl Drop for Job {
    fn drop(&mut self) {
        self.finished.notify_one();
    }
}

#[derive(Default)]
struct Pending(Mutex<Option<Job>>);

impl Pending {
    fn stop(&self) -> Option<Arc<Notify>> {
        let mut slot = self.0.lock().ok()?;
        let job = slot.as_mut()?;
        if let Some(tx) = job.stop.take() {
            let _ = tx.send(());
        }
        Some(Arc::clone(&job.finished))
    }
}

#[tauri::command]
async fn enhance(
    prompt: String,
    language: rewrite::Language,
    model: rewrite::Model,
    target: rewrite::Target,
    effort: rewrite::Effort,
    research: bool,
    pending: State<'_, Pending>,
) -> Result<research::Rewrite, String> {
    let prompt = rewrite::validate(&prompt)?.to_owned();
    let (tx, rx) = oneshot::channel();
    {
        let mut slot = pending.0.lock().map_err(|_| "failed")?;
        if slot.is_some() {
            return Err("busy".into());
        }
        *slot = Some(Job {
            stop: Some(tx),
            finished: Arc::default(),
        });
    }
    let result = cli::run(prompt, model, language, target, effort, research, rx).await;
    pending.0.lock().map_err(|_| "failed")?.take();
    result
}

#[tauri::command]
fn cancel(pending: State<'_, Pending>) {
    pending.stop();
}

#[tauri::command]
fn quit(app: AppHandle) {
    palette::stop_dictation(&app);
    if let Some(finished) = app.state::<Pending>().stop() {
        tauri::async_runtime::spawn(async move {
            let _ = tokio::time::timeout(Duration::from_secs(3), finished.notified()).await;
            app.exit(0);
        });
    } else {
        app.exit(0);
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|arg| arg == "--hidden") {
                palette::show(app, false);
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        palette::toggle(app);
                    }
                })
                .build(),
        )
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .arg("--hidden")
                .build(),
        )
        .manage(Pending::default())
        .manage(dictation::Dictation::default())
        .setup(|app| {
            preferences::setup(app.handle());
            palette::install_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                palette::stop_dictation(window.app_handle());
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            enhance,
            cancel,
            quit,
            credentials::set_deepgram_key,
            dictation::dictation_begin,
            dictation::dictation_audio,
            dictation::dictation_finish,
            dictation::dictation_cancel,
            preferences::status,
            preferences::set_shortcut,
            preferences::set_autostart,
            palette::resize_palette,
            palette::hide_palette
        ])
        .run(tauri::generate_context!())
        .expect("BetterPrompt konnte nicht gestartet werden");
}
