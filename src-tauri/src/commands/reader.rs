use std::path::Path;

use tauri::State;

use crate::cache::{CacheState, CachedImage};
use crate::db::{get_page_source, DbState};
use crate::error::AppError;
use crate::parser::{extract_page, ComicFormat};

enum Render {
    Page(i64),
    Thumb(u32),
    PageThumb(i64, u32),
}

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
    load_image(&db, &cache, comic_id, Render::Page(page_index)).await
}

#[tauri::command]
pub async fn get_thumbnail(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    comic_id: i64,
    thumbnail_size: u32,
) -> Result<String, AppError> {
    load_image(
        &db,
        &cache,
        comic_id,
        Render::Thumb(thumbnail_size.clamp(96, 1024)),
    )
    .await
}

#[tauri::command]
pub async fn get_page_thumbnail(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    comic_id: i64,
    page_index: i64,
    thumbnail_size: u32,
) -> Result<String, AppError> {
    if page_index < 0 {
        return Err(AppError::InvalidPage(format!(
            "page {} out of range",
            page_index
        )));
    }
    load_image(
        &db,
        &cache,
        comic_id,
        Render::PageThumb(page_index, thumbnail_size.clamp(96, 512)),
    )
    .await
}

#[tauri::command]
pub fn release_reader_cache(cache: State<'_, CacheState>, comic_id: i64) -> Result<(), AppError> {
    cache
        .clear_prefix(&format!("page:{comic_id}:"))
        .map_err(AppError::Internal)?;
    cache
        .clear_prefix(&format!("pthumb:{comic_id}:"))
        .map_err(AppError::Internal)?;
    Ok(())
}

async fn load_image(
    db: &DbState,
    cache: &CacheState,
    id: i64,
    render: Render,
) -> Result<String, AppError> {
    let (key, url, index) = match render {
        Render::Page(i) => (
            format!("page:{id}:{i}"),
            format!("manga://page/{id}/{i}"),
            i,
        ),
        Render::Thumb(size) => (
            format!("thumb:{id}:{size}"),
            format!("manga://thumb/{id}/{size}"),
            0,
        ),
        Render::PageThumb(i, size) => (
            format!("pthumb:{id}:{i}:{size}"),
            format!("manga://pthumb/{id}/{i}/{size}"),
            i,
        ),
    };
    let cached = || {
        cache
            .get(&key)
            .map(|c| c.is_some())
            .map_err(AppError::Internal)
    };
    if cached()? {
        return Ok(url);
    }
    let lock = cache.key_lock(&key).map_err(AppError::Internal)?;
    let _guard = lock.lock().await;
    if cached()? {
        return Ok(url);
    }

    // Fast path for cover thumbnails: serve from persistent disk cache without re-decoding.
    if let Render::Thumb(size) = render {
        let disk_cache = cache.clone();
        let disk_hit =
            tauri::async_runtime::spawn_blocking(move || disk_cache.read_disk_thumb(id, size))
                .await
                .ok()
                .flatten();
        if let Some(image) = disk_hit {
            cache.insert(key, image).map_err(AppError::Internal)?;
            return Ok(url);
        }
    }

    let source = get_page_source(db, id, index)?;
    let _permit = cache
        .decode_permits()
        .acquire_owned()
        .await
        .map_err(|e| AppError::Internal(format!("Image decoder unavailable: {e}")))?;
    let disk_cache_for_write = cache.clone();
    let image = tauri::async_runtime::spawn_blocking(move || {
        let accessed = crate::bookmark::start_accessing_bookmark(
            source.bookmark_data.as_deref(),
            Path::new(&source.file_path),
        )?;
        let format = ComicFormat::from_path(accessed.path())
            .ok_or_else(|| AppError::UnsupportedFormat(source.file_path.clone()))?;
        let (bytes, mime_type) = match render {
            Render::Page(_) => {
                let bytes = extract_page(format, accessed.path(), &source.page_path)?;
                crate::commands::library::validate_image(&bytes)?;
                let mime_type = infer_mime(&bytes);
                (bytes, mime_type)
            }
            Render::Thumb(size) => {
                let bytes = crate::commands::library::thumbnail_from_file(
                    format,
                    accessed.path(),
                    &source.page_path,
                    size,
                )?;
                disk_cache_for_write.write_disk_thumb(id, size, &bytes);
                (bytes, "image/jpeg".to_string())
            }
            Render::PageThumb(_, size) => (
                crate::commands::library::thumbnail_from_file(
                    format,
                    accessed.path(),
                    &source.page_path,
                    size,
                )?,
                "image/jpeg".to_string(),
            ),
        };
        Ok::<_, AppError>(CachedImage {
            bytes: bytes.into(),
            mime_type,
        })
    })
    .await
    .map_err(|e| AppError::Internal(format!("Image processing task failed: {e}")))??;
    cache.insert(key, image).map_err(AppError::Internal)?;
    Ok(url)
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
