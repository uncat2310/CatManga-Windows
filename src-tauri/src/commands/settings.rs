use std::collections::HashMap;
use std::path::PathBuf;

use crate::error::AppError;
use crate::types::AppSettings;
use tauri::State;

use crate::db::DbState;

#[tauri::command]
pub async fn get_settings(db: State<'_, DbState>) -> Result<AppSettings, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<usize, String>(0)?, row.get::<usize, String>(1)?))
    })?;

    let mut map = HashMap::new();
    for row in rows {
        let (k, v) = row?;
        map.insert(k, v);
    }

    let mut settings = AppSettings::default();
    if let Some(v) = map.get("theme") {
        settings.theme = v.clone();
    }
    if let Some(v) = map.get("readerMode") {
        settings.reader_mode = v.clone();
    }
    if let Some(v) = map.get("fitMode") {
        settings.fit_mode = v.clone();
    }
    if let Some(v) = map.get("direction") {
        settings.direction = v.clone();
    }
    if let Some(v) = map.get("background") {
        settings.background = v.clone();
    }
    if let Some(v) = map.get("uiHideDelay") {
        settings.ui_hide_delay = v.parse().unwrap_or(3000);
    }
    if let Some(v) = map.get("preloadPages") {
        settings.preload_pages = v.parse().unwrap_or(3);
    }
    if let Some(v) = map.get("thumbnailSize") {
        settings.thumbnail_size = v.parse().unwrap_or(300);
    }
    if let Some(v) = map.get("autoScanInterval") {
        settings.auto_scan_interval = v.parse().unwrap_or(5);
    }

    Ok(normalize_settings(settings))
}

#[tauri::command]
pub async fn save_settings(db: State<'_, DbState>, settings: AppSettings) -> Result<(), AppError> {
    let settings = normalize_settings(settings);
    let mut conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;
    let thumbnail_size_value = settings.thumbnail_size.to_string();
    let tx = conn.transaction()?;
    let mut stmt = tx.prepare(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )?;
    stmt.execute(["theme", &settings.theme])?;
    stmt.execute(["readerMode", &settings.reader_mode])?;
    stmt.execute(["fitMode", &settings.fit_mode])?;
    stmt.execute(["direction", &settings.direction])?;
    stmt.execute(["background", &settings.background])?;
    stmt.execute(["uiHideDelay", &settings.ui_hide_delay.to_string()])?;
    stmt.execute(["preloadPages", &settings.preload_pages.to_string()])?;
    stmt.execute(["thumbnailSize", &thumbnail_size_value])?;
    stmt.execute(["autoScanInterval", &settings.auto_scan_interval.to_string()])?;
    drop(stmt);
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub async fn backup_library(db: State<'_, DbState>, path: String) -> Result<(), AppError> {
    crate::db::backup_database(&db, &PathBuf::from(path))
}

fn normalize_settings(mut settings: AppSettings) -> AppSettings {
    settings.theme = match settings.theme.as_str() {
        "light" => "light".to_string(),
        "system" => "system".to_string(),
        _ => "dark".to_string(),
    };
    settings.reader_mode = match settings.reader_mode.as_str() {
        "double" => "double".to_string(),
        "webtoon" => "webtoon".to_string(),
        _ => "single".to_string(),
    };
    settings.fit_mode = match settings.fit_mode.as_str() {
        "fit_page" | "fitPage" => "fitPage".to_string(),
        "fit_width" | "fitWidth" => "fitWidth".to_string(),
        "fit_height" | "fitHeight" => "fitHeight".to_string(),
        "original" => "original".to_string(),
        _ => "fitWidth".to_string(),
    };
    settings.direction = match settings.direction.as_str() {
        "rtl" => "rtl".to_string(),
        _ => "ltr".to_string(),
    };
    settings.background = match settings.background.as_str() {
        "dark" => "dark".to_string(),
        "white" => "white".to_string(),
        _ => "black".to_string(),
    };
    settings.ui_hide_delay = settings.ui_hide_delay.clamp(0, 30_000);
    settings.preload_pages = settings.preload_pages.clamp(0, 20);
    settings.thumbnail_size = settings.thumbnail_size.clamp(96, 1024);
    settings.auto_scan_interval = settings.auto_scan_interval.clamp(0, 1440);
    settings
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_settings_accepts_legacy_fit_mode_values() {
        let settings = AppSettings {
            fit_mode: "fit_width".to_string(),
            ..AppSettings::default()
        };

        assert_eq!(normalize_settings(settings).fit_mode, "fitWidth");
    }

    #[test]
    fn normalize_settings_clamps_numeric_values() {
        let settings = AppSettings {
            ui_hide_delay: -10,
            preload_pages: 100,
            thumbnail_size: 10,
            ..AppSettings::default()
        };
        let normalized = normalize_settings(settings);

        assert_eq!(normalized.ui_hide_delay, 0);
        assert_eq!(normalized.preload_pages, 20);
        assert_eq!(normalized.thumbnail_size, 96);
    }
}
