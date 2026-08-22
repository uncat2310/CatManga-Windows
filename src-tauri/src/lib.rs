use tauri::Manager;

mod bookmark;
mod cache;
mod commands;
mod db;
mod error;
mod parser;
mod protocol;
mod types;

use cache::CacheState;
use commands::{library, reader, settings};
use db::init_db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("manga", |app, request, responder| {
            let cache = app.app_handle().state::<CacheState>().inner().clone();
            let response = protocol::handle_manga_request(request, cache);
            responder.respond(response);
        })
        .setup(|app| {
            let app_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&app_dir)?;

            // Point pdfium-render to the bundled library.
            if let Ok(resource_dir) = app.path().resource_dir() {
                #[cfg(target_os = "macos")]
                let pdfium_path = resource_dir.join("macos").join("libpdfium.dylib");
                #[cfg(target_os = "windows")]
                let pdfium_path = resource_dir.join("windows").join("pdfium.dll");
                #[cfg(not(any(target_os = "macos", target_os = "windows")))]
                let pdfium_path = resource_dir.join("linux").join("libpdfium.so");
                if pdfium_path.exists() {
                    std::env::set_var("PDFIUM_LIBRARY_PATH", pdfium_path);
                }
            }

            let db = init_db(app_dir)?;
            app.manage(db.clone());
            app.manage(CacheState::default());
            app.manage(library::LibraryScanState::default());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library::add_comic,
            library::list_comics,
            library::refresh_library,
            library::cancel_library_refresh,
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
            library::set_comics_read_state,
            library::remove_comics,
            library::remove_comic,
            reader::get_page_image,
            reader::get_thumbnail,
            settings::get_settings,
            settings::save_settings,
            settings::backup_library,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
