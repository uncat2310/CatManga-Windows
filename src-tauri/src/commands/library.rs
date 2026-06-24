use std::path::PathBuf;

use image::GenericImageView;

use crate::bookmark;
use crate::cache::{CacheState, CachedImage};
use crate::db::{
    comic_exists_by_path, delete_comic, get_comic, get_comics, get_pages, get_setting_i64,
    insert_comic_with_pages, update_favorite, update_progress, DbState,
};
use crate::error::AppError;
use crate::parser::{detect_and_parse, extract_page};
use crate::types::{AddComicRequest, Comic, ComicFilter, OpenComicResponse};
use tauri::State;

#[tauri::command]
pub async fn add_comic(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    request: AddComicRequest,
) -> Result<Comic, AppError> {
    let path = PathBuf::from(&request.path);
    if !path.exists() {
        return Err(AppError::NotFound(request.path));
    }

    let canonical = std::fs::canonicalize(&path)?;
    let path_str = canonical.to_string_lossy().to_string();

    if comic_exists_by_path(&db, &path_str)? {
        return Err(AppError::Internal(
            "Comic already exists in library".to_string(),
        ));
    }

    let canonical_for_parse = canonical.clone();
    let (format, mut new_comic, pages) =
        tauri::async_runtime::spawn_blocking(move || detect_and_parse(&canonical_for_parse))
            .await
            .map_err(|e| AppError::Internal(format!("Comic parsing task failed: {e}")))??;

    if pages.is_empty() {
        return Err(AppError::Parse("No pages found in comic".to_string()));
    }

    // Create a security-scoped bookmark on macOS so the sandbox can re-access the file later.
    new_comic.bookmark_data = bookmark::create_bookmark(&canonical).ok();

    let comic_id = insert_comic_with_pages(&db, &new_comic, &pages, request.collection_id)?;

    // Generate thumbnail for first page
    if let Some(first_page) = pages.first() {
        let thumbnail_size = get_setting_i64(&db, "thumbnailSize", 300, 96, 1024)? as u32;
        let page_path = first_page.path.clone();
        let canonical_for_thumb = canonical.clone();
        if let Ok(thumb) = tauri::async_runtime::spawn_blocking(move || {
            let bytes = extract_page(format, &canonical_for_thumb, &page_path)?;
            generate_thumbnail(&bytes, thumbnail_size)
        })
        .await
        .map_err(|e| AppError::Internal(format!("Thumbnail task failed: {e}")))?
        {
            let cache_key = format!("thumb:{}", comic_id);
            cache
                .0
                .lock()
                .map_err(|e| AppError::Internal(e.to_string()))?
                .insert(
                    cache_key,
                    CachedImage {
                        bytes: thumb,
                        mime_type: "image/jpeg".to_string(),
                    },
                );
        }
    }

    get_comic(&db, comic_id)
}

#[tauri::command]
pub async fn list_comics(
    db: State<'_, DbState>,
    filter: ComicFilter,
) -> Result<Vec<Comic>, AppError> {
    get_comics(&db, filter)
}

#[tauri::command]
pub async fn get_comic_command(
    db: State<'_, DbState>,
    id: i64,
) -> Result<OpenComicResponse, AppError> {
    let comic = get_comic(&db, id)?;
    let pages = get_pages(&db, id)?;
    Ok(OpenComicResponse { comic, pages })
}

#[tauri::command]
pub async fn update_reading_progress(
    db: State<'_, DbState>,
    comic_id: i64,
    current_page: i64,
) -> Result<(), AppError> {
    update_progress(&db, comic_id, current_page)
}

#[tauri::command]
pub async fn set_favorite(
    db: State<'_, DbState>,
    comic_id: i64,
    favorite: bool,
) -> Result<(), AppError> {
    update_favorite(&db, comic_id, favorite)
}

#[tauri::command]
pub async fn remove_comic(db: State<'_, DbState>, id: i64) -> Result<(), AppError> {
    delete_comic(&db, id)
}

pub fn generate_thumbnail(bytes: &[u8], max_size: u32) -> Result<Vec<u8>, AppError> {
    use image::imageops::FilterType;

    let img = image::load_from_memory(bytes)
        .map_err(|e| AppError::Parse(format!("Failed to decode image: {}", e)))?;
    let (w, h) = img.dimensions();
    let ratio = w as f32 / h as f32;
    let (nw, nh) = if w > h {
        (max_size, (max_size as f32 / ratio) as u32)
    } else {
        ((max_size as f32 * ratio) as u32, max_size)
    };
    let thumb = img.resize(nw, nh, FilterType::Lanczos3);
    let mut out = Vec::new();
    thumb
        .write_to(
            &mut std::io::Cursor::new(&mut out),
            image::ImageFormat::Jpeg,
        )
        .map_err(|e| AppError::Internal(e.to_string()))?;
    Ok(out)
}
