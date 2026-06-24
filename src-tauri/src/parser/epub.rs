use std::path::Path;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{is_image_file, title_from_path, ComicParser};

pub struct EpubParser;

impl ComicParser for EpubParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let epub = epub_parser::Epub::parse(path)
            .map_err(|e| AppError::Parse(format!("Failed to parse EPUB: {:?}", e)))?;

        // For comic/image EPUBs, use images in manifest order.
        // Filter to actual image files just in case.
        let mut images: Vec<(String, usize)> = epub
            .images
            .iter()
            .enumerate()
            .map(|(idx, img)| (img.href.clone(), idx))
            .filter(|(href, _)| is_image_file(Path::new(href)))
            .collect();

        // Fall back to reading-order pages if no dedicated images found.
        if images.is_empty() {
            for (idx, page) in epub.pages.iter().enumerate() {
                // Try to find an image referenced by the page content.
                for line in page.content.lines() {
                    let line = line.trim();
                    if is_image_file(Path::new(line)) {
                        images.push((line.to_string(), idx));
                        break;
                    }
                }
            }
        }

        if images.is_empty() {
            return Err(AppError::Parse("No images found in EPUB".to_string()));
        }

        let mut pages = Vec::new();
        for (idx, (href, _)) in images.iter().enumerate() {
            pages.push(NewPage {
                index: idx as i64,
                path: href.clone(),
                width: None,
                height: None,
            });
        }

        let title = epub
            .metadata
            .title
            .clone()
            .unwrap_or_else(|| title_from_path(path));
        let author = epub.metadata.author.clone();

        let comic = NewComic {
            title,
            author,
            description: None,
            cover_path: pages.first().map(|p| p.path.clone()),
            file_path: path.to_string_lossy().to_string(),
            format: "epub".to_string(),
            page_count: pages.len() as i64,
            is_manga: false,
            bookmark_data: None,
        };

        Ok((comic, pages))
    }

    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError> {
        let epub = epub_parser::Epub::parse(path)
            .map_err(|e| AppError::Parse(format!("Failed to parse EPUB: {:?}", e)))?;

        for img in epub.images {
            if img.href == page_path {
                return Ok(img.content);
            }
        }

        Err(AppError::NotFound(format!(
            "Page {} not found in EPUB",
            page_path
        )))
    }
}
