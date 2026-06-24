use crate::error::AppError;
use rusqlite::Connection;

const MIGRATIONS: [&[(u32, &str)]; 1] = [&[
    (
        1,
        r#"
            CREATE TABLE IF NOT EXISTS comics (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                author TEXT,
                description TEXT,
                cover_path TEXT,
                file_path TEXT NOT NULL UNIQUE,
                format TEXT NOT NULL,
                page_count INTEGER NOT NULL DEFAULT 0,
                current_page INTEGER NOT NULL DEFAULT 0,
                is_manga INTEGER NOT NULL DEFAULT 0,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                last_read_at TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_comics_path ON comics(file_path);
            CREATE INDEX IF NOT EXISTS idx_comics_updated ON comics(updated_at);
        "#,
    ),
    (
        2,
        r#"
            CREATE TABLE IF NOT EXISTS pages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                comic_id INTEGER NOT NULL,
                idx INTEGER NOT NULL,
                path TEXT NOT NULL,
                width INTEGER,
                height INTEGER,
                FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_pages_comic ON pages(comic_id, idx);
        "#,
    ),
    (
        3,
        r#"
            CREATE TABLE IF NOT EXISTS collections (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS comic_collections (
                comic_id INTEGER NOT NULL,
                collection_id INTEGER NOT NULL,
                PRIMARY KEY (comic_id, collection_id),
                FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,
                FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
            );
        "#,
    ),
    (
        4,
        r#"
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
        "#,
    ),
    (
        5,
        r#"
            ALTER TABLE comics ADD COLUMN bookmark_data BLOB;
        "#,
    ),
]];

pub fn run_migrations(conn: &Connection) -> Result<(), AppError> {
    conn.execute(
        "CREATE TABLE IF NOT EXISTS _migrations (
            version INTEGER PRIMARY KEY
        )",
        [],
    )?;

    for batch in &MIGRATIONS {
        for (version, sql) in batch.iter() {
            let applied: i64 = conn.query_row(
                "SELECT COUNT(*) FROM _migrations WHERE version = ?1",
                [*version],
                |row| row.get(0),
            )?;
            if applied == 0 {
                conn.execute_batch(sql)?;
                conn.execute("INSERT INTO _migrations (version) VALUES (?1)", [*version])?;
            }
        }
    }
    Ok(())
}
