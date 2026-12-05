use rusqlite::{params, params_from_iter, types::Value, Connection, OptionalExtension};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

pub mod migrations;
pub mod models;

use crate::error::AppError;
#[cfg(test)]
use crate::types::Page;
use crate::types::{Collection, Comic, ComicFilter, LibraryFolder, LibraryStats, NamedCount, Tag};
use models::*;

pub type DbState = Arc<Mutex<Connection>>;

#[derive(Debug)]
pub struct PageSource {
    pub file_path: String,
    pub page_path: String,
    pub bookmark_data: Option<Vec<u8>>,
}

#[derive(Debug, Clone)]
pub struct AvailabilityRecord {
    pub id: i64,
    pub file_path: String,
    pub bookmark_data: Option<Vec<u8>>,
    pub content_fingerprint: Option<String>,
}

pub fn init_db(app_dir: PathBuf) -> Result<DbState, AppError> {
    let db_path = app_dir.join("library.db");
    let conn = Connection::open(db_path)?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA temp_store = MEMORY;
         PRAGMA cache_size = -16000;",
    )?;
    migrations::run_migrations(&conn)?;
    Ok(Arc::new(Mutex::new(conn)))
}

pub fn get_comics(db: &DbState, filter: ComicFilter) -> Result<Vec<Comic>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;

    let mut conditions: Vec<&str> = Vec::new();
    let mut query_params: Vec<Value> = Vec::new();

    if let Some(q) = filter.query {
        let pattern = Value::Text(format!("%{}%", escape_like_pattern(&q)));
        conditions.push(
            "(
                lower(coalesce(title, '') || ' ' || coalesce(author, '') || ' ' || coalesce(description, '')) LIKE lower(?) ESCAPE '\\'
                OR id IN (
                    SELECT comic_tags.comic_id
                    FROM comic_tags
                    JOIN tags ON tags.id = comic_tags.tag_id
                    WHERE lower(tags.name) LIKE lower(?) ESCAPE '\\'
                )
            )",
        );
        query_params.push(pattern.clone());
        query_params.push(pattern);
    }

    if let Some(collection_id) = filter.collection_id {
        conditions.push("id IN (SELECT comic_id FROM comic_collections WHERE collection_id = ?)");
        query_params.push(Value::Integer(collection_id));
    }

    if let Some(tag_id) = filter.tag_id {
        conditions.push("id IN (SELECT comic_id FROM comic_tags WHERE tag_id = ?)");
        query_params.push(Value::Integer(tag_id));
    }

    match filter.status.as_deref() {
        Some("reading") => {
            conditions.push("last_read_at IS NOT NULL AND current_page < page_count - 1")
        }
        Some("unread") => conditions.push("last_read_at IS NULL"),
        Some("finished") => conditions
            .push("last_read_at IS NOT NULL AND page_count > 0 AND current_page >= page_count - 1"),
        Some("favorite") => conditions.push("is_favorite = 1"),
        _ => {}
    }

    let sort_by = match filter.sort_by.as_deref() {
        Some("title") => "title",
        Some("updated") => "updated_at",
        Some("lastRead") | Some("last_read") => "last_read_at",
        Some("progress") => "CASE WHEN page_count > 0 AND last_read_at IS NOT NULL THEN CAST(current_page + 1 AS REAL) / page_count ELSE 0 END",
        _ => "created_at",
    };
    let sort_order = if filter.sort_order.as_deref() == Some("asc") {
        "ASC"
    } else {
        "DESC"
    };

    let where_clause = if conditions.is_empty() {
        "1 = 1".to_string()
    } else {
        conditions.join(" AND ")
    };

    let sql = format!(
        "SELECT {COMIC_COLUMNS} FROM comics WHERE {} ORDER BY {} {}",
        where_clause, sort_by, sort_order
    );

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(query_params.iter()), comic_from_row)?;
    let mut comics = Vec::new();
    for row in rows {
        comics.push(row?);
    }
    drop(stmt);
    if comics.is_empty() {
        return Ok(comics);
    }
    let mut tags_by_comic = get_comic_tags_batch(&conn, &comics)?;
    for comic in &mut comics {
        comic.tags = tags_by_comic.remove(&comic.id).unwrap_or_default();
    }
    Ok(comics)
}

fn get_comic_tags_batch(
    conn: &Connection,
    comics: &[Comic],
) -> Result<HashMap<i64, Vec<String>>, AppError> {
    // Small/filtered shelves use the comic_id index. Prefer a sequential scan for large full shelves.
    let ids: Vec<i64> = if comics.len() <= 256 {
        comics.iter().map(|c| c.id).collect()
    } else {
        Vec::new()
    };
    let predicate = if ids.is_empty() {
        String::new()
    } else {
        format!(
            "WHERE comic_tags.comic_id IN ({})",
            std::iter::repeat_n("?", ids.len())
                .collect::<Vec<_>>()
                .join(",")
        )
    };
    let mut stmt=conn.prepare_cached(&format!("SELECT comic_tags.comic_id, tags.name FROM tags JOIN comic_tags ON comic_tags.tag_id = tags.id {predicate} ORDER BY comic_tags.comic_id, tags.name COLLATE NOCASE"))?;
    let mut by_comic: HashMap<i64, Vec<String>> = HashMap::new();
    for row in stmt.query_map(params_from_iter(ids), |row| {
        Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
    })? {
        let (id, tag) = row?;
        by_comic.entry(id).or_default().push(tag);
    }
    Ok(by_comic)
}

fn escape_like_pattern(value: &str) -> String {
    let mut escaped = String::with_capacity(value.len());
    for ch in value.chars() {
        if matches!(ch, '\\' | '%' | '_') {
            escaped.push('\\');
        }
        escaped.push(ch);
    }
    escaped
}

const COMIC_COLUMNS: &str = "id, title, author, description, cover_path, file_path, format, page_count, current_page, is_manga, is_favorite, created_at, updated_at, last_read_at, is_available, availability_error";
fn comic_from_row(row: &rusqlite::Row) -> rusqlite::Result<Comic> {
    Ok(Comic {
        id: row.get(0)?,
        title: row.get(1)?,
        author: row.get(2)?,
        description: row.get(3)?,
        cover_path: row.get(4)?,
        file_path: row.get(5)?,
        format: row.get(6)?,
        page_count: row.get(7)?,
        current_page: row.get(8)?,
        is_manga: row.get(9)?,
        is_favorite: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
        last_read_at: row.get(13)?,
        is_available: row.get(14)?,
        availability_error: row.get(15)?,
        tags: Vec::new(),
    })
}

