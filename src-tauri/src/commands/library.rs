use crate::parser::ComicFormat;
use std::collections::hash_map::DefaultHasher;
use std::collections::HashSet;
use std::fs::File;
use std::hash::{Hash, Hasher};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use image::GenericImageView;
use serde::Serialize;

use crate::bookmark;
use crate::cache::{CacheState, CachedImage};
use crate::db::{
    comic_exists_by_path, delete_comic, get_comic, get_comics, get_setting_i64,
    insert_comic_with_pages, list_availability_records, refresh_comic_content, update_availability,
    update_content_fingerprint, update_favorite, update_progress, DbState,
};
use crate::error::AppError;
use crate::parser::{detect_and_parse, extract_page, is_image_file};
use crate::types::{
    AddComicRequest, Collection, Comic, ComicFilter, LibraryFolder, LibraryStats,
    OpenComicResponse, Tag, UpdateComicMetadataRequest,
};
use tauri::{AppHandle, Emitter, State};

const MAX_IMAGE_DIMENSION: u32 = 20_000;
const MAX_IMAGE_ALLOC_BYTES: u64 = 256 * 1024 * 1024;
const FINGERPRINT_SAMPLE_BYTES: usize = 64 * 1024;
const RESOURCE_PROBE_CONCURRENCY: usize = 8;

#[derive(Default)]
pub struct LibraryScanState {
    running: AtomicBool,
    cancelled: AtomicBool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryScanProgress {
    completed: usize,
    total: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryScanResult {
    completed: usize,
    total: usize,
    added: usize,
    cancelled: bool,
}

#[tauri::command]
pub async fn add_comic(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    request: AddComicRequest,
) -> Result<Comic, AppError> {
    let id = import_comic(&db, &cache, request).await?;
    get_comic(&db, id)
}

// Success is the database commit. A cache fill is optional after that point.
pub(crate) async fn import_comic(
    db: &DbState,
    cache: &CacheState,
    request: AddComicRequest,
) -> Result<i64, AppError> {
    let path = PathBuf::from(&request.path);
    if !path.exists() {
        return Err(AppError::NotFound(request.path));
    }

    let canonical = std::fs::canonicalize(&path)?;
    let path_str = canonical.to_string_lossy().to_string();

    if comic_exists_by_path(db, &path_str)? {
        return Err(AppError::Internal(
            "Comic already exists in library".to_string(),
        ));
    }

    let canonical_for_parse = canonical.clone();
    let (format, mut new_comic, pages) =
        tauri::async_runtime::spawn_blocking(move || detect_and_parse(&canonical_for_parse))
            .await
            .map_err(|e| AppError::Internal(format!("Comic parsing task failed: {e}")))??;

    new_comic.content_fingerprint = Some(content_fingerprint(&canonical)?);

    if pages.is_empty() {
        return Err(AppError::Parse("No pages found in comic".to_string()));
    }

    // Create a security-scoped bookmark on macOS so the sandbox can re-access the file later.
    let bookmark_data = bookmark::create_bookmark(&canonical)?;
    new_comic.bookmark_data = (!bookmark_data.is_empty()).then_some(bookmark_data);

    // Validate and prepare the cover before inserting the database row. A failed cover decode
    // must not leave an apparently imported comic with no readable first page.
    let prepared_thumbnail = if let Some(first_page) = pages.first() {
        let thumbnail_size = get_setting_i64(db, "thumbnailSize", 300, 96, 1024)? as u32;
        let page_path = first_page.path.clone();
        let canonical_for_thumb = canonical.clone();
        let thumb = tauri::async_runtime::spawn_blocking(move || {
            thumbnail_from_file(format, &canonical_for_thumb, &page_path, thumbnail_size)
        })
        .await
        .map_err(|e| AppError::Internal(format!("Thumbnail task failed: {e}")))??;
        Some((thumbnail_size, thumb))
    } else {
        None
    };

    let comic_id = insert_comic_with_pages(db, &new_comic, &pages, request.collection_id)?;

    if let Some((thumbnail_size, thumb)) = prepared_thumbnail {
        cache.write_disk_thumb(comic_id, thumbnail_size, &thumb);
        let cache_key = format!("thumb:{}:{}", comic_id, thumbnail_size);
        let _ = cache.insert(
            cache_key,
            CachedImage {
                bytes: thumb.into(),
                mime_type: "image/jpeg".to_string(),
            },
        );
    }

    Ok(comic_id)
}

#[tauri::command]
pub async fn list_comics(
    db: State<'_, DbState>,
    filter: ComicFilter,
) -> Result<Vec<Comic>, AppError> {
    get_comics(&db, filter)
}

#[tauri::command]
pub async fn refresh_library(
    app: AppHandle,
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    scan: State<'_, LibraryScanState>,
) -> Result<LibraryScanResult, AppError> {
    if scan
        .running
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err(AppError::Internal(
            "A library refresh is already running".to_string(),
        ));
    }
    scan.cancelled.store(false, Ordering::Release);
    let result = refresh_library_inner(&app, &db, &cache, &scan).await;
    scan.running.store(false, Ordering::Release);
    result
}

#[tauri::command]
pub async fn list_library_folders(db: State<'_, DbState>) -> Result<Vec<LibraryFolder>, AppError> {
    crate::db::seed_library_folders_if_needed(&db)?;
    crate::db::list_library_folders(&db)
}

#[tauri::command]
pub async fn add_library_folder(
    db: State<'_, DbState>,
    path: String,
    collection_id: Option<i64>,
) -> Result<LibraryFolder, AppError> {
    let dir = PathBuf::from(&path);
    if !dir.is_dir() {
        return Err(AppError::NotFound(format!("目录不存在：{path}")));
    }
    let canonical = std::fs::canonicalize(&dir)?;
    let path_str = canonical.to_string_lossy().to_string();
    crate::db::upsert_library_folder(&db, &path_str, collection_id)
}

#[tauri::command]
pub async fn remove_library_folder(db: State<'_, DbState>, id: i64) -> Result<(), AppError> {
    crate::db::delete_library_folder(&db, id)
}

#[tauri::command]
pub async fn sync_library_folders(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    scan: State<'_, LibraryScanState>,
) -> Result<LibraryScanResult, AppError> {
    if scan
        .running
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Ok(LibraryScanResult {
            completed: 0,
            total: 0,
            added: 0,
            cancelled: false,
        });
    }
    scan.cancelled.store(false, Ordering::Release);
    let result = discover_and_import_watched_folders(&db, &cache, &scan).await;
    let cancelled = scan.cancelled.load(Ordering::Acquire);
    scan.running.store(false, Ordering::Release);
    let imported = result?;
    let added = imported.len();
    Ok(LibraryScanResult {
        completed: added,
        total: added,
        added,
        cancelled,
    })
}

