use audivren_studio::{
    aapi::{Aapi, Control},
    Request, StudioHost,
};
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Arc};
use tauri::{Emitter, Manager, RunEvent, State, WindowEvent};

const QUIT_REQUESTED: &str = "studio-quit-requested";
#[cfg(target_os = "macos")]
const QUIT_MENU_ID: &str = "studio-quit";

#[cfg(target_os = "macos")]
fn studio_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, MenuItemKind};

    let menu = Menu::default(app)?;
    // Tauri's macOS default app submenu ends with AppKit's immediate Quit action.
    if let Some(MenuItemKind::Submenu(app_menu)) = menu.items()?.first() {
        let default_quit = app_menu.items()?.len() - 1;
        app_menu.remove_at(default_quit)?;
        app_menu.append(&MenuItem::with_id(
            app,
            QUIT_MENU_ID,
            format!("Quit {}", app.package_info().name),
            true,
            Some("Cmd+Q"),
        )?)?;
    }
    Ok(menu)
}

#[tauri::command]
async fn studio_quit(
    app: tauri::AppHandle,
    host: State<'_, Arc<StudioHost>>,
    discard: Option<(String, u64)>,
) -> Result<(), String> {
    if let Some((project_id, revision)) = discard {
        let host = host.inner().clone();
        tauri::async_runtime::spawn_blocking(move || host.discard_autosave(&project_id, revision))
            .await
            .map_err(|_| "HOST_TASK_FAILED".to_string())??;
    }
    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn studio_command(
    host: State<'_, Arc<StudioHost>>,
    request: Request,
    aapi: State<'_, Aapi>,
) -> Result<Value, String> {
    if matches!(
        &request,
        Request::ProjectNew { .. } | Request::ProjectExample | Request::ProjectRecover
    ) {
        aapi.stop()?;
    }
    let host = host.inner().clone();
    tauri::async_runtime::spawn_blocking(move || host.call(request))
        .await
        .map_err(|_| "HOST_TASK_FAILED".to_string())?
}

#[tauri::command]
async fn aapi_control(aapi: State<'_, Aapi>, control: Control) -> Result<Value, String> {
    aapi.control(control).await
}

#[tauri::command]
async fn project_choose(
    host: State<'_, Arc<StudioHost>>,
    aapi: State<'_, Aapi>,
    mode: String,
) -> Result<Value, String> {
    if mode != "export" && mode != "open" {
        return Err("INVALID_COMMAND".into());
    }
    // Use rfd::AsyncFileDialog so macOS AppKit / Windows COM dialogs run safely on the UI thread.
    let picked = rfd::AsyncFileDialog::new()
        .set_title(if mode == "export" {
            "Export complete static site"
        } else {
            "Open Audivren project folder"
        })
        .pick_folder()
        .await
        .ok_or("CANCELLED")?;
    let folder = picked.path().to_path_buf();
    if mode == "open" {
        aapi.stop()?;
    }
    let host = host.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if mode == "export" {
            Ok(json!({"folder": host.export_to(&folder)?}))
        } else {
            Ok(json!(host.choose_root(folder)?))
        }
    })
    .await
    .map_err(|_| "HOST_TASK_FAILED".to_string())?
}

#[tauri::command]
async fn media_choose(host: State<'_, Arc<StudioHost>>) -> Result<Value, String> {
    let handles = rfd::AsyncFileDialog::new()
        .add_filter("Lossless audio", &["wav", "flac"])
        .pick_files()
        .await
        .ok_or("CANCELLED")?;
    if handles.len() > 64 {
        return Err("TOO_MANY_FILES".into());
    }
    let files: Vec<PathBuf> = handles
        .into_iter()
        .map(|h| h.path().to_path_buf())
        .collect();
    let host = host.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut result = Vec::new();
        for file in files {
            let data = audivren_studio::import_file(&file)?;
            result.push(
                host.import_bytes(
                    file.file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("audio.wav"),
                    &data,
                )?,
            );
        }
        Ok(json!(result))
    })
    .await
    .map_err(|_| "HOST_TASK_FAILED".to_string())?
}

