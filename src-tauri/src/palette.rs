use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow,
};

const WIDTH: f64 = 720.0;
const DEFAULT_HEIGHT: f64 = 304.0;
static INITIALIZED: AtomicBool = AtomicBool::new(false);

fn place(window: &WebviewWindow, height: f64, opening: bool) -> tauri::Result<()> {
    let monitor = if opening {
        let p = window.cursor_position()?;
        window.monitor_from_point(p.x, p.y)?
    } else {
        window.current_monitor()?
    };
    let Some(monitor) = monitor.or(window.primary_monitor()?) else {
        return window.center();
    };
    let work = monitor.work_area();
    let scale = monitor.scale_factor();
    let size = PhysicalSize::new(
        ((WIDTH * scale).round() as u32).min(work.size.width),
        ((height.clamp(160.0, 900.0) * scale).ceil() as u32).min(work.size.height),
    );
    let dx = (work.size.width - size.width) as i32;
    let dy = (work.size.height - size.height) as i32;
    let left = work.position.x;
    let top = work.position.y;
    let current = window.outer_position()?;
    let pos = if opening {
        PhysicalPosition::new(left + dx / 2, top + (f64::from(dy) * 0.42) as i32)
    } else {
        // Keep the title bar still as a draft grows or the result arrives.
        PhysicalPosition::new(
            current.x.clamp(left, left + dx),
            current.y.clamp(top, top + dy),
        )
    };
    if current != pos {
        window.set_position(pos)?;
    }
    if window.outer_size()? != size {
        window.set_size(size)?;
    }
    Ok(())
}

pub fn stop_dictation(app: &AppHandle) {
    app.state::<crate::dictation::Dictation>().stop(None);
    // The WebView stays mounted while the palette is hidden.
    let _ = app.emit("palette-hide", ());
}

pub fn show(app: &AppHandle, settings: bool) {
    if settings {
        stop_dictation(app);
    }
    if let Some(window) = app.get_webview_window("main") {
        if !window.is_visible().unwrap_or(false) {
            let height = window
                .outer_size()
                .and_then(|size| {
                    window
                        .scale_factor()
                        .map(|scale| f64::from(size.height) / scale)
                })
                .unwrap_or(DEFAULT_HEIGHT);
            let _ = place(&window, height, true);
        }
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("palette-open", settings);
    }
}

pub fn toggle(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) && window.is_focused().unwrap_or(false) {
            let _ = hide_palette(window);
        } else {
            show(app, false);
        }
    }
}

#[tauri::command]
pub fn resize_palette(window: WebviewWindow, height: f64) -> Result<(), &'static str> {
    let first = !INITIALIZED.swap(true, Ordering::SeqCst);
    let result = place(&window, height, first);
    if first && !std::env::args_os().any(|arg| arg == "--hidden") {
        show(window.app_handle(), false);
    }
    result.map_err(|_| "window")
}

#[tauri::command]
pub fn hide_palette(window: WebviewWindow) -> Result<(), &'static str> {
    stop_dictation(window.app_handle());
    window.hide().map_err(|_| "window")
}

pub fn install_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = MenuBuilder::new(app)
        .text("open", "BetterPrompt öffnen")
        .text("settings", "Einstellungen")
        .separator()
        .text("quit", "Beenden")
        .build()?;
    TrayIconBuilder::new()
        .icon(tauri::image::Image::from_bytes(include_bytes!(
            "../icons/32x32.png"
        ))?)
        .tooltip("BetterPrompt")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show(app, false),
            "settings" => show(app, true),
            "quit" => crate::quit(app.clone()),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                show(tray.app_handle(), false);
            }
        })
        .build(app)?;
    Ok(())
}