async fn discover_and_import_watched_folders(
    db: &DbState,
    cache: &CacheState,
    scan: &LibraryScanState,
) -> Result<HashSet<i64>, AppError> {
    crate::db::seed_library_folders_if_needed(db)?;
    let folders = crate::db::list_library_folders(db)?;
    let mut imported_ids = HashSet::new();

    for folder in folders {
        if scan.cancelled.load(Ordering::Acquire) {
            break;
        }
        let root = PathBuf::from(&folder.path);
        if !root.is_dir() {
            continue;
        }
        let root_for_scan = root.clone();
        let discovered = tauri::async_runtime::spawn_blocking(move || {
            crate::sources::discover_books_in_path(&root_for_scan)
        })
        .await
        .map_err(|e| AppError::Internal(format!("Folder discovery task failed: {e}")))?;

        let Ok(candidates) = discovered else {
            continue;
        };

        for candidate in candidates {
            if scan.cancelled.load(Ordering::Acquire) {
                break;
            }
            let candidate_path = PathBuf::from(&candidate);
            let Ok(canonical) = std::fs::canonicalize(&candidate_path) else {
                continue;
            };
            let canonical_str = canonical.to_string_lossy().to_string();
            if comic_exists_by_path(db, &canonical_str)? {
                continue;
            }
            if let Ok(comic_id) = import_comic(
                db,
                cache,
                AddComicRequest {
                    path: canonical_str,
                    collection_id: folder.collection_id,
                },
            )
            .await
            {
                imported_ids.insert(comic_id);
            }
        }
    }

    Ok(imported_ids)
}

