use std::fs::File;
use std::io::Read;
use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{is_image_file, natural_sort_strings, title_from_path, ComicParser};

pub struct CbzParser;

impl ComicParser for CbzParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let file = File::open(path)?;
        let mut archive = zip::ZipArchive::new(file)?;

        let mut image_entries: Vec<String> = Vec::new();
        for i in 0..archive.len() {
            let entry = archive.by_index(i)?;
            if entry.is_file() {
                let name = entry.name().to_string();
                if is_image_file(Path::new(&name)) {
                    image_entries.push(name);
                }
            }
        }

        if image_entries.is_empty() {
            return Err(AppError::Parse(
                "No images found in CBZ archive".to_string(),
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
            format: "cbz".to_string(),
            page_count: pages.len() as i64,
            is_manga: false,
            bookmark_data: None,
        };

        Ok((comic, pages))
    }

    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError> {
        let file = File::open(path)?;
        let mut archive = zip::ZipArchive::new(file)?;
        let mut entry = archive.by_name(page_path)?;
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes)?;
        Ok(bytes)
    }
}
