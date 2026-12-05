use tauri::Manager;

mod bookmark;
mod cache;
mod caption;
mod commands;
mod db;
mod error;
mod parser;
mod protocol;
mod sources;
mod types;
#[cfg(target_os = "windows")]
mod window_icon;

use cache::CacheState;
use commands::{library, reader, settings};
use db::init_db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(sources::DavState::default())
        .register_asynchronous_uri_scheme_protocol("manga", |app, request, responder| {
            let cache = app.app_handle().state::<CacheState>().inner().clone();
            let response = protocol::handle_manga_request(request, cache);
            responder.respond(response);
        })
        .setup(|app| {
            let app_dir = match std::env::var_os("CATMANGA_QA_DATA") {
                Some(p) => std::path::PathBuf::from(p),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&app_dir)?;

            // Point pdfium-render to the bundled library, or extract the embedded Windows DLL.
            #[cfg(target_os = "windows")]
            let mut pdfium_configured = false;
            if let Ok(resource_dir) = app.path().resource_dir() {
                #[cfg(target_os = "macos")]
                let pdfium_path = resource_dir.join("macos").join("libpdfium.dylib");
                #[cfg(target_os = "windows")]
                let pdfium_path = resource_dir.join("windows").join("pdfium.dll");
                #[cfg(not(any(target_os = "macos", target_os = "windows")))]
                let pdfium_path = resource_dir.join("linux").join("libpdfium.so");
                if pdfium_path.exists() {
                    std::env::set_var("PDFIUM_LIBRARY_PATH", pdfium_path);
                    #[cfg(target_os = "windows")]
                    {
                        pdfium_configured = true;
                    }
                }
            }
            #[cfg(target_os = "windows")]
            if !pdfium_configured {
                if let Ok(extracted) = parser::pdf::ensure_embedded_pdfium(&app_dir) {
                    std::env::set_var("PDFIUM_LIBRARY_PATH", extracted);
                }
            }

            #[cfg(target_os = "windows")]
            if let Some(hwnd) = app.get_webview_window("main").and_then(|w| w.hwnd().ok()) {
                window_icon::sync(hwnd.0);
            }

            let thumb_cache_dir = app_dir.join("cache").join("thumbs");
            let db = init_db(app_dir)?;
            app.manage(db.clone());
            app.manage(CacheState::with_disk_thumb_dir(thumb_cache_dir));
            app.manage(library::LibraryScanState::default());

            Ok(())
        })
        .on_window_event(|_window, _event| {
            #[cfg(target_os = "windows")]
            if _window.label() == "main"
                && matches!(_event, tauri::WindowEvent::ScaleFactorChanged { .. })
            {
                if let Ok(hwnd) = _window.hwnd() {
                    window_icon::sync(hwnd.0);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            library::add_comic,
            sources::scan_source,
            sources::scan_dav_source,
            sources::import_dav_book,
            library::list_comics,
            library::refresh_library,
            library::cancel_library_refresh,
            library::list_library_folders,
            library::add_library_folder,
            library::remove_library_folder,
            library::sync_library_folders,
            library::list_collections,
            library::create_collection,
            library::rename_collection,
            library::delete_collection,
            library::move_comics_to_collection,
            library::list_tags,
            library::create_tag,
            library::rename_tag,
            library::delete_tag,
            library::set_comic_tags,
            library::add_tag_to_comics,
            library::remove_tag_from_comics,
            library::get_comic_command,
            library::update_reading_progress,
            library::set_favorite,
            library::update_comic_metadata,
            library::get_comic_collection_ids,
            library::get_library_stats,
            library::reveal_comic_in_explorer,
            library::set_comics_read_state,
            library::remove_comics,
            library::remove_comic,
            reader::get_page_image,
            reader::get_thumbnail,
            reader::get_page_thumbnail,
            reader::release_reader_cache,
            settings::get_settings,
            settings::save_settings,
            settings::backup_library,
            caption::sync_window_caption,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