#[tauri::command]
async fn media_import_bytes(
    host: State<'_, Arc<StudioHost>>,
    request: tauri::ipc::Request<'_>,
) -> Result<Value, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("EXPECTED_BINARY".into());
    };
    if bytes.len() as u64 > audivren_studio::MAX_IMPORT {
        return Err("INPUT_TOO_LARGE".into());
    }
    let encoded = request
        .headers()
        .get("x-filename-utf8")
        .and_then(|v| v.to_str().ok())
        .ok_or("INVALID_NAME")?;
    // URL form decoding handles the browser's encodeURIComponent (including literal plus signs).
    let name = tauri::Url::parse(&format!("https://localhost/?n={encoded}"))
        .ok()
        .and_then(|url| url.query_pairs().next().map(|(_, name)| name.into_owned()))
        .ok_or("INVALID_NAME")?;
    let bytes = bytes.clone();
    let host = host.inner().clone();
    tauri::async_runtime::spawn_blocking(move || host.import_bytes(&name, &bytes))
        .await
        .map_err(|_| "HOST_TASK_FAILED".to_string())?
}

fn resolve_runtime_roots(
    app: &tauri::App,
) -> Result<(PathBuf, PathBuf), Box<dyn std::error::Error>> {
    if let Ok(res_dir) = app.path().resource_dir() {
        let bundled_export = res_dir.join("studio-export");
        if bundled_export.is_dir() {
            return Ok((res_dir, bundled_export));
        }
    }
    #[cfg(not(debug_assertions))]
    return Err("Missing bundled studio-export resources".into());
    #[cfg(debug_assertions)]
    {
        let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../..")
            .canonicalize()?;
        Ok((repo.clone(), repo.join(".tools/studio-export")))
    }
}

fn allowed_origin(origin: Option<&str>) -> String {
    match origin {
        Some(
            o @ ("tauri://localhost"
            | "http://tauri.localhost"
            | "https://tauri.localhost"
            | "http://audivren.localhost"
            | "https://audivren.localhost"),
        ) => o.to_string(),
        _ => "tauri://localhost".to_string(),
    }
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(studio_menu).on_menu_event(|app, event| {
        if event.id() == QUIT_MENU_ID {
            let _ = app.emit_to("main", QUIT_REQUESTED, ());
        }
    });
    builder
        .setup(|app| {
            let (toolchain_root, export_site) = resolve_runtime_roots(app)?;
            let base = app.path().app_data_dir()?.join("projects");
            let host = StudioHost::new(base, toolchain_root, export_site)?;
            let host = Arc::new(host);
            app.manage(Aapi::new(
                host.clone(),
                app.path().app_local_data_dir()?.join("aapi"),
            ));
            app.manage(host);
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("audivren", |context, request, responder| {
            let host = context
                .app_handle()
                .state::<Arc<StudioHost>>()
                .inner()
                .clone();
            let origin = allowed_origin(
                request
                    .headers()
                    .get("origin")
                    .and_then(|v| v.to_str().ok()),
            );
            let relative = request.uri().path().trim_start_matches('/').to_string();
            tauri::async_runtime::spawn_blocking(move || {
                let response = match host.read_asset(&relative) {
                    Ok((data, mime)) => tauri::http::Response::builder()
                        .header("Content-Type", mime)
                        .header("Access-Control-Allow-Origin", &origin)
                        .header("Cache-Control", "no-store")
                        .body(data)
                        .expect("valid response"),
                    Err(_) => tauri::http::Response::builder()
                        .status(404)
                        .header("Access-Control-Allow-Origin", &origin)
                        .header("Cache-Control", "no-store")
                        .body(Vec::new())
                        .expect("valid response"),
                };
                responder.respond(response);
            });
        })
        .invoke_handler(tauri::generate_handler![
            studio_command,
            aapi_control,
            project_choose,
            media_choose,
            media_import_bytes,
            studio_quit
        ])
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit_to("main", QUIT_REQUESTED, ());
            }
        })
        .build(tauri::generate_context!())
        .expect("build Audivren Studio")
        .run(|app, event| match event {
            RunEvent::ExitRequested {
                code: None, api, ..
            } => {
                api.prevent_exit();
                let _ = app.emit_to("main", QUIT_REQUESTED, ());
            }
            RunEvent::Exit => {
                if let Some(aapi) = app.try_state::<Aapi>() {
                    let _ = aapi.stop();
                }
                if let Some(host) = app.try_state::<Arc<StudioHost>>() {
                    let _ = host.call(Request::CompilerCancel);
                }
            }
            _ => {}
        });
}