async fn refresh_library_inner(
    app: &AppHandle,
    db: &DbState,
    cache: &CacheState,
    scan: &LibraryScanState,
) -> Result<LibraryScanResult, AppError> {
    let imported_ids = discover_and_import_watched_folders(db, cache, scan).await?;
    let added = imported_ids.len();
    let records: Vec<_> = list_availability_records(db)?
        .into_iter()
        .filter(|record| !imported_ids.contains(&record.id))
        .collect();
    let total = records.len();
    let mut completed = 0;
    let mut last_emit = std::time::Instant::now();
    let _ = app.emit(
        "library-scan-progress",
        LibraryScanProgress { completed, total },
    );

    'batches: for batch in records.chunks(RESOURCE_PROBE_CONCURRENCY) {
        if scan.cancelled.load(Ordering::Acquire) {
            break;
        }
        let tasks: Vec<_> = batch
            .iter()
            .cloned()
            .map(|record| tauri::async_runtime::spawn_blocking(move || probe_resource(record)))
            .collect();
        for task in tasks {
            if scan.cancelled.load(Ordering::Acquire) {
                break 'batches;
            }
            let probe = task.await.map_err(|error| {
                AppError::Internal(format!("Resource probe task failed: {error}"))
            })?;
            apply_resource_probe(db, cache, probe).await?;
            completed += 1;
            if completed == total || last_emit.elapsed() >= std::time::Duration::from_millis(100) {
                last_emit = std::time::Instant::now();
                let _ = app.emit(
                    "library-scan-progress",
                    LibraryScanProgress { completed, total },
                );
            }
        }
    }
    Ok(LibraryScanResult {
        completed,
        total,
        added,
        cancelled: scan.cancelled.load(Ordering::Acquire),
    })
}

#[tauri::command]
pub fn cancel_library_refresh(scan: State<'_, LibraryScanState>) -> bool {
    let running = scan.running.load(Ordering::Acquire);
    if running {
        scan.cancelled.store(true, Ordering::Release);
    }
    running
}

async fn apply_resource_probe(
    db: &DbState,
    cache: &CacheState,
    probe: ResourceProbe,
) -> Result<(), AppError> {
    let resolved_path = probe
        .path
        .as_ref()
        .map(|path| path.to_string_lossy().to_string());
    update_availability(
        db,
        probe.id,
        resolved_path.as_deref(),
        probe.is_available,
        probe.error.as_deref(),
    )?;

    if !probe.is_available {
        clear_comic_cache(cache, probe.id)?;
        return Ok(());
    }

    let Some(path) = probe.path else {
        return Ok(());
    };
    let Some(fingerprint) = probe.fingerprint else {
        return Ok(());
    };
    if probe.previous_fingerprint.is_none() {
        update_content_fingerprint(db, probe.id, &fingerprint)?;
        return Ok(());
    }
    if probe.previous_fingerprint.as_deref() == Some(fingerprint.as_str()) {
        return Ok(());
    }

    // Page and thumbnail keys are based on comic id, so invalidate them before
    // replacing the page table. Otherwise the reader can display old bytes.
    clear_comic_cache(cache, probe.id)?;
    let parse_path = path.clone();
    let bookmark_data = probe.bookmark_data.clone();
    let parsed = tauri::async_runtime::spawn_blocking(move || {
        let accessed = bookmark::start_accessing_bookmark(bookmark_data.as_deref(), &parse_path)?;
        detect_and_parse(accessed.path())
    })
    .await
    .map_err(|error| AppError::Internal(format!("Comic refresh task failed: {error}")))?;
    match parsed {
        Ok((format, mut comic, pages)) if !pages.is_empty() => {
            comic.file_path = path.to_string_lossy().to_string();
            comic.format = format.to_string();
            comic.content_fingerprint = Some(fingerprint);
            refresh_comic_content(
                db,
                probe.id,
                &comic,
                &pages,
                comic.content_fingerprint.as_deref().unwrap_or_default(),
            )?;
        }
        Ok(_) => update_availability(
            db,
            probe.id,
            None,
            false,
            Some("Updated comic contains no readable pages"),
        )?,
        Err(error) => update_availability(
            db,
            probe.id,
            None,
            false,
            Some(&format!("Updated comic could not be parsed: {error}")),
        )?,
    }
    Ok(())
}

struct ResourceProbe {
    id: i64,
    previous_fingerprint: Option<String>,
    path: Option<PathBuf>,
    bookmark_data: Option<Vec<u8>>,
    is_available: bool,
    error: Option<String>,
    fingerprint: Option<String>,
}

