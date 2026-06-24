use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{is_image_file, natural_sort_strings, title_from_path, ComicParser};

pub struct CbrParser;

impl ComicParser for CbrParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let archive = unrar::Archive::new(path)
            .open_for_listing()
            .map_err(|e| AppError::Parse(format!("Failed to open RAR: {:?}", e)))?;

        let mut image_entries: Vec<String> = Vec::new();
        for entry in archive {
            let header =
                entry.map_err(|e| AppError::Parse(format!("RAR listing error: {:?}", e)))?;
            if is_image_file(&header.filename) {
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

        let comic = NewComic {
            title: title_from_path(path),
            author: None,
            description: None,
            cover_path: pages.first().map(|p| p.path.clone()),
            file_path: path.to_string_lossy().to_string(),
            format: "cbr".to_string(),
            page_count: pages.len() as i64,
            is_manga: false,
            bookmark_data: None,
        };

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
