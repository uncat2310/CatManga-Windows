use std::path::PathBuf;

use tauri::State;

use crate::cache::{CacheState, CachedImage};
use crate::db::{get_comic, get_pages, DbState};
use crate::error::AppError;
use crate::parser::{extract_page, ComicFormat};

#[tauri::command]
pub async fn get_page_image(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    comic_id: i64,
    page_index: i64,
) -> Result<String, AppError> {
    if page_index < 0 {
        return Err(AppError::InvalidPage(format!("page {} out of range", page_index)));
    }

    let comic = get_comic(&db, comic_id)?;
    let pages = get_pages(&db, comic_id)?;
    let page = pages
        .get(page_index as usize)
        .ok_or_else(|| AppError::InvalidPage(format!("page {} out of range", page_index)))?;

    let cache_key = format!("page:{}:{}", comic_id, page_index);
    {
        let mut c = cache.0.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        if c.get(&cache_key).is_some() {
            return Ok(format!("manga://page/{}/{}", comic_id, page_index));
        }
    }

    let format = ComicFormat::from_path(PathBuf::from(&comic.file_path).as_path())
        .ok_or_else(|| AppError::UnsupportedFormat(comic.file_path.clone()))?;
    let bytes = extract_page(format, PathBuf::from(&comic.file_path).as_path(), &page.path)?;

    let mime_type = infer_mime(&bytes);
    cache
        .0
        .lock()
        .map_err(|e| AppError::Internal(e.to_string()))?
        .insert(cache_key, CachedImage { bytes, mime_type });

    Ok(format!("manga://page/{}/{}", comic_id, page_index))
}

#[tauri::command]
pub async fn get_thumbnail(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    comic_id: i64,
) -> Result<String, AppError> {
    let cache_key = format!("thumb:{}", comic_id);
    {
        let mut c = cache.0.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        if c.get(&cache_key).is_some() {
            return Ok(format!("manga://thumb/{}", comic_id));
        }
    }

    let comic = get_comic(&db, comic_id)?;
    let pages = get_pages(&db, comic_id)?;
    let page = pages.first().ok_or_else(|| AppError::NotFound("No pages".to_string()))?;

    let format = ComicFormat::from_path(PathBuf::from(&comic.file_path).as_path())
        .ok_or_else(|| AppError::UnsupportedFormat(comic.file_path.clone()))?;
    let bytes = extract_page(format, PathBuf::from(&comic.file_path).as_path(), &page.path)?;
    let thumb = crate::commands::library::generate_thumbnail(&bytes, 300)?;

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
    Ok(format!("manga://thumb/{}", comic_id))
}

fn infer_mime(bytes: &[u8]) -> String {
    if bytes.starts_with(b"\x89PNG") {
        "image/png".to_string()
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        "image/jpeg".to_string()
    } else if bytes.starts_with(b"RIFF") {
        "image/webp".to_string()
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        "image/gif".to_string()
    } else {
        "image/jpeg".to_string()
    }
}