fn probe_resource(record: crate::db::AvailabilityRecord) -> ResourceProbe {
    let previous_fingerprint = record.content_fingerprint.clone();
    let fallback = PathBuf::from(&record.file_path);
    match bookmark::start_accessing_bookmark(record.bookmark_data.as_deref(), &fallback) {
        Ok(accessed) => {
            let resolved = std::fs::canonicalize(accessed.path())
                .unwrap_or_else(|_| accessed.path().to_path_buf());
            // Keep `accessed` alive while reading the fingerprint. Sandboxed macOS builds
            // can lose permission as soon as the security-scoped guard is dropped.
            let probe = probe_accessible_path(record, previous_fingerprint, resolved);
            drop(accessed);
            probe
        }
        Err(_) if std::fs::metadata(&fallback).is_ok() => {
            let resolved = std::fs::canonicalize(&fallback).unwrap_or(fallback);
            probe_accessible_path(record, previous_fingerprint, resolved)
        }
        Err(error) => ResourceProbe {
            id: record.id,
            previous_fingerprint,
            path: None,
            bookmark_data: record.bookmark_data,
            is_available: false,
            error: Some(format!(
                "Resource is not accessible: {} ({error})",
                record.file_path
            )),
            fingerprint: None,
        },
    }
}

fn probe_accessible_path(
    record: crate::db::AvailabilityRecord,
    previous_fingerprint: Option<String>,
    path: PathBuf,
) -> ResourceProbe {
    let fingerprint = match content_fingerprint(&path) {
        Ok(fingerprint) => fingerprint,
        Err(error) => {
            return ResourceProbe {
                id: record.id,
                previous_fingerprint,
                path: Some(path.clone()),
                bookmark_data: record.bookmark_data,
                is_available: false,
                error: Some(format!(
                    "Resource could not be inspected: {} ({error})",
                    path.display()
                )),
                fingerprint: None,
            };
        }
    };
    ResourceProbe {
        id: record.id,
        previous_fingerprint,
        fingerprint: Some(fingerprint),
        path: Some(path),
        bookmark_data: record.bookmark_data,
        is_available: true,
        error: None,
    }
}

#[tauri::command]
pub async fn list_collections(db: State<'_, DbState>) -> Result<Vec<Collection>, AppError> {
    crate::db::list_collections(&db)
}

#[tauri::command]
pub async fn create_collection(
    db: State<'_, DbState>,
    name: String,
) -> Result<Collection, AppError> {
    crate::db::create_collection(&db, &name)
}

#[tauri::command]
pub async fn rename_collection(
    db: State<'_, DbState>,
    id: i64,
    name: String,
) -> Result<(), AppError> {
    crate::db::rename_collection(&db, id, &name)
}

#[tauri::command]
pub async fn delete_collection(db: State<'_, DbState>, id: i64) -> Result<(), AppError> {
    crate::db::delete_collection(&db, id)
}

#[tauri::command]
pub async fn move_comics_to_collection(
    db: State<'_, DbState>,
    comic_ids: Vec<i64>,
    collection_id: Option<i64>,
) -> Result<(), AppError> {
    crate::db::move_comics_to_collection(&db, &comic_ids, collection_id)
}

#[tauri::command]
pub async fn list_tags(db: State<'_, DbState>) -> Result<Vec<Tag>, AppError> {
    crate::db::list_tags(&db)
}

#[tauri::command]
pub async fn create_tag(db: State<'_, DbState>, name: String) -> Result<Tag, AppError> {
    crate::db::create_tag(&db, &name)
}

#[tauri::command]
pub async fn rename_tag(db: State<'_, DbState>, id: i64, name: String) -> Result<(), AppError> {
    crate::db::rename_tag(&db, id, &name)
}

#[tauri::command]
pub async fn delete_tag(db: State<'_, DbState>, id: i64) -> Result<(), AppError> {
    crate::db::delete_tag(&db, id)
}

#[tauri::command]
pub async fn set_comic_tags(
    db: State<'_, DbState>,
    comic_id: i64,
    tag_ids: Vec<i64>,
) -> Result<(), AppError> {
    crate::db::set_comic_tags(&db, comic_id, &tag_ids)
}

#[tauri::command]
pub async fn add_tag_to_comics(
    db: State<'_, DbState>,
    comic_ids: Vec<i64>,
    tag_id: i64,
) -> Result<(), AppError> {
    crate::db::add_tag_to_comics(&db, &comic_ids, tag_id)
}

