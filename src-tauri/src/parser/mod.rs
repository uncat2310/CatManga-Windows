use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use std::path::{Path, PathBuf};

pub mod cbr;
pub mod cbz;
pub mod comicinfo;
pub mod epub;
pub mod folder;
pub mod pdf;
mod sevenz;

pub const MAX_ARCHIVE_ENTRIES: usize = 10_000;
pub const MAX_PAGE_BYTES: u64 = 64 * 1024 * 1024;
pub const MAX_FOLDER_DEPTH: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ComicFormat {
    Cbz,
    Cbr,
    Epub,
    Pdf,
    Folder,
    SevenZip,
}

impl std::fmt::Display for ComicFormat {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ComicFormat::Cbz => write!(f, "cbz"),
            ComicFormat::Cbr => write!(f, "cbr"),
            ComicFormat::Epub => write!(f, "epub"),
            ComicFormat::Pdf => write!(f, "pdf"),
            ComicFormat::Folder => write!(f, "folder"),
            ComicFormat::SevenZip => write!(f, "7z"),
        }
    }
}

impl ComicFormat {
    pub fn from_path(path: &Path) -> Option<Self> {
        if path.is_dir() {
            return Some(ComicFormat::Folder);
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())?;
        match ext.as_str() {
            "cbz" | "zip" => Some(ComicFormat::Cbz),
            "cbr" | "rar" => Some(ComicFormat::Cbr),
            "epub" => Some(ComicFormat::Epub),
            "pdf" => Some(ComicFormat::Pdf),
            "7z" | "cb7" => Some(ComicFormat::SevenZip),
            _ => None,
        }
    }
}

pub fn parsed_comic(
    path: &Path,
    format: &str,
    paths: impl IntoIterator<Item = String>,
) -> (NewComic, Vec<NewPage>) {
    let pages: Vec<NewPage> = paths
        .into_iter()
        .enumerate()
        .map(|(i, path)| NewPage {
            index: i as i64,
            path,
            width: None,
            height: None,
        })
        .collect();
    let comic = NewComic {
        title: title_from_path(path),
        author: None,
        description: None,
        cover_path: pages.first().map(|p| p.path.clone()),
        file_path: path.to_string_lossy().into_owned(),
        format: format.into(),
        page_count: pages.len() as i64,
        is_manga: false,
        bookmark_data: None,
        tags: Vec::new(),
        content_fingerprint: None,
    };
    (comic, pages)
}

pub fn encode_jpeg(image: &image::DynamicImage) -> Result<Vec<u8>, AppError> {
    let mut bytes = Vec::with_capacity(32 * 1024);
    let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut bytes, 82);
    encoder
        .encode_image(image)
        .map_err(|error| AppError::Internal(error.to_string()))?;
    Ok(bytes)
}

pub trait ComicParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError>;
    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError>;
}

pub fn detect_and_parse(path: &Path) -> Result<(ComicFormat, NewComic, Vec<NewPage>), AppError> {
    let format = ComicFormat::from_path(path)
        .ok_or_else(|| AppError::UnsupportedFormat(format!("{:?}", path)))?;

    let (comic, pages) = match format {
        ComicFormat::Cbz => cbz::CbzParser::parse(path),
        ComicFormat::Cbr => {
            // Some .cbr files are actually zip files
            if let Ok(result) = cbz::CbzParser::parse(path) {
                Ok(result)
            } else {
                cbr::CbrParser::parse(path)
            }
        }
        ComicFormat::Epub => epub::EpubParser::parse(path),
        ComicFormat::Pdf => pdf::PdfParser::parse(path),
        ComicFormat::Folder => folder::FolderParser::parse(path),
        ComicFormat::SevenZip => sevenz::SevenZip::parse(path),
    }?;

    Ok((format, comic, pages))
}

pub fn extract_page(
    format: ComicFormat,
    path: &Path,
    page_path: &str,
) -> Result<Vec<u8>, AppError> {
    match format {
        ComicFormat::Cbz => cbz::CbzParser::extract_page(path, page_path),
        ComicFormat::Cbr => {
            if let Ok(bytes) = cbz::CbzParser::extract_page(path, page_path) {
                Ok(bytes)
            } else {
                cbr::CbrParser::extract_page(path, page_path)
            }
        }
        ComicFormat::Epub => epub::EpubParser::extract_page(path, page_path),
        ComicFormat::Pdf => pdf::PdfParser::extract_page(path, page_path),
        ComicFormat::Folder => folder::FolderParser::extract_page(path, page_path),
        ComicFormat::SevenZip => sevenz::SevenZip::extract_page(path, page_path),
    }
}

pub fn is_image_file(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase());
    matches!(
        ext.as_deref(),
        Some("jpg") | Some("jpeg") | Some("png") | Some("webp") | Some("gif") | Some("bmp")
    )
}

pub fn natural_sort_paths(paths: &mut [PathBuf]) {
    paths.sort_by(|a, b| {
        let a_str = a.to_string_lossy();
        let b_str = b.to_string_lossy();
        natord::compare(&a_str, &b_str)
    });
}

pub fn natural_sort_strings(paths: &mut [String]) {
    paths.sort_by(|a, b| natord::compare(a, b));
}

pub fn title_from_path(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn image_detection_matches_enabled_decoders() {
        assert!(is_image_file(Path::new("001.jpg")));
        assert!(is_image_file(Path::new("001.webp")));
        assert!(!is_image_file(Path::new("001.avif")));
    }
}
