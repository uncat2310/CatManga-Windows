use std::fs;
use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{is_image_file, natural_sort_paths, title_from_path, ComicParser};

pub struct FolderParser;

impl ComicParser for FolderParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let mut image_files = Vec::new();
        Self::collect_images(path, &mut image_files)?;

        if image_files.is_empty() {
            return Err(AppError::Parse("No images found in folder".to_string()));
        }

        natural_sort_paths(&mut image_files);

        let mut pages = Vec::new();
        for (idx, file) in image_files.iter().enumerate() {
            let relative = file
                .strip_prefix(path)
                .unwrap_or(file)
                .to_string_lossy()
                .to_string();
            pages.push(NewPage {
                index: idx as i64,
                path: relative,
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
            format: "folder".to_string(),
            page_count: pages.len() as i64,
            is_manga: false,
            bookmark_data: None,
        };

        Ok((comic, pages))
    }

    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError> {
        let full = path.join(page_path);
        let bytes = fs::read(&full)?;
        Ok(bytes)
    }
}

impl FolderParser {
    fn collect_images(current: &Path, out: &mut Vec<std::path::PathBuf>) -> Result<(), AppError> {
        if !current.is_dir() {
            return Ok(());
        }
        let mut entries: Vec<_> = fs::read_dir(current)?.collect::<Result<Vec<_>, _>>()?;
        entries.sort_by_key(|a| a.file_name());

        for entry in entries {
            let path = entry.path();
            if path.is_dir() {
                Self::collect_images(&path, out)?;
            } else if is_image_file(&path) {
                out.push(path);
            }
        }
        Ok(())
    }
}