#[tauri::command]
pub async fn remove_tag_from_comics(
    db: State<'_, DbState>,
    comic_ids: Vec<i64>,
    tag_id: i64,
) -> Result<(), AppError> {
    crate::db::remove_tag_from_comics(&db, &comic_ids, tag_id)
}

#[tauri::command]
pub async fn get_comic_command(
    db: State<'_, DbState>,
    id: i64,
) -> Result<OpenComicResponse, AppError> {
    let comic = get_comic(&db, id)?;
    Ok(OpenComicResponse { comic })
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
pub async fn update_comic_metadata(
    db: State<'_, DbState>,
    request: UpdateComicMetadataRequest,
) -> Result<Comic, AppError> {
    crate::db::update_comic_metadata(
        &db,
        request.id,
        &request.title,
        request.author.as_deref(),
        request.description.as_deref(),
        request.is_manga,
    )
}

#[tauri::command]
pub async fn get_comic_collection_ids(
    db: State<'_, DbState>,
    comic_id: i64,
) -> Result<Vec<i64>, AppError> {
    crate::db::get_comic_collection_ids(&db, comic_id)
}

#[tauri::command]
pub async fn get_library_stats(db: State<'_, DbState>) -> Result<LibraryStats, AppError> {
    crate::db::get_library_stats(&db)
}

#[tauri::command]
pub async fn reveal_comic_in_explorer(db: State<'_, DbState>, id: i64) -> Result<(), AppError> {
    let comic = get_comic(&db, id)?;
    let path = PathBuf::from(&comic.file_path);
    if !path.exists() {
        return Err(AppError::NotFound(format!(
            "文件或目录不存在：{}",
            comic.file_path
        )));
    }
    #[cfg(target_os = "windows")]
    {
        let mut command = std::process::Command::new("explorer");
        if path.is_dir() {
            command.arg(&path);
        } else {
            command.arg(format!("/select,{}", path.display()));
        }
        command
            .spawn()
            .map_err(|e| AppError::Internal(format!("无法打开文件资源管理器：{e}")))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(&path)
            .spawn()
            .map_err(|e| AppError::Internal(format!("无法在访达中显示：{e}")))?;
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let target = if path.is_dir() {
            path.as_path()
        } else {
            path.parent().unwrap_or(path.as_path())
        };
        std::process::Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| AppError::Internal(format!("无法打开文件管理器：{e}")))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn set_comics_read_state(
    db: State<'_, DbState>,
    comic_ids: Vec<i64>,
    read_state: String,
) -> Result<(), AppError> {
    crate::db::set_comics_read_state(&db, &comic_ids, &read_state)
}

#[tauri::command]
pub async fn remove_comics(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    comic_ids: Vec<i64>,
) -> Result<(), AppError> {
    crate::db::delete_comics(&db, &comic_ids)?;
    for comic_id in comic_ids {
        clear_comic_cache(&cache, comic_id)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn remove_comic(
    db: State<'_, DbState>,
    cache: State<'_, CacheState>,
    id: i64,
) -> Result<(), AppError> {
    delete_comic(&db, id)?;
    clear_comic_cache(&cache, id)?;
    Ok(())
}

fn clear_comic_cache(cache: &CacheState, comic_id: i64) -> Result<(), AppError> {
    cache
        .clear_prefix(&format!("page:{comic_id}:"))
        .map_err(AppError::Internal)?;
    cache
        .clear_prefix(&format!("thumb:{comic_id}:"))
        .map_err(AppError::Internal)?;
    cache
        .clear_prefix(&format!("pthumb:{comic_id}:"))
        .map_err(AppError::Internal)?;
    cache.clear_disk_thumbs(comic_id);
    Ok(())
}

pub fn thumbnail_from_file(
    format: ComicFormat,
    path: &Path,
    page_path: &str,
    max_size: u32,
) -> Result<Vec<u8>, AppError> {
    if format == ComicFormat::Pdf {
        return thumbnail(crate::parser::pdf::render_page(path, page_path)?, max_size);
    }
    let bytes = extract_page(format, path, page_path)?;
    generate_thumbnail(&bytes, max_size)
}

fn generate_thumbnail(bytes: &[u8], max_size: u32) -> Result<Vec<u8>, AppError> {
    thumbnail(decode_image_limited(bytes)?, max_size)
}

fn thumbnail(img: image::DynamicImage, max_size: u32) -> Result<Vec<u8>, AppError> {
    use image::imageops::FilterType;
    let (w, h) = img.dimensions();
    if w == 0 || h == 0 {
        return crate::parser::encode_jpeg(&img);
    }
    let ratio = w as f32 / h as f32;
    let (nw, nh) = if w > h {
        (max_size, ((max_size as f32 / ratio) as u32).max(1))
    } else {
        (((max_size as f32 * ratio) as u32).max(1), max_size)
    };
    crate::parser::encode_jpeg(&img.resize(nw, nh, FilterType::CatmullRom))
}

pub fn validate_image(bytes: &[u8]) -> Result<(), AppError> {
    let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| AppError::Parse(format!("Failed to inspect image: {e}")))?;
    reader.limits(image_limits());
    reader
        .into_dimensions()
        .map_err(|e| AppError::Parse(format!("Invalid or oversized image: {e}")))?;
    Ok(())
}

fn decode_image_limited(bytes: &[u8]) -> Result<image::DynamicImage, AppError> {
    let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| AppError::Parse(format!("Failed to inspect image: {e}")))?;
    reader.limits(image_limits());
    reader
        .decode()
        .map_err(|e| AppError::Parse(format!("Failed to decode image: {e}")))
}

fn image_limits() -> image::Limits {
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(MAX_IMAGE_DIMENSION);
    limits.max_image_height = Some(MAX_IMAGE_DIMENSION);
    limits.max_alloc = Some(MAX_IMAGE_ALLOC_BYTES);
    limits
}

fn content_fingerprint(path: &Path) -> Result<String, AppError> {
    let mut hasher = DefaultHasher::new();
    if path.is_dir() {
        let mut files = Vec::new();
        collect_file_metadata(path, path, &mut files)?;
        files.sort();
        files.hash(&mut hasher);
    } else {
        hash_file_metadata(path, path.parent().unwrap_or(path), &mut hasher)?;
    }
    Ok(format!("{:016x}", hasher.finish()))
}

fn collect_file_metadata(
    root: &Path,
    current: &Path,
    out: &mut Vec<(String, u64, u128, u64)>,
) -> Result<(), AppError> {
    for entry in std::fs::read_dir(current)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        if file_type.is_dir() {
            collect_file_metadata(root, &path, out)?;
        } else if file_type.is_file() && should_fingerprint_folder_file(&path) {
            let metadata = entry.metadata()?;
            let modified = metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|duration| duration.as_nanos())
                .unwrap_or_default();
            let content_hash = if path
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.eq_ignore_ascii_case("ComicInfo.xml"))
            {
                sampled_content_hash(&path, metadata.len())?
            } else {
                0
            };
            out.push((
                path.strip_prefix(root)
                    .unwrap_or(&path)
                    .to_string_lossy()
                    .to_string(),
                metadata.len(),
                modified,
                content_hash,
            ));
        }
    }
    Ok(())
}

