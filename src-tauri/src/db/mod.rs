use rusqlite::{params, params_from_iter, types::Value, Connection, OptionalExtension};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

pub mod migrations;
pub mod models;

use crate::error::AppError;
use crate::types::{Comic, ComicFilter, Page};
use models::*;

pub type DbState = Arc<Mutex<Connection>>;

pub fn init_db(app_dir: PathBuf) -> Result<DbState, AppError> {
    let db_path = app_dir.join("library.db");
    let conn = Connection::open(db_path)?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;",
    )?;
    migrations::run_migrations(&conn)?;
    Ok(Arc::new(Mutex::new(conn)))
}

pub fn get_comics(db: &DbState, filter: ComicFilter) -> Result<Vec<Comic>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;

    let mut conditions: Vec<&str> = Vec::new();
    let mut query_params: Vec<Value> = Vec::new();

    if let Some(q) = filter.query {
        conditions.push("title LIKE ?");
        query_params.push(Value::Text(format!("%{}%", q)));
    }

    if let Some(collection_id) = filter.collection_id {
        conditions.push("id IN (SELECT comic_id FROM comic_collections WHERE collection_id = ?)");
        query_params.push(Value::Integer(collection_id));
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
        "SELECT id, title, author, description, cover_path, file_path, format, page_count, current_page, is_manga, is_favorite, created_at, updated_at, last_read_at FROM comics WHERE {} ORDER BY {} {}",
        where_clause, sort_by, sort_order
    );

    let comic_mapper = |row: &rusqlite::Row| {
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
        })
    };

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(query_params.iter()), comic_mapper)?;
    let mut comics = Vec::new();
    for row in rows {
        comics.push(row?);
    }
    Ok(comics)
}

pub fn get_comic(db: &DbState, id: i64) -> Result<Comic, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt = conn.prepare(
        "SELECT id, title, author, description, cover_path, file_path, format, page_count, current_page, is_manga, is_favorite, created_at, updated_at, last_read_at FROM comics WHERE id = ?1"
    )?;
    let comic = stmt
        .query_row([id], |row| {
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
            })
        })
        .map_err(|_| AppError::NotFound(format!("Comic {} not found", id)))?;
    Ok(comic)
}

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

pub fn insert_comic_with_pages(
    db: &DbState,
    comic: &NewComic,
    pages: &[NewPage],
    collection_id: Option<i64>,
) -> Result<i64, AppError> {
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO comics (title, author, description, cover_path, file_path, format, page_count, current_page, is_manga, is_favorite, bookmark_data, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, 0, ?9, datetime('now'), datetime('now'))",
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
        ],
    )?;
    let comic_id = tx.last_insert_rowid();

    {
        let mut stmt = tx.prepare(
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
    }

    if let Some(collection_id) = collection_id {
        tx.execute(
            "INSERT OR IGNORE INTO comic_collections (comic_id, collection_id) VALUES (?1, ?2)",
            params![comic_id, collection_id],
        )?;
    }

    tx.commit()?;
    Ok(comic_id)
}

pub fn list_bookmarks(db: &DbState) -> Result<Vec<(i64, Vec<u8>)>, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt =
        conn.prepare("SELECT id, bookmark_data FROM comics WHERE bookmark_data IS NOT NULL")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<usize, i64>(0)?, row.get::<usize, Vec<u8>>(1)?))
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn update_progress(db: &DbState, comic_id: i64, current_page: i64) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute(
        "UPDATE comics
         SET current_page = MAX(0, MIN(?1, page_count - 1)),
             last_read_at = datetime('now'),
             updated_at = datetime('now')
         WHERE id = ?2",
        params![current_page, comic_id],
    )?;
    Ok(())
}

pub fn update_favorite(db: &DbState, comic_id: i64, favorite: bool) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute(
        "UPDATE comics SET is_favorite = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![favorite, comic_id],
    )?;
    Ok(())
}

pub fn delete_comic(db: &DbState, id: i64) -> Result<(), AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute("DELETE FROM pages WHERE comic_id = ?1", [id])?;
    conn.execute("DELETE FROM comics WHERE id = ?1", [id])?;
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
}
