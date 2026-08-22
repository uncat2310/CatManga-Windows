use std::path::Path;

use tauri::State;

use crate::cache::{CacheState, CachedImage};
use crate::db::{get_page_source, DbState};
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
        return Err(AppError::InvalidPage(format!(
            "page {} out of range",
            page_index
        )));
    }

    let cache_key = format!("page:{}:{}", comic_id, page_index);
    if cache.get(&cache_key).map_err(AppError::Internal)?.is_some() {
        return Ok(format!("manga://page/{}/{}", comic_id, page_index));
    }

    let source = get_page_source(&db, comic_id, page_index)?;
    let key_lock = cache.key_lock(&cache_key).map_err(AppError::Internal)?;
    let key_guard = key_lock.lock().await;
    if cache.get(&cache_key).map_err(AppError::Internal)?.is_some() {
        return Ok(format!("manga://page/{}/{}", comic_id, page_index));
    }

    let result: Result<String, AppError> = async {
        let _decode_permit = cache
            .decode_permits()
            .acquire_owned()
            .await
            .map_err(|e| AppError::Internal(format!("Image decoder unavailable: {e}")))?;
        let bytes = tauri::async_runtime::spawn_blocking(move || {
            let accessed = crate::bookmark::start_accessing_bookmark(
                source.bookmark_data.as_deref(),
                Path::new(&source.file_path),
            )?;
            let format = ComicFormat::from_path(accessed.path())
                .ok_or_else(|| AppError::UnsupportedFormat(source.file_path.clone()))?;
            extract_page(format, accessed.path(), &source.page_path)
        })
        .await
        .map_err(|e| AppError::Internal(format!("Page extraction task failed: {e}")))??;

        crate::commands::library::validate_image(&bytes)?;
        let mime_type = infer_mime(&bytes);
        cache
            .insert(
                cache_key.clone(),
                CachedImage {
                    bytes: bytes.into(),
                    mime_type,
                },
            )
            .map_err(AppError::Internal)?;
        Ok(format!("manga://page/{}/{}", comic_id, page_index))
    }
    .await;
    drop(key_guard);
    result
}

#[tauri::command]
pub async fn get_thumbnail(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    comic_id: i64,
    thumbnail_size: u32,
) -> Result<String, AppError> {
    let thumbnail_size = thumbnail_size.clamp(96, 1024);
    let cache_key = format!("thumb:{}:{}", comic_id, thumbnail_size);
    if cache.get(&cache_key).map_err(AppError::Internal)?.is_some() {
        return Ok(format!("manga://thumb/{}/{}", comic_id, thumbnail_size));
    }

    let source = get_page_source(&db, comic_id, 0)?;
    let key_lock = cache.key_lock(&cache_key).map_err(AppError::Internal)?;
    let key_guard = key_lock.lock().await;
    if cache.get(&cache_key).map_err(AppError::Internal)?.is_some() {
        return Ok(format!("manga://thumb/{}/{}", comic_id, thumbnail_size));
    }

    let result: Result<String, AppError> = async {
        let _decode_permit = cache
            .decode_permits()
            .acquire_owned()
            .await
            .map_err(|e| AppError::Internal(format!("Image decoder unavailable: {e}")))?;
        let thumb = tauri::async_runtime::spawn_blocking(move || {
            let accessed = crate::bookmark::start_accessing_bookmark(
                source.bookmark_data.as_deref(),
                Path::new(&source.file_path),
            )?;
            let format = ComicFormat::from_path(accessed.path())
                .ok_or_else(|| AppError::UnsupportedFormat(source.file_path.clone()))?;
            let bytes = extract_page(format, accessed.path(), &source.page_path)?;
            crate::commands::library::generate_thumbnail(&bytes, thumbnail_size)
        })
        .await
        .map_err(|e| AppError::Internal(format!("Thumbnail task failed: {e}")))??;

        cache
            .insert(
                cache_key.clone(),
                CachedImage {
                    bytes: thumb.into(),
                    mime_type: "image/jpeg".to_string(),
                },
            )
            .map_err(AppError::Internal)?;
        Ok(format!("manga://thumb/{}/{}", comic_id, thumbnail_size))
    }
    .await;
    drop(key_guard);
    result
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
    } else if bytes.starts_with(b"BM") {
        "image/bmp".to_string()
    } else {
        "image/jpeg".to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::infer_mime;

    #[test]
    fn infer_mime_supports_bmp() {
        assert_eq!(infer_mime(b"BM1234"), "image/bmp");
    }
}
