use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{
    comicinfo, is_image_file, natural_sort_strings, title_from_path, ComicParser,
    MAX_ARCHIVE_ENTRIES, MAX_PAGE_BYTES,
};

pub struct CbrParser;

impl ComicParser for CbrParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let archive = unrar::Archive::new(path)
            .open_for_listing()
            .map_err(|e| AppError::Parse(format!("Failed to open RAR: {:?}", e)))?;

        let mut image_entries: Vec<String> = Vec::new();
        let mut entry_count = 0usize;
        for entry in archive {
            entry_count += 1;
            if entry_count > MAX_ARCHIVE_ENTRIES {
                return Err(AppError::Parse(format!(
                    "Archive contains too many entries (maximum {MAX_ARCHIVE_ENTRIES})"
                )));
            }
            let header =
                entry.map_err(|e| AppError::Parse(format!("RAR listing error: {:?}", e)))?;
            if is_image_file(&header.filename) {
                if header.unpacked_size > MAX_PAGE_BYTES {
                    return Err(AppError::Parse(format!(
                        "Page {} exceeds the 64 MiB limit",
                        header.filename.display()
                    )));
                }
                image_entries.push(header.filename.to_string_lossy().to_string());
            }
        }

        if image_entries.is_empty() {
            return Err(AppError::Parse(
                "No images found in CBR archive".to_string(),
            ));
        }

        natural_sort_strings(&mut image_entries);

        let mut pages = Vec::new();
        for (idx, path_in_archive) in image_entries.iter().enumerate() {
            pages.push(NewPage {
                index: idx as i64,
                path: path_in_archive.clone(),
                width: None,
                height: None,
            });
        }

        let mut comic = NewComic {
            title: title_from_path(path),
            author: None,
            description: None,
            cover_path: pages.first().map(|p| p.path.clone()),
            file_path: path.to_string_lossy().to_string(),
            format: "cbr".to_string(),
            page_count: pages.len() as i64,
            is_manga: false,
            bookmark_data: None,
            tags: Vec::new(),
            content_fingerprint: None,
        };
        if let Some(metadata) = read_comic_info(path).ok().flatten() {
            if let Ok(info) = comicinfo::parse(&metadata) {
                comicinfo::apply(&mut comic, info);
            }
        }

        Ok((comic, pages))
    }

    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError> {
        let archive = unrar::Archive::new(path)
            .open_for_processing()
            .map_err(|e| AppError::Parse(format!("Failed to open RAR: {:?}", e)))?;

        let mut archive = archive;
        loop {
            match archive.read_header() {
                Ok(Some(entry)) => {
                    if entry.entry().filename.to_string_lossy() == page_path {
                        if entry.entry().unpacked_size > MAX_PAGE_BYTES {
                            return Err(AppError::Parse(format!(
                                "Page {page_path} exceeds the 64 MiB limit"
                            )));
                        }
                        let (data, _rest) = entry
                            .read()
                            .map_err(|e| AppError::Parse(format!("RAR read error: {:?}", e)))?;
                        return Ok(data);
                    }
                    archive = entry
                        .skip()
                        .map_err(|e| AppError::Parse(format!("RAR skip error: {:?}", e)))?;
                }
                Ok(None) => break,
                Err(e) => return Err(AppError::Parse(format!("RAR processing error: {:?}", e))),
            }
        }

        Err(AppError::NotFound(format!(
            "Page {} not found in CBR",
            page_path
        )))
    }
}

fn read_comic_info(path: &Path) -> Result<Option<Vec<u8>>, AppError> {
    let archive = unrar::Archive::new(path)
        .open_for_processing()
        .map_err(|e| AppError::Parse(format!("Failed to open RAR: {:?}", e)))?;
    let mut archive = archive;
    loop {
        match archive.read_header() {
            Ok(Some(entry)) => {
                let filename = entry.entry().filename.clone();
                if filename
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.eq_ignore_ascii_case("ComicInfo.xml"))
                {
                    if entry.entry().unpacked_size > 1024 * 1024 {
                        return Err(AppError::Parse(
                            "ComicInfo.xml exceeds the 1 MiB limit".to_string(),
                        ));
                    }
                    let (bytes, _) = entry.read().map_err(|e| {
                        AppError::Parse(format!("RAR metadata read error: {:?}", e))
                    })?;
                    return Ok(Some(bytes));
                }
                archive = entry
                    .skip()
                    .map_err(|e| AppError::Parse(format!("RAR skip error: {:?}", e)))?;
            }
            Ok(None) => return Ok(None),
            Err(error) => {
                return Err(AppError::Parse(format!(
                    "RAR processing error: {:?}",
                    error
                )))
            }
        }
    }
}
