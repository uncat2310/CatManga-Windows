use std::fs;
use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{
    comicinfo, is_image_file, natural_sort_paths, ComicParser, MAX_FOLDER_DEPTH, MAX_PAGE_BYTES,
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

        let (mut comic, pages) = crate::parser::parsed_comic(
            path,
            "folder",
            image_files.iter().map(|p| {
                p.strip_prefix(path)
                    .unwrap_or(p)
                    .to_string_lossy()
                    .into_owned()
            }),
        );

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
        use std::io::Read;
        let full = path.join(page_path);
        let mut file = fs::File::open(&full)?;
        let len = file.metadata()?.len();
        if len > MAX_PAGE_BYTES {
            return Err(AppError::Parse(format!(
                "Page {page_path} exceeds the 64 MiB limit"
            )));
        }
        let mut bytes = Vec::with_capacity(len as usize);
        file.read_to_end(&mut bytes)?;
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

        let has_pages = entries
            .iter()
            .any(|e| e.file_type().is_ok_and(|t| t.is_file()) && is_image_file(&e.path()));
        for entry in entries {
            let path = entry.path();
            let file_type = entry.file_type()?;
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() && !has_pages {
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
