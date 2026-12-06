use std::fs::File;
use std::io::Read;
use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{
    comicinfo, is_image_file, natural_sort_strings, ComicParser, MAX_ARCHIVE_ENTRIES,
    MAX_PAGE_BYTES,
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
                let name = entry.name()?.into_owned();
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

        let (mut comic, pages) = crate::parser::parsed_comic(path, "cbz", image_entries);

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
        let mut bytes = Vec::with_capacity(entry.size() as usize);
        entry.read_to_end(&mut bytes)?;
        Ok(bytes)
    }
}

fn read_comic_info(archive: &mut zip::ZipArchive<File>) -> Result<Option<Vec<u8>>, AppError> {
    for index in 0..archive.len() {
        let entry = archive.by_index(index)?;
        let is_comic_info = entry.is_file()
            && entry.name().ok().is_some_and(|name| {
                Path::new(name.as_ref())
                    .file_name()
                    .and_then(|file_name| file_name.to_str())
                    .is_some_and(|file_name| file_name.eq_ignore_ascii_case("ComicInfo.xml"))
            });
        if is_comic_info {
            let mut bytes = Vec::new();
            entry.take(1024 * 1024 + 1).read_to_end(&mut bytes)?;
            return Ok(Some(bytes));
        }
    }
    Ok(None)
}