pub fn get_comic(db: &DbState, id: i64) -> Result<Comic, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt =
        conn.prepare_cached(&format!("SELECT {COMIC_COLUMNS} FROM comics WHERE id = ?1"))?;
    let comic = stmt
        .query_row([id], comic_from_row)
        .map_err(|_| AppError::NotFound(format!("Comic {} not found", id)))?;
    let mut comic = comic;
    comic.tags = get_comic_tags_from_connection(&conn, comic.id)?;
    Ok(comic)
}

fn get_comic_tags_from_connection(
    conn: &Connection,
    comic_id: i64,
) -> Result<Vec<String>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT tags.name FROM tags JOIN comic_tags ON comic_tags.tag_id = tags.id WHERE comic_tags.comic_id = ?1 ORDER BY tags.name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([comic_id], |row| row.get::<_, String>(0))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn list_availability_records(db: &DbState) -> Result<Vec<AvailabilityRecord>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt =
        conn.prepare("SELECT id, file_path, bookmark_data, content_fingerprint FROM comics")?;
    let rows = stmt.query_map([], |row| {
        Ok(AvailabilityRecord {
            id: row.get(0)?,
            file_path: row.get(1)?,
            bookmark_data: row.get(2)?,
            content_fingerprint: row.get(3)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn update_availability(
    db: &DbState,
    id: i64,
    file_path: Option<&str>,
    is_available: bool,
    availability_error: Option<&str>,
) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    if let Some(file_path) = file_path {
        conn.execute(
            "UPDATE comics SET file_path = ?1, is_available = ?2, availability_error = ?3, updated_at = datetime('now') WHERE id = ?4 AND (file_path IS NOT ?1 OR is_available IS NOT ?2 OR availability_error IS NOT ?3)",
            params![file_path, is_available, availability_error, id],
        )?;
    } else {
        conn.execute(
            "UPDATE comics SET is_available = ?1, availability_error = ?2, updated_at = datetime('now') WHERE id = ?3 AND (is_available IS NOT ?1 OR availability_error IS NOT ?2)",
            params![is_available, availability_error, id],
        )?;
    }
    Ok(())
}

pub fn update_content_fingerprint(
    db: &DbState,
    id: i64,
    content_fingerprint: &str,
) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute(
        "UPDATE comics SET content_fingerprint = ?1 WHERE id = ?2",
        params![content_fingerprint, id],
    )?;
    Ok(())
}

pub fn refresh_comic_content(
    db: &DbState,
    comic_id: i64,
    comic: &NewComic,
    pages: &[NewPage],
    content_fingerprint: &str,
) -> Result<(), AppError> {
    verify_new_pages(comic, pages)?;
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let old_page_count: i64 = conn
        .query_row(
            "SELECT page_count FROM comics WHERE id = ?1",
            [comic_id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Comic {comic_id} not found")))?;
    let old_current_page: i64 = conn.query_row(
        "SELECT current_page FROM comics WHERE id = ?1",
        [comic_id],
        |row| row.get(0),
    )?;
    let old_page_path: Option<String> = conn
        .query_row(
            "SELECT path FROM pages WHERE comic_id = ?1 AND idx = ?2",
            params![comic_id, old_current_page],
            |row| row.get(0),
        )
        .optional()?;
    let migrated_page = old_page_path
        .and_then(|path| {
            pages
                .iter()
                .find(|page| page.path == path)
                .map(|page| page.index)
        })
        .unwrap_or_else(|| {
            if old_page_count <= 1 || pages.is_empty() {
                0
            } else {
                ((old_current_page as f64 / (old_page_count - 1) as f64) * (pages.len() - 1) as f64)
                    .round() as i64
            }
        })
        .clamp(0, pages.len().saturating_sub(1) as i64);

    let mut tag_names = get_comic_tags_from_connection(&conn, comic_id)?;
    for tag_name in &comic.tags {
        if !tag_names
            .iter()
            .any(|existing| existing.eq_ignore_ascii_case(tag_name))
        {
            tag_names.push(tag_name.clone());
        }
    }

    let tx = conn.transaction()?;
    let updated = tx.execute(
        "UPDATE comics SET title = ?1, author = ?2, description = ?3, cover_path = ?4, format = ?5, page_count = ?6, current_page = ?7, is_manga = ?8, is_available = 1, availability_error = NULL, content_fingerprint = ?9, updated_at = datetime('now') WHERE id = ?10",
        params![
            comic.title,
            comic.author,
            comic.description,
            comic.cover_path,
            comic.format,
            comic.page_count,
            migrated_page,
            comic.is_manga,
            content_fingerprint,
            comic_id,
        ],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
    }
    tx.execute("DELETE FROM pages WHERE comic_id = ?1", [comic_id])?;
    put_pages(&tx, comic_id, pages)?;
    tx.execute("DELETE FROM comic_tags WHERE comic_id = ?1", [comic_id])?;
    for tag_name in &tag_names {
        let tag_name = tag_name.trim();
        if tag_name.is_empty() || tag_name.len() > 120 {
            continue;
        }
        tx.execute(
            "INSERT OR IGNORE INTO tags (name, created_at) VALUES (?1, datetime('now'))",
            [tag_name],
        )?;
        let tag_id: i64 =
            tx.query_row("SELECT id FROM tags WHERE name = ?1", [tag_name], |row| {
                row.get(0)
            })?;
        tx.execute(
            "INSERT OR IGNORE INTO comic_tags (comic_id, tag_id) VALUES (?1, ?2)",
            params![comic_id, tag_id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn list_collections(db: &DbState) -> Result<Vec<Collection>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt = conn
        .prepare("SELECT id, name, created_at FROM collections ORDER BY name COLLATE NOCASE ASC")?;
    let rows = stmt.query_map([], |row| {
        Ok(Collection {
            id: row.get(0)?,
            name: row.get(1)?,
            created_at: row.get(2)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn create_collection(db: &DbState, name: &str) -> Result<Collection, AppError> {
    let name = name.trim();
    if name.is_empty() || name.len() > 120 {
        return Err(AppError::Parse(
            "Collection name must contain 1-120 characters".to_string(),
        ));
    }
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute(
        "INSERT INTO collections (name, created_at) VALUES (?1, datetime('now'))",
        [name],
    )
    .map_err(|error| {
        if let rusqlite::Error::SqliteFailure(_, _) = error {
            AppError::Parse("Collection name already exists".to_string())
        } else {
            AppError::Database(error.to_string())
        }
    })?;
    let id = conn.last_insert_rowid();
    conn.query_row(
        "SELECT id, name, created_at FROM collections WHERE id = ?1",
        [id],
        |row| {
            Ok(Collection {
                id: row.get(0)?,
                name: row.get(1)?,
                created_at: row.get(2)?,
            })
        },
    )
    .map_err(AppError::from)
}

pub fn rename_collection(db: &DbState, id: i64, name: &str) -> Result<(), AppError> {
    let name = name.trim();
    if name.is_empty() || name.len() > 120 {
        return Err(AppError::Parse(
            "Collection name must contain 1-120 characters".to_string(),
        ));
    }
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let updated = conn.execute(
        "UPDATE collections SET name = ?1 WHERE id = ?2",
        params![name, id],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound(format!("Collection {id} not found")));
    }
    Ok(())
}

pub fn delete_collection(db: &DbState, id: i64) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let deleted = conn.execute("DELETE FROM collections WHERE id = ?1", [id])?;
    if deleted == 0 {
        return Err(AppError::NotFound(format!("Collection {id} not found")));
    }
    Ok(())
}

pub fn move_comics_to_collection(
    db: &DbState,
    comic_ids: &[i64],
    collection_id: Option<i64>,
) -> Result<(), AppError> {
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let tx = conn.transaction()?;
    if let Some(collection_id) = collection_id {
        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM collections WHERE id = ?1)",
            [collection_id],
            |row| row.get(0),
        )?;
        if !exists {
            return Err(AppError::NotFound(format!(
                "Collection {collection_id} not found"
            )));
        }
    }
    for comic_id in comic_ids
        .iter()
        .copied()
        .collect::<std::collections::BTreeSet<_>>()
    {
        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM comics WHERE id = ?1)",
            [comic_id],
            |row| row.get(0),
        )?;
        if !exists {
            return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
        }
        tx.execute(
            "DELETE FROM comic_collections WHERE comic_id = ?1",
            [comic_id],
        )?;
        if let Some(collection_id) = collection_id {
            tx.execute(
                "INSERT INTO comic_collections (comic_id, collection_id) VALUES (?1, ?2)",
                params![comic_id, collection_id],
            )?;
        }
    }
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
pub fn get_pages(db: &DbState, comic_id: i64) -> Result<Vec<Page>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt = conn.prepare(
        "SELECT id, comic_id, idx, path, width, height FROM pages WHERE comic_id = ?1 ORDER BY idx",
    )?;
    let rows = stmt.query_map([comic_id], |row| {
        Ok(Page {
            id: row.get(0)?,
            comic_id: row.get(1)?,
            index: row.get(2)?,
            path: row.get(3)?,
            width: row.get(4)?,
            height: row.get(5)?,
        })
    })?;
    let mut pages = Vec::new();
    for row in rows {
        pages.push(row?);
    }
    Ok(pages)
}

pub fn get_page_source(
    db: &DbState,
    comic_id: i64,
    page_index: i64,
) -> Result<PageSource, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.query_row(
        "SELECT comics.file_path, pages.path, comics.bookmark_data
         FROM comics
         JOIN pages ON pages.comic_id = comics.id
         WHERE comics.id = ?1 AND pages.idx = ?2",
        params![comic_id, page_index],
        |row| {
            Ok(PageSource {
                file_path: row.get(0)?,
                page_path: row.get(1)?,
                bookmark_data: row.get(2)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::InvalidPage(format!("page {page_index} out of range")))
}

fn verify_new_pages(comic: &NewComic, pages: &[NewPage]) -> Result<(), AppError> {
    if pages.is_empty()
        || comic.page_count != pages.len() as i64
        || pages.iter().enumerate().any(|(i, p)| p.index != i as i64)
    {
        return Err(AppError::Parse(
            "Comic page list must be nonempty, dense and correctly counted".to_string(),
        ));
    }
    Ok(())
}
fn put_pages(
    tx: &rusqlite::Transaction<'_>,
    comic_id: i64,
    pages: &[NewPage],
) -> Result<(), AppError> {
    let mut stmt = tx.prepare_cached(
        "INSERT INTO pages (comic_id, idx, path, width, height) VALUES (?1, ?2, ?3, ?4, ?5)",
    )?;
    for page in pages {
        stmt.execute(params![
            comic_id,
            page.index,
            page.path,
            page.width,
            page.height
        ])?;
    }
    Ok(())
}

pub fn insert_comic_with_pages(
    db: &DbState,
    comic: &NewComic,
    pages: &[NewPage],
    collection_id: Option<i64>,
) -> Result<i64, AppError> {
    verify_new_pages(comic, pages)?;
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO comics (title, author, description, cover_path, file_path, format, page_count, current_page, is_manga, is_favorite, bookmark_data, content_fingerprint, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, 0, ?9, ?10, datetime('now'), datetime('now'))",
        params![
            comic.title,
            comic.author,
            comic.description,
            comic.cover_path,
            comic.file_path,
            comic.format,
            comic.page_count,
            comic.is_manga,
            comic.bookmark_data,
            comic.content_fingerprint,
        ],
    )?;
    let comic_id = tx.last_insert_rowid();

    put_pages(&tx, comic_id, pages)?;

    if let Some(collection_id) = collection_id {
        tx.execute(
            "INSERT OR IGNORE INTO comic_collections (comic_id, collection_id) VALUES (?1, ?2)",
            params![comic_id, collection_id],
        )?;
    }

    for tag_name in &comic.tags {
        let tag_name = tag_name.trim();
        if tag_name.is_empty() || tag_name.len() > 120 {
            continue;
        }
        tx.execute(
            "INSERT OR IGNORE INTO tags (name, created_at) VALUES (?1, datetime('now'))",
            [tag_name],
        )?;
        let tag_id: i64 =
            tx.query_row("SELECT id FROM tags WHERE name = ?1", [tag_name], |row| {
                row.get(0)
            })?;
        tx.execute(
            "INSERT OR IGNORE INTO comic_tags (comic_id, tag_id) VALUES (?1, ?2)",
            params![comic_id, tag_id],
        )?;
    }

    tx.commit()?;
    Ok(comic_id)
}

pub fn list_tags(db: &DbState) -> Result<Vec<Tag>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt =
        conn.prepare("SELECT id, name, created_at FROM tags ORDER BY name COLLATE NOCASE")?;
    let rows = stmt.query_map([], |row| {
        Ok(Tag {
            id: row.get(0)?,
            name: row.get(1)?,
            created_at: row.get(2)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn create_tag(db: &DbState, name: &str) -> Result<Tag, AppError> {
    let name = name.trim();
    if name.is_empty() || name.len() > 120 {
        return Err(AppError::Parse(
            "Tag name must contain 1-120 characters".to_string(),
        ));
    }
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute(
        "INSERT INTO tags (name, created_at) VALUES (?1, datetime('now'))",
        [name],
    )
    .map_err(|error| match error {
        rusqlite::Error::SqliteFailure(error, _)
            if error.code == rusqlite::ErrorCode::ConstraintViolation =>
        {
            AppError::Parse("Tag name already exists".to_string())
        }
        error => AppError::Database(error.to_string()),
    })?;
    let id = conn.last_insert_rowid();
    conn.query_row(
        "SELECT id, name, created_at FROM tags WHERE id = ?1",
        [id],
        |row| {
            Ok(Tag {
                id: row.get(0)?,
                name: row.get(1)?,
                created_at: row.get(2)?,
            })
        },
    )
    .map_err(AppError::from)
}

pub fn rename_tag(db: &DbState, id: i64, name: &str) -> Result<(), AppError> {
    let name = name.trim();
    if name.is_empty() || name.len() > 120 {
        return Err(AppError::Parse(
            "Tag name must contain 1-120 characters".to_string(),
        ));
    }
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let updated = conn
        .execute("UPDATE tags SET name = ?1 WHERE id = ?2", params![name, id])
        .map_err(|error| match error {
            rusqlite::Error::SqliteFailure(error, _)
                if error.code == rusqlite::ErrorCode::ConstraintViolation =>
            {
                AppError::Parse("Tag name already exists".to_string())
            }
            error => AppError::Database(error.to_string()),
        })?;
    if updated == 0 {
        return Err(AppError::NotFound(format!("Tag {id} not found")));
    }
    Ok(())
}

pub fn delete_tag(db: &DbState, id: i64) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let deleted = conn.execute("DELETE FROM tags WHERE id = ?1", [id])?;
    if deleted == 0 {
        return Err(AppError::NotFound(format!("Tag {id} not found")));
    }
    Ok(())
}

pub fn set_comic_tags(db: &DbState, comic_id: i64, tag_ids: &[i64]) -> Result<(), AppError> {
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let tx = conn.transaction()?;
    let exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM comics WHERE id = ?1)",
        [comic_id],
        |row| row.get(0),
    )?;
    if !exists {
        return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
    }
    tx.execute("DELETE FROM comic_tags WHERE comic_id = ?1", [comic_id])?;
    for tag_id in tag_ids
        .iter()
        .copied()
        .collect::<std::collections::BTreeSet<_>>()
    {
        let tag_exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
            [tag_id],
            |row| row.get(0),
        )?;
        if !tag_exists {
            return Err(AppError::NotFound(format!("Tag {tag_id} not found")));
        }
        tx.execute(
            "INSERT INTO comic_tags (comic_id, tag_id) VALUES (?1, ?2)",
            params![comic_id, tag_id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn add_tag_to_comics(db: &DbState, comic_ids: &[i64], tag_id: i64) -> Result<(), AppError> {
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let tx = conn.transaction()?;
    let tag_exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
        [tag_id],
        |row| row.get(0),
    )?;
    if !tag_exists {
        return Err(AppError::NotFound(format!("Tag {tag_id} not found")));
    }
    for comic_id in comic_ids
        .iter()
        .copied()
        .collect::<std::collections::BTreeSet<_>>()
    {
        let comic_exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM comics WHERE id = ?1)",
            [comic_id],
            |row| row.get(0),
        )?;
        if !comic_exists {
            return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
        }
        tx.execute(
            "INSERT OR IGNORE INTO comic_tags (comic_id, tag_id) VALUES (?1, ?2)",
            params![comic_id, tag_id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn remove_tag_from_comics(
    db: &DbState,
    comic_ids: &[i64],
    tag_id: i64,
) -> Result<(), AppError> {
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let tx = conn.transaction()?;
    let tag_exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
        [tag_id],
        |row| row.get(0),
    )?;
    if !tag_exists {
        return Err(AppError::NotFound(format!("Tag {tag_id} not found")));
    }
    for comic_id in comic_ids
        .iter()
        .copied()
        .collect::<std::collections::BTreeSet<_>>()
    {
        let comic_exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM comics WHERE id = ?1)",
            [comic_id],
            |row| row.get(0),
        )?;
        if !comic_exists {
            return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
        }
        tx.execute(
            "DELETE FROM comic_tags WHERE comic_id = ?1 AND tag_id = ?2",
            params![comic_id, tag_id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn update_progress(db: &DbState, comic_id: i64, current_page: i64) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let updated = conn.execute(
        "UPDATE comics
         SET current_page = MAX(0, MIN(?1, page_count - 1)),
             last_read_at = datetime('now'),
             updated_at = datetime('now')
         WHERE id = ?2",
        params![current_page, comic_id],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
    }
    Ok(())
}

pub fn update_favorite(db: &DbState, comic_id: i64, favorite: bool) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let updated = conn.execute(
        "UPDATE comics SET is_favorite = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![favorite, comic_id],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
    }
    Ok(())
}

pub fn update_comic_metadata(
    db: &DbState,
    comic_id: i64,
    title: &str,
    author: Option<&str>,
    description: Option<&str>,
    is_manga: bool,
) -> Result<Comic, AppError> {
    let title = title.trim();
    if title.is_empty() || title.len() > 240 {
        return Err(AppError::Parse(
            "Title must contain 1-240 characters".to_string(),
        ));
    }
    let author = author
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.chars().take(240).collect::<String>());
    let description = description
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.chars().take(4000).collect::<String>());

    {
        let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let updated = conn.execute(
            "UPDATE comics
             SET title = ?1,
                 author = ?2,
                 description = ?3,
                 is_manga = ?4,
                 updated_at = datetime('now')
             WHERE id = ?5",
            params![title, author, description, is_manga, comic_id],
        )?;
        if updated == 0 {
            return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
        }
    }
    get_comic(db, comic_id)
}

pub fn get_comic_collection_ids(db: &DbState, comic_id: i64) -> Result<Vec<i64>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt = conn.prepare(
        "SELECT collection_id FROM comic_collections WHERE comic_id = ?1 ORDER BY collection_id",
    )?;
    let rows = stmt.query_map([comic_id], |row| row.get::<_, i64>(0))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn get_library_stats(db: &DbState) -> Result<LibraryStats, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let (all, reading, unread, finished, favorite) = conn.query_row(
        "SELECT
            COUNT(*),
            COALESCE(SUM(CASE WHEN last_read_at IS NOT NULL AND current_page < page_count - 1 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN last_read_at IS NULL THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN last_read_at IS NOT NULL AND page_count > 0 AND current_page >= page_count - 1 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END), 0)
         FROM comics",
        [],
        |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, i64>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
            ))
        },
    )?;

    let mut col_stmt = conn
        .prepare("SELECT collection_id, COUNT(*) FROM comic_collections GROUP BY collection_id")?;
    let collections = col_stmt
        .query_map([], |row| {
            Ok(NamedCount {
                id: row.get(0)?,
                count: row.get(1)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let mut tag_stmt = conn.prepare("SELECT tag_id, COUNT(*) FROM comic_tags GROUP BY tag_id")?;
    let tags = tag_stmt
        .query_map([], |row| {
            Ok(NamedCount {
                id: row.get(0)?,
                count: row.get(1)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(LibraryStats {
        all,
        reading,
        unread,
        finished,
        favorite,
        collections,
        tags,
    })
}

pub fn set_comics_read_state(
    db: &DbState,
    comic_ids: &[i64],
    read_state: &str,
) -> Result<(), AppError> {
    if !matches!(read_state, "unread" | "finished") {
        return Err(AppError::Parse(format!(
            "Unsupported reading state: {read_state}"
        )));
    }
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let tx = conn.transaction()?;
    for comic_id in comic_ids
        .iter()
        .copied()
        .collect::<std::collections::BTreeSet<_>>()
    {
        let updated = if read_state == "unread" {
            tx.execute(
                "UPDATE comics SET current_page = 0, last_read_at = NULL, updated_at = datetime('now') WHERE id = ?1",
                [comic_id],
            )?
        } else {
            tx.execute(
                "UPDATE comics SET current_page = MAX(0, page_count - 1), last_read_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1",
                [comic_id],
            )?
        };
        if updated == 0 {
            return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn delete_comics(db: &DbState, comic_ids: &[i64]) -> Result<(), AppError> {
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let tx = conn.transaction()?;
    for comic_id in comic_ids
        .iter()
        .copied()
        .collect::<std::collections::BTreeSet<_>>()
    {
        tx.execute("DELETE FROM pages WHERE comic_id = ?1", [comic_id])?;
        let deleted = tx.execute("DELETE FROM comics WHERE id = ?1", [comic_id])?;
        if deleted == 0 {
            return Err(AppError::NotFound(format!("Comic {comic_id} not found")));
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn delete_comic(db: &DbState, id: i64) -> Result<(), AppError> {
    delete_comics(db, &[id])
}

pub fn list_library_folders(db: &DbState) -> Result<Vec<LibraryFolder>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt = conn.prepare(
        "SELECT id, path, collection_id, created_at FROM library_folders ORDER BY created_at DESC, id DESC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(LibraryFolder {
            id: row.get(0)?,
            path: row.get(1)?,
            collection_id: row.get(2)?,
            created_at: row.get(3)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn upsert_library_folder(
    db: &DbState,
    path: &str,
    collection_id: Option<i64>,
) -> Result<LibraryFolder, AppError> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(AppError::Parse("Folder path cannot be empty".to_string()));
    }
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute(
        "INSERT INTO library_folders (path, collection_id, created_at)
         VALUES (?1, ?2, datetime('now'))
         ON CONFLICT(path) DO UPDATE SET collection_id = COALESCE(excluded.collection_id, library_folders.collection_id)",
        params![trimmed, collection_id],
    )?;
    conn.query_row(
        "SELECT id, path, collection_id, created_at FROM library_folders WHERE path = ?1",
        [trimmed],
        |row| {
            Ok(LibraryFolder {
                id: row.get(0)?,
                path: row.get(1)?,
                collection_id: row.get(2)?,
                created_at: row.get(3)?,
            })
        },
    )
    .map_err(AppError::from)
}

pub fn delete_library_folder(db: &DbState, id: i64) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let deleted = conn.execute("DELETE FROM library_folders WHERE id = ?1", [id])?;
    if deleted == 0 {
        return Err(AppError::NotFound(format!("Library folder {id} not found")));
    }
    Ok(())
}

pub fn seed_library_folders_if_needed(db: &DbState) -> Result<(), AppError> {
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let seeded: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'libraryFoldersSeeded'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    if seeded.as_deref() == Some("1") {
        return Ok(());
    }

    let existing_count: i64 =
        conn.query_row("SELECT COUNT(*) FROM library_folders", [], |row| row.get(0))?;

    let mut candidate_parents: Vec<String> = Vec::new();
    if existing_count == 0 {
        let mut parent_counts: HashMap<PathBuf, usize> = HashMap::new();
        {
            let mut stmt = conn.prepare("SELECT file_path FROM comics")?;
            let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
            for row in rows {
                let file_path = row?;
                if let Some(parent) = Path::new(&file_path).parent() {
                    if parent.parent().is_some() && parent.is_dir() {
                        let skip_generic = parent
                            .file_name()
                            .and_then(|name| name.to_str())
                            .is_some_and(|name| {
                                matches!(
                                    name.to_ascii_lowercase().as_str(),
                                    "desktop" | "downloads"
                                )
                            });
                        if !skip_generic {
                            *parent_counts.entry(parent.to_path_buf()).or_insert(0) += 1;
                        }
                    }
                }
            }
        }
        for (parent, count) in parent_counts {
            if count >= 2 {
                let resolved = std::fs::canonicalize(&parent).unwrap_or(parent);
                candidate_parents.push(resolved.to_string_lossy().to_string());
            }
        }
        candidate_parents.sort();
    }

    let tx = conn.transaction()?;
    for folder_path in candidate_parents {
        tx.execute(
            "INSERT OR IGNORE INTO library_folders (path, collection_id, created_at) VALUES (?1, NULL, datetime('now'))",
            [folder_path],
        )?;
    }
    tx.execute(
        "INSERT INTO settings (key, value) VALUES ('libraryFoldersSeeded', '1')
         ON CONFLICT(key) DO UPDATE SET value = '1'",
        [],
    )?;
    tx.commit()?;
    Ok(())
}

pub fn comic_exists_by_path(db: &DbState, path: &str) -> Result<bool, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM comics WHERE file_path = ?1",
        [path],
        |row| row.get(0),
    )?;
    Ok(count > 0)
}

pub fn get_setting_i64(
    db: &DbState,
    key: &str,
    default: i64,
    min: i64,
    max: i64,
) -> Result<i64, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let value = conn
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
            row.get::<usize, String>(0)
        })
        .optional()?;
    let parsed = value
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(default);
    Ok(parsed.clamp(min, max))
}

pub fn backup_database(db: &DbState, destination: &Path) -> Result<(), AppError> {
    if destination.as_os_str().is_empty() || destination.is_dir() {
        return Err(AppError::Parse("Invalid backup destination".to_string()));
    }
    if destination.exists() {
        return Err(AppError::Parse(
            "Backup destination already exists; choose a new filename".to_string(),
        ));
    }
    let destination = destination.to_string_lossy().to_string();
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute("VACUUM INTO ?1", [destination])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_db() -> DbState {
        let conn = Connection::open_in_memory().expect("open in-memory db");
        migrations::run_migrations(&conn).expect("run migrations");
        Arc::new(Mutex::new(conn))
    }

    fn test_comic(page_count: i64) -> NewComic {
        NewComic {
            title: "Test Comic".to_string(),
            author: None,
            description: None,
            cover_path: Some("0.jpg".to_string()),
            file_path: "/tmp/test.cbz".to_string(),
            format: "cbz".to_string(),
            page_count,
            is_manga: false,
            bookmark_data: None,
            tags: Vec::new(),
            content_fingerprint: None,
        }
    }

    fn test_pages(page_count: i64) -> Vec<NewPage> {
        (0..page_count)
            .map(|index| NewPage {
                index,
                path: format!("{index}.jpg"),
                width: None,
                height: None,
            })
            .collect()
    }

    #[test]
    fn comic_status_filters_use_zero_based_progress() {
        let db = test_db();
        let comic_id = insert_comic_with_pages(&db, &test_comic(3), &test_pages(3), None)
            .expect("insert comic");

        assert_eq!(
            get_comics(
                &db,
                ComicFilter {
                    status: Some("unread".to_string()),
                    ..Default::default()
                }
            )
            .expect("list unread")
            .len(),
            1
        );

        update_progress(&db, comic_id, 0).expect("mark reading");
        assert_eq!(
            get_comics(
                &db,
                ComicFilter {
                    status: Some("reading".to_string()),
                    ..Default::default()
                }
            )
            .expect("list reading")
            .len(),
            1
        );

        update_progress(&db, comic_id, 2).expect("mark finished");
        assert_eq!(
            get_comics(
                &db,
                ComicFilter {
                    status: Some("finished".to_string()),
                    ..Default::default()
                }
            )
            .expect("list finished")
            .len(),
            1
        );
    }

    #[test]
    fn batch_read_state_updates_are_atomic() {
        let db = test_db();
        let first = insert_comic_with_pages(&db, &test_comic(3), &test_pages(3), None)
            .expect("insert first comic");
        let second = insert_comic_with_pages(
            &db,
            &NewComic {
                file_path: "/tmp/read-state-second.cbz".to_string(),
                ..test_comic(3)
            },
            &test_pages(3),
            None,
        )
        .expect("insert second comic");

        set_comics_read_state(&db, &[first, second], "finished").expect("mark finished");
        assert_eq!(get_comic(&db, first).expect("read first").current_page, 2);
        assert!(get_comic(&db, second)
            .expect("read second")
            .last_read_at
            .is_some());

        set_comics_read_state(&db, &[first, second], "unread").expect("mark unread");
        for comic_id in [first, second] {
            let comic = get_comic(&db, comic_id).expect("read reset comic");
            assert_eq!(comic.current_page, 0);
            assert!(comic.last_read_at.is_none());
        }
    }

    #[test]
    fn deleting_multiple_comics_rolls_back_when_any_id_is_missing() {
        let db = test_db();
        let comic_id = insert_comic_with_pages(&db, &test_comic(1), &test_pages(1), None)
            .expect("insert comic");

        assert!(delete_comics(&db, &[comic_id, 999]).is_err());
        assert!(get_comic(&db, comic_id).is_ok());
    }

    #[test]
    fn comic_search_matches_metadata_and_tags() {
        let db = test_db();
        let comic = NewComic {
            author: Some("Naoki Urasawa".to_string()),
            description: Some("A mystery in Germany".to_string()),
            tags: vec!["Thriller".to_string()],
            ..test_comic(1)
        };
        insert_comic_with_pages(&db, &comic, &test_pages(1), None).expect("insert comic");

        for query in ["urasawa", "Germany", "thrill"] {
            let matches = get_comics(
                &db,
                ComicFilter {
                    query: Some(query.to_string()),
                    ..Default::default()
                },
            )
            .expect("search comics");
            assert_eq!(matches.len(), 1, "query {query}");
        }
    }

    #[test]
    fn settings_numbers_are_clamped_when_read_from_db() {
        let db = test_db();
        {
            let conn = db.lock().expect("lock db");
            conn.execute(
                "INSERT INTO settings (key, value) VALUES ('thumbnailSize', '9999')",
                [],
            )
            .expect("insert setting");
        }

        assert_eq!(
            get_setting_i64(&db, "thumbnailSize", 300, 96, 1024).expect("read setting"),
            1024
        );
    }

    #[test]
    fn database_backup_contains_library_records() {
        let db = test_db();
        insert_comic_with_pages(&db, &test_comic(1), &test_pages(1), None).expect("insert comic");
        let path =
            std::env::temp_dir().join(format!("mangaviewer-backup-{}.sqlite3", std::process::id()));
        if path.exists() {
            std::fs::remove_file(&path).expect("remove stale backup");
        }

        backup_database(&db, &path).expect("back up database");
        let backup = Connection::open(&path).expect("open backup");
        let comic_count: i64 = backup
            .query_row("SELECT COUNT(*) FROM comics", [], |row| row.get(0))
            .expect("count backed up comics");
        drop(backup);
        std::fs::remove_file(&path).expect("remove backup");

        assert_eq!(comic_count, 1);
    }

    #[test]
    fn page_source_reads_only_the_requested_page() {
        let db = test_db();
        let comic_id = insert_comic_with_pages(&db, &test_comic(3), &test_pages(3), None)
            .expect("insert comic");

        let source = get_page_source(&db, comic_id, 1).expect("get page source");

        assert_eq!(source.page_path, "1.jpg");
        assert_eq!(source.file_path, "/tmp/test.cbz");
        assert!(get_page_source(&db, comic_id, 3).is_err());
    }

    #[test]
    fn search_patterns_escape_like_wildcards() {
        assert_eq!(escape_like_pattern("100%_done\\"), "100\\%\\_done\\\\");
    }

    #[test]
    fn availability_updates_path_and_error_state() {
        let db = test_db();
        let comic_id = insert_comic_with_pages(&db, &test_comic(1), &test_pages(1), None)
            .expect("insert comic");

        update_availability(&db, comic_id, None, false, Some("file missing"))
            .expect("mark unavailable");
        let unavailable = get_comic(&db, comic_id).expect("read comic");
        assert!(!unavailable.is_available);
        assert_eq!(
            unavailable.availability_error.as_deref(),
            Some("file missing")
        );

        update_availability(&db, comic_id, Some("/tmp/moved.cbz"), true, None)
            .expect("mark available");
        let available = get_comic(&db, comic_id).expect("read comic");
        assert!(available.is_available);
        assert_eq!(available.file_path, "/tmp/moved.cbz");
        assert!(available.availability_error.is_none());
    }

    #[test]
    fn collection_crud_keeps_names_trimmed_and_sorted() {
        let db = test_db();
        let zeta = create_collection(&db, "  Zeta ").expect("create collection");
        let alpha = create_collection(&db, "Alpha").expect("create collection");
        assert_eq!(
            list_collections(&db)
                .expect("list collections")
                .into_iter()
                .map(|collection| collection.name)
                .collect::<Vec<_>>(),
            vec!["Alpha", "Zeta"]
        );

        rename_collection(&db, zeta.id, "Renamed").expect("rename collection");
        delete_collection(&db, alpha.id).expect("delete collection");
        let collections = list_collections(&db).expect("list collections");
        assert_eq!(collections.len(), 1);
        assert_eq!(collections[0].name, "Renamed");
    }

    #[test]
    fn content_refresh_preserves_page_path_progress_and_rebuilds_tags() {
        let db = test_db();
        let mut original = test_comic(3);
        original.tags = vec!["Manual".to_string()];
        let comic_id =
            insert_comic_with_pages(&db, &original, &test_pages(3), None).expect("insert comic");
        update_progress(&db, comic_id, 1).expect("set progress");

        let mut refreshed = test_comic(4);
        refreshed.tags = vec!["Action".to_string(), "Drama".to_string()];
        let pages = vec![
            NewPage {
                index: 0,
                path: "cover.jpg".to_string(),
                width: None,
                height: None,
            },
            NewPage {
                index: 1,
                path: "new.jpg".to_string(),
                width: None,
                height: None,
            },
            NewPage {
                index: 2,
                path: "1.jpg".to_string(),
                width: None,
                height: None,
            },
            NewPage {
                index: 3,
                path: "last.jpg".to_string(),
                width: None,
                height: None,
            },
        ];
        refresh_comic_content(&db, comic_id, &refreshed, &pages, "fingerprint-2")
            .expect("refresh comic");

        let comic = get_comic(&db, comic_id).expect("read refreshed comic");
        assert_eq!(comic.current_page, 2);
        assert_eq!(comic.page_count, 4);
        assert_eq!(comic.tags, vec!["Action", "Drama", "Manual"]);
        assert_eq!(
            get_pages(&db, comic_id).expect("read pages")[2].path,
            "1.jpg"
        );
    }

    #[test]
    fn tags_can_be_created_assigned_and_filtered() {
        let db = test_db();
        let comic_id = insert_comic_with_pages(&db, &test_comic(1), &test_pages(1), None)
            .expect("insert comic");
        let tag = create_tag(&db, "Favorite").expect("create tag");
        set_comic_tags(&db, comic_id, &[tag.id]).expect("assign tag");
        assert_eq!(
            get_comic(&db, comic_id).expect("read comic").tags,
            vec!["Favorite"]
        );
        rename_tag(&db, tag.id, "Loved").expect("rename tag");
        assert_eq!(
            get_comic(&db, comic_id).expect("read renamed tag").tags,
            vec!["Loved"]
        );
        assert_eq!(
            get_comics(
                &db,
                ComicFilter {
                    tag_id: Some(tag.id),
                    ..Default::default()
                }
            )
            .expect("filter by tag")
            .len(),
            1
        );
    }

    #[test]
    fn tags_can_be_removed_from_multiple_comics() {
        let db = test_db();
        let first = insert_comic_with_pages(&db, &test_comic(1), &test_pages(1), None)
            .expect("insert first comic");
        let second = insert_comic_with_pages(
            &db,
            &NewComic {
                file_path: "/tmp/second-tag.cbz".to_string(),
                ..test_comic(1)
            },
            &test_pages(1),
            None,
        )
        .expect("insert second comic");
        let tag = create_tag(&db, "Remove me").expect("create tag");
        add_tag_to_comics(&db, &[first, second], tag.id).expect("assign tag");

        remove_tag_from_comics(&db, &[first, second], tag.id).expect("remove tag");
        assert!(get_comic(&db, first).expect("read first").tags.is_empty());
        assert!(get_comic(&db, second).expect("read second").tags.is_empty());
    }

    #[test]
    fn comics_can_be_moved_to_or_removed_from_a_collection_atomically() {
        let db = test_db();
        let first = insert_comic_with_pages(&db, &test_comic(1), &test_pages(1), None)
            .expect("insert first comic");
        let second = insert_comic_with_pages(
            &db,
            &NewComic {
                file_path: "/tmp/second.cbz".to_string(),
                ..test_comic(1)
            },
            &test_pages(1),
            None,
        )
        .expect("insert second comic");
        let collection = create_collection(&db, "Batch").expect("create collection");

        move_comics_to_collection(&db, &[first, second], Some(collection.id)).expect("move comics");
        assert_eq!(
            get_comics(
                &db,
                ComicFilter {
                    collection_id: Some(collection.id),
                    ..Default::default()
                }
            )
            .expect("filter collection")
            .len(),
            2
        );
        move_comics_to_collection(&db, &[first, second], None).expect("remove comics");
        assert!(get_comics(
            &db,
            ComicFilter {
                collection_id: Some(collection.id),
                ..Default::default()
            }
        )
        .expect("filter empty collection")
        .is_empty());
    }

    #[test]
    fn a_tag_can_be_added_to_multiple_comics_without_replacing_existing_tags() {
        let db = test_db();
        let first = insert_comic_with_pages(&db, &test_comic(1), &test_pages(1), None)
            .expect("insert first comic");
        let second = insert_comic_with_pages(
            &db,
            &NewComic {
                file_path: "/tmp/second-tag.cbz".to_string(),
                ..test_comic(1)
            },
            &test_pages(1),
            None,
        )
        .expect("insert second comic");
        let existing = create_tag(&db, "Existing").expect("create existing tag");
        let added = create_tag(&db, "Added").expect("create added tag");
        set_comic_tags(&db, first, &[existing.id]).expect("set existing tag");
        add_tag_to_comics(&db, &[first, second], added.id).expect("add tag");
        assert_eq!(
            get_comic(&db, first).expect("read first").tags,
            vec!["Added", "Existing"]
        );
        assert_eq!(
            get_comic(&db, second).expect("read second").tags,
            vec!["Added"]
        );
    }
}

#[cfg(test)]
mod invariants {
    use super::*;
    use crate::parser::parsed_comic;

    #[test]
    fn page_sequence_is_dense_and_malformed_insert_rolls_back() {
        let d = tempfile::tempdir().unwrap();
        let db = init_db(d.path().to_owned()).unwrap();
        for n in 1..=55 {
            let path = PathBuf::from(format!("fixture-{n}.cbz"));
            let (book, mut pages) = parsed_comic(&path, "cbz", (0..n).map(|i| format!("{i}.jpg")));
            let last = pages.len() - 1;
            pages[last].index = -1;
            assert!(insert_comic_with_pages(&db, &book, &pages, None).is_err());
            pages[last].index = last as i64;
            let id = insert_comic_with_pages(&db, &book, &pages, None).unwrap();
            let all = get_pages(&db, id).unwrap();
            assert_eq!(all.len(), n);
            for p in [-100, 0, 1, n as i64 - 1, n as i64 + 9] {
                update_progress(&db, id, p).unwrap();
                assert_eq!(
                    get_comic(&db, id).unwrap().current_page,
                    p.clamp(0, n as i64 - 1)
                );
            }
        }
        assert_eq!(get_comics(&db, ComicFilter::default()).unwrap().len(), 55);
    }

    #[test]
    fn tag_hydration_matches_unfiltered_oracle_for_empty_and_filtered_shelves() {
        let d = tempfile::tempdir().unwrap();
        let db = init_db(d.path().to_owned()).unwrap();
        for n in 0..270 {
            let path = PathBuf::from(format!("book-{n:03}.cbz"));
            let (mut book, pages) = parsed_comic(&path, "cbz", ["0.jpg".into()]);
            if n % 3 != 0 {
                book.tags = vec![format!("tag-{}", n % 17), "common".into()];
            }
            insert_comic_with_pages(&db, &book, &pages, None).unwrap();
        }
        let full = get_comics(&db, ComicFilter::default()).unwrap();
        for q in ["no-fixture", "book-001", "book-02", "tag-3", "common"] {
            let result = get_comics(
                &db,
                ComicFilter {
                    query: Some(q.into()),
                    ..ComicFilter::default()
                },
            )
            .unwrap();
            let expected: HashMap<_, _> = full
                .iter()
                .filter(|c| c.title.contains(q) || c.tags.iter().any(|t| t.contains(q)))
                .map(|c| (c.id, c.tags.clone()))
                .collect();
            assert_eq!(
                result
                    .into_iter()
                    .map(|c| (c.id, c.tags))
                    .collect::<HashMap<_, _>>(),
                expected
            );
        }
    }

    #[test]
    fn metadata_update_and_library_stats_reflect_state() {
        let dir = tempfile::tempdir().unwrap();
        let db = init_db(dir.path().to_owned()).unwrap();
        let col = create_collection(&db, "Favorites Shelf").expect("create collection");
        let tag = create_tag(&db, "Action").expect("create tag");
        let (first, first_pages) = parsed_comic(
            Path::new("/tmp/test-1.cbz"),
            "cbz",
            ["0.jpg", "1.jpg", "2.jpg", "3.jpg", "4.jpg"].map(String::from),
        );
        let (second, second_pages) = parsed_comic(
            Path::new("/tmp/test-2.cbz"),
            "cbz",
            ["0.jpg", "1.jpg", "2.jpg"].map(String::from),
        );
        let id1 = insert_comic_with_pages(&db, &first, &first_pages, Some(col.id))
            .expect("insert comic 1");
        let id2 =
            insert_comic_with_pages(&db, &second, &second_pages, None).expect("insert comic 2");

        add_tag_to_comics(&db, &[id1, id2], tag.id).expect("tag comics");
        update_progress(&db, id1, 1).expect("mark reading");
        update_favorite(&db, id1, true).expect("favorite");
        set_comics_read_state(&db, &[id2], "finished").expect("finish comic 2");

        let updated = update_comic_metadata(
            &db,
            id1,
            "  Renamed Manga  ",
            Some("  Author A  "),
            Some("  Summary  "),
            true,
        )
        .expect("update metadata");
        assert_eq!(updated.title, "Renamed Manga");
        assert_eq!(updated.author.as_deref(), Some("Author A"));
        assert_eq!(updated.description.as_deref(), Some("Summary"));
        assert!(updated.is_manga);
        assert_eq!(
            get_comic_collection_ids(&db, id1).expect("collection ids"),
            vec![col.id]
        );

        let stats = get_library_stats(&db).expect("stats");
        assert_eq!(stats.all, 2);
        assert_eq!(stats.reading, 1);
        assert_eq!(stats.unread, 0);
        assert_eq!(stats.finished, 1);
        assert_eq!(stats.favorite, 1);
        assert_eq!(stats.collections.len(), 1);
        assert_eq!(stats.collections[0].count, 1);
        assert_eq!(stats.tags.len(), 1);
        assert_eq!(stats.tags[0].count, 2);
    }

    #[test]
    fn library_folders_crud_and_seeding_work_once() {
        let dir = tempfile::tempdir().unwrap();
        let db = init_db(dir.path().to_owned()).unwrap();
        let manga_root = dir.path().join("MyManga");
        std::fs::create_dir_all(&manga_root).unwrap();
        let book1 = manga_root.join("book-1.cbz");
        let book2 = manga_root.join("book-2.cbz");
        std::fs::write(&book1, b"x").unwrap();
        std::fs::write(&book2, b"y").unwrap();

        let (c1, p1) = parsed_comic(&book1, "cbz", ["0.jpg".into()]);
        let (c2, p2) = parsed_comic(&book2, "cbz", ["0.jpg".into()]);
        insert_comic_with_pages(&db, &c1, &p1, None).unwrap();
        insert_comic_with_pages(&db, &c2, &p2, None).unwrap();

        seed_library_folders_if_needed(&db).unwrap();
        let seeded = list_library_folders(&db).unwrap();
        assert_eq!(seeded.len(), 1);

        // Removing the seeded folder must not be undone by subsequent seed calls.
        delete_library_folder(&db, seeded[0].id).unwrap();
        seed_library_folders_if_needed(&db).unwrap();
        assert!(list_library_folders(&db).unwrap().is_empty());

        let added = upsert_library_folder(&db, &manga_root.to_string_lossy(), None).unwrap();
        assert_eq!(list_library_folders(&db).unwrap().len(), 1);
        delete_library_folder(&db, added.id).unwrap();
        assert!(list_library_folders(&db).unwrap().is_empty());
    }
}