fn hash_file_metadata(
    path: &Path,
    root: &Path,
    hasher: &mut DefaultHasher,
) -> Result<(), AppError> {
    let metadata = std::fs::metadata(path)?;
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .hash(hasher);
    metadata.len().hash(hasher);
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_nanos())
        .unwrap_or_default()
        .hash(hasher);
    sampled_content_hash(path, metadata.len())?.hash(hasher);
    Ok(())
}

fn should_fingerprint_folder_file(path: &Path) -> bool {
    is_image_file(path)
        || path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case("ComicInfo.xml"))
}

fn sampled_content_hash(path: &Path, size: u64) -> Result<u64, AppError> {
    let mut file = File::open(path)?;
    let sample_size = FINGERPRINT_SAMPLE_BYTES as u64;
    let mut hasher = DefaultHasher::new();

    if size <= sample_size.saturating_mul(2) {
        let mut bytes = Vec::with_capacity(size as usize);
        file.read_to_end(&mut bytes)?;
        bytes.hash(&mut hasher);
    } else {
        let mut first = vec![0; FINGERPRINT_SAMPLE_BYTES];
        file.read_exact(&mut first)?;
        first.hash(&mut hasher);

        file.seek(SeekFrom::End(-(FINGERPRINT_SAMPLE_BYTES as i64)))?;
        let mut last = vec![0; FINGERPRINT_SAMPLE_BYTES];
        file.read_exact(&mut last)?;
        last.hash(&mut hasher);
    }

    Ok(hasher.finish())
}

