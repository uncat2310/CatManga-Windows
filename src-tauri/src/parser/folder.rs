use std::fs;
use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{
    comicinfo, is_image_file, natural_sort_paths, title_from_path, ComicParser, MAX_FOLDER_DEPTH,
    MAX_PAGE_BYTES,
};

pub struct FolderParser;

impl ComicParser for FolderParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let mut image_files = Vec::new();
        Self::collect_images(path, &mut image_files, 0)?;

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

        let mut comic = NewComic {
            title: title_from_path(path),
            author: None,
            description: None,
            cover_path: pages.first().map(|p| p.path.clone()),
            file_path: path.to_string_lossy().to_string(),
            format: "folder".to_string(),
            page_count: pages.len() as i64,
            is_manga: false,
            bookmark_data: None,
            tags: Vec::new(),
            content_fingerprint: None,
        };

        let metadata_path = fs::read_dir(path)?.find_map(|entry| {
            let entry = entry.ok()?;
            let name = entry.file_name();
            name.to_str()
                .filter(|name| name.eq_ignore_ascii_case("ComicInfo.xml"))
                .map(|_| entry.path())
        });
        if let Some(metadata_path) = metadata_path {
            if let Ok(bytes) = fs::read(metadata_path) {
                if let Ok(info) = comicinfo::parse(&bytes) {
                    comicinfo::apply(&mut comic, info);
                }
            }
        }

        Ok((comic, pages))
    }

    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError> {
        let full = path.join(page_path);
        if fs::metadata(&full)?.len() > MAX_PAGE_BYTES {
            return Err(AppError::Parse(format!(
                "Page {page_path} exceeds the 64 MiB limit"
            )));
        }
        let bytes = fs::read(&full)?;
        Ok(bytes)
    }
}

impl FolderParser {
    fn collect_images(
        current: &Path,
        out: &mut Vec<std::path::PathBuf>,
        depth: usize,
    ) -> Result<(), AppError> {
        if depth > MAX_FOLDER_DEPTH {
            return Err(AppError::Parse(format!(
                "Folder nesting exceeds {MAX_FOLDER_DEPTH} levels"
            )));
        }
        if !current.is_dir() {
            return Ok(());
        }
        let mut entries: Vec<_> = fs::read_dir(current)?.collect::<Result<Vec<_>, _>>()?;
        entries.sort_by_key(|a| a.file_name());

        for entry in entries {
            let path = entry.path();
            let file_type = entry.file_type()?;
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() {
                Self::collect_images(&path, out, depth + 1)?;
            } else if file_type.is_file() && is_image_file(&path) {
                if entry.metadata()?.len() > MAX_PAGE_BYTES {
                    return Err(AppError::Parse(format!(
                        "Page {} exceeds the 64 MiB limit",
                        path.display()
                    )));
                }
                out.push(path);
            }
        }
        Ok(())
    }
}
