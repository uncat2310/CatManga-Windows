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
    (
        6,
        r#"
            ALTER TABLE comics ADD COLUMN is_available INTEGER NOT NULL DEFAULT 1;
            ALTER TABLE comics ADD COLUMN availability_error TEXT;
            CREATE INDEX IF NOT EXISTS idx_comics_available ON comics(is_available);
        "#,
    ),
    (
        7,
        r#"
            CREATE TABLE IF NOT EXISTS tags (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS comic_tags (
                comic_id INTEGER NOT NULL,
                tag_id INTEGER NOT NULL,
                PRIMARY KEY (comic_id, tag_id),
                FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,
                FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_comic_tags_tag ON comic_tags(tag_id);
        "#,
    ),
    (
        8,
        r#"
            ALTER TABLE comics ADD COLUMN content_fingerprint TEXT;
        "#,
    ),
    (
        9,
        r#"
            -- Upgrade only the original default pair. A library that changed either setting
            -- keeps its existing reading preference.
            UPDATE settings SET value = 'fitPage'
            WHERE key = 'fitMode'
              AND value IN ('fitWidth', 'fit_width')
              AND EXISTS (
                  SELECT 1 FROM settings
                  WHERE key = 'readerMode' AND value = 'single'
              );

            UPDATE settings SET value = 'double'
            WHERE key = 'readerMode'
              AND value = 'single'
              AND EXISTS (
                  SELECT 1 FROM settings
                  WHERE key = 'fitMode' AND value = 'fitPage'
              );
        "#,
    ),
    (
        10,
        r#"
            CREATE TABLE IF NOT EXISTS library_folders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                path TEXT NOT NULL UNIQUE,
                collection_id INTEGER,
                created_at TEXT NOT NULL,
                FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE SET NULL
            );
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
                apply_migration(conn, *version, sql)?;
            }
        }
    }
    Ok(())
}

fn apply_migration(conn: &Connection, version: u32, sql: &str) -> Result<(), AppError> {
    let tx = conn.unchecked_transaction()?;
    tx.execute_batch(sql)?;
    tx.execute("INSERT INTO _migrations (version) VALUES (?1)", [version])?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_migration_rolls_back_schema_changes() {
        let conn = Connection::open_in_memory().expect("open database");
        conn.execute("CREATE TABLE _migrations (version INTEGER PRIMARY KEY)", [])
            .expect("create migration table");

        assert!(apply_migration(
            &conn,
            99,
            "CREATE TABLE should_rollback (id INTEGER); INVALID SQL;"
        )
        .is_err());
        let table_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'should_rollback'",
                [],
                |row| row.get(0),
            )
            .expect("query schema");
        assert_eq!(table_count, 0);
    }

    #[test]
    fn reader_defaults_are_upgraded_for_existing_libraries() {
        let conn = Connection::open_in_memory().expect("open database");
        conn.execute("CREATE TABLE _migrations (version INTEGER PRIMARY KEY)", [])
            .expect("create migrations table");

        for (version, sql) in MIGRATIONS[0].iter().filter(|(version, _)| *version < 9) {
            apply_migration(&conn, *version, sql).expect("apply earlier migration");
        }
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('readerMode', 'single'), ('fitMode', 'fitWidth')",
            [],
        )
        .expect("seed old defaults");

        run_migrations(&conn).expect("upgrade migrations");

        let reader_mode: String = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'readerMode'",
                [],
                |row| row.get(0),
            )
            .expect("read migrated reader mode");
        let fit_mode: String = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'fitMode'",
                [],
                |row| row.get(0),
            )
            .expect("read migrated fit mode");
        assert_eq!(reader_mode, "double");
        assert_eq!(fit_mode, "fitPage");
    }
}
