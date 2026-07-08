//! Thin Tauri shell around the web app. It holds no viewer logic: the entire
//! parse/render pipeline lives in the frontend. The shell's only jobs are to
//! serve the built `dist/` and route files opened natively (dialog, launch
//! argument, or `.kml`/`.kmz` file association) into the frontend, which reads
//! them with the fs plugin and runs the same pipeline as the web build.

use std::sync::Mutex;
use tauri::{Emitter, Manager};

/// The file path the app was launched with (via a file association), if any.
#[derive(Default)]
struct OpenedFile(Mutex<Option<String>>);

/// Returns the launch file path once, so the frontend can open it on startup.
#[tauri::command]
fn get_opened_file(state: tauri::State<OpenedFile>) -> Option<String> {
    state.0.lock().unwrap().clone()
}

/// Pick the first `.kml`/`.kmz` path out of a process argument list.
fn extract_path(args: &[String]) -> Option<String> {
    args.iter()
        .skip(1)
        .find(|a| {
            let lower = a.to_lowercase();
            lower.ends_with(".kml") || lower.ends_with(".kmz")
        })
        .cloned()
}

pub fn run() {
    let mut builder = tauri::Builder::default();

    // Single-instance: focus the running window and forward the opened file
    // (Windows/Linux file associations pass the path as a launch argument).
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(path) = extract_path(&argv) {
                let _ = app.emit("open-file", path);
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(OpenedFile::default())
        .setup(|app| {
            let args: Vec<String> = std::env::args().collect();
            if let Some(path) = extract_path(&args) {
                *app.state::<OpenedFile>().0.lock().unwrap() = Some(path);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_opened_file])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, event| {
            // macOS delivers "Open with" via the Opened run event.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                if let Some(url) = urls.into_iter().next() {
                    let path = url.to_string();
                    let _ = _app.emit("open-file", path);
                }
            }
            let _ = event;
        });
}