#[cfg(test)]
mod tests {
    use super::{
        clear_comic_cache, content_fingerprint, generate_thumbnail, probe_accessible_path,
        validate_image,
    };
    use crate::cache::{CacheState, CachedImage};
    use crate::db::AvailabilityRecord;
    use crate::parser::{detect_and_parse, extract_page};
    use std::path::Path;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn fingerprint_changes_when_same_sized_content_changes() {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        let path = std::env::temp_dir().join(format!("mangaviewer-fingerprint-{unique}.cbz"));
        std::fs::write(&path, b"first-content").expect("write first content");
        let first = content_fingerprint(&path).expect("fingerprint first content");

        std::fs::write(&path, b"other-content").expect("write second content");
        let second = content_fingerprint(&path).expect("fingerprint second content");
        std::fs::remove_file(&path).expect("remove test file");

        assert_ne!(first, second);
    }

    #[test]
    fn comic_cache_invalidation_clears_pages_and_thumbnails() {
        let cache = CacheState::default();
        let image = CachedImage {
            bytes: vec![1, 2, 3].into(),
            mime_type: "image/jpeg".to_string(),
        };
        cache
            .insert("page:7:0".to_string(), image.clone())
            .expect("cache page");
        cache
            .insert("thumb:7:300".to_string(), image.clone())
            .expect("cache thumbnail");
        cache
            .insert("page:8:0".to_string(), image)
            .expect("cache other page");

        clear_comic_cache(&cache, 7).expect("clear comic cache");

        assert!(cache.get("page:7:0").expect("read page cache").is_none());
        assert!(cache
            .get("thumb:7:300")
            .expect("read thumbnail cache")
            .is_none());
        assert!(cache.get("page:8:0").expect("read other cache").is_some());
    }

    #[test]
    fn fingerprint_read_errors_mark_resources_unavailable() {
        let path = std::env::temp_dir().join(format!(
            "mangaviewer-missing-fingerprint-{}.cbz",
            std::process::id()
        ));
        let probe = probe_accessible_path(
            AvailabilityRecord {
                id: 9,
                file_path: path.to_string_lossy().to_string(),
                bookmark_data: None,
                content_fingerprint: Some("old".to_string()),
            },
            Some("old".to_string()),
            path,
        );

        assert!(!probe.is_available);
        assert!(probe
            .error
            .as_deref()
            .is_some_and(|error| error.contains("could not be inspected")));
    }

    #[test]
    #[ignore = "requires MANGAVIEWER_REAL_FIXTURES with local PDF/CBZ paths"]
    fn real_fixture_import_pipeline() {
        let paths = std::env::var_os("MANGAVIEWER_REAL_FIXTURES")
            .expect("set MANGAVIEWER_REAL_FIXTURES to one or more fixture paths");

        for path in std::env::split_paths(&paths) {
            let (format, comic, pages) = detect_and_parse(&path).expect("parse fixture");
            assert!(!pages.is_empty(), "{} has no pages", path.display());
            assert!(comic.page_count > 0, "{} reports no pages", path.display());

            let sample_indices = [0, pages.len() / 2, pages.len() - 1];
            for page_index in sample_indices {
                let page = &pages[page_index];
                let bytes = extract_page(format, Path::new(&comic.file_path), &page.path)
                    .expect("extract sampled page");
                validate_image(&bytes).expect("validate sampled page");
                let thumbnail = generate_thumbnail(&bytes, 300).expect("generate thumbnail");
                validate_image(&thumbnail).expect("validate thumbnail");
            }
        }
    }
}

#[cfg(test)]
mod fingerprint_counterexample {
    #[test]
    fn edge_samples_are_identical_after_a_middle_only_edit() {
        use std::io::{Seek, SeekFrom, Write};
        let mut f = tempfile::NamedTempFile::new().unwrap();
        let length = 3 * super::FINGERPRINT_SAMPLE_BYTES;
        f.write_all(&vec![0u8; length]).unwrap();
        f.flush().unwrap();
        let before = super::sampled_content_hash(f.path(), length as u64).unwrap();
        f.seek(SeekFrom::Start(super::FINGERPRINT_SAMPLE_BYTES as u64 + 1))
            .unwrap();
        f.write_all(&[1]).unwrap();
        f.flush().unwrap();
        assert_eq!(
            before,
            super::sampled_content_hash(f.path(), length as u64).unwrap()
        );
    }
}
