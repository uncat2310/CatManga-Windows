use std::fs::File;
use std::io::Read;
use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{
    comicinfo, is_image_file, natural_sort_strings, title_from_path, ComicParser,
    MAX_ARCHIVE_ENTRIES, MAX_PAGE_BYTES,
};

pub struct CbzParser;

impl ComicParser for CbzParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let file = File::open(path)?;
        let mut archive = zip::ZipArchive::new(file)?;
        if archive.len() > MAX_ARCHIVE_ENTRIES {
            return Err(AppError::Parse(format!(
                "Archive contains too many entries (maximum {MAX_ARCHIVE_ENTRIES})"
            )));
        }

        let mut image_entries: Vec<String> = Vec::new();
        for i in 0..archive.len() {
            let entry = archive.by_index(i)?;
            if entry.is_file() {
                let name = entry.name().to_string();
                if is_image_file(Path::new(&name)) {
                    if entry.size() > MAX_PAGE_BYTES {
                        return Err(AppError::Parse(format!(
                            "Page {name} exceeds the 64 MiB limit"
                        )));
                    }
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

        let mut comic = NewComic {
            title: title_from_path(path),
            author: None,
            description: None,
            cover_path: pages.first().map(|p| p.path.clone()),
            file_path: path.to_string_lossy().to_string(),
            format: "cbz".to_string(),
            page_count: pages.len() as i64,
            is_manga: false,
            bookmark_data: None,
            tags: Vec::new(),
            content_fingerprint: None,
        };

        if let Some(metadata) = read_comic_info(&mut archive)? {
            if let Ok(info) = comicinfo::parse(&metadata) {
                comicinfo::apply(&mut comic, info);
            }
        }

        Ok((comic, pages))
    }

    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError> {
        let file = File::open(path)?;
        let mut archive = zip::ZipArchive::new(file)?;
        let mut entry = archive.by_name(page_path)?;
        if entry.size() > MAX_PAGE_BYTES {
            return Err(AppError::Parse(format!(
                "Page {page_path} exceeds the 64 MiB limit"
            )));
        }
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes)?;
        Ok(bytes)
    }
}

fn read_comic_info(archive: &mut zip::ZipArchive<File>) -> Result<Option<Vec<u8>>, AppError> {
    for index in 0..archive.len() {
        let entry = archive.by_index(index)?;
        if entry.is_file()
            && Path::new(entry.name())
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.eq_ignore_ascii_case("ComicInfo.xml"))
        {
            let mut bytes = Vec::new();
            entry.take(1024 * 1024 + 1).read_to_end(&mut bytes)?;
            return Ok(Some(bytes));
        }
    }
    Ok(None)
}
