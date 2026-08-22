use std::io::Cursor;
use std::path::{Path, PathBuf};

use image::ImageFormat;
use pdfium_render::prelude::*;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{title_from_path, ComicParser};

fn init_pdfium() -> Result<Pdfium, AppError> {
    if let Some(lib_path) = bundled_pdfium_path() {
        let bindings = Pdfium::bind_to_library(&lib_path)
            .map_err(|e| AppError::Parse(format!("Failed to bind bundled Pdfium: {}", e)))?;
        return Ok(Pdfium::new(bindings));
    }
    let bindings = Pdfium::bind_to_system_library().map_err(|e| {
        AppError::Parse(format!(
            "Failed to initialize Pdfium: {}. Make sure libpdfium is installed.",
            e
        ))
    })?;
    Ok(Pdfium::new(bindings))
}

fn bundled_pdfium_path() -> Option<PathBuf> {
    let configured_path = std::env::var_os("PDFIUM_LIBRARY_PATH").map(PathBuf::from);
    if configured_path.as_ref().is_some_and(|path| path.exists()) {
        return configured_path;
    }

    // The Tauri setup configures this path in packaged apps. This fallback lets
    // local commands and integration tests use the same checked-in library.
    #[cfg(target_os = "macos")]
    let development_path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("macos")
        .join("libpdfium.dylib");
    #[cfg(target_os = "windows")]
    let development_path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("windows")
        .join("pdfium.dll");
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let development_path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("linux")
        .join("libpdfium.so");

    development_path.exists().then_some(development_path)
}

pub struct PdfParser;

impl ComicParser for PdfParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let pdfium = init_pdfium()?;
        let document = pdfium
            .load_pdf_from_file(path, None)
            .map_err(|e| AppError::Parse(format!("Failed to load PDF: {}", e)))?;

        let pages = document.pages();
        let page_count = pages.len();

        let mut page_list = Vec::new();
        for i in 0..page_count {
            page_list.push(NewPage {
                index: i as i64,
                path: i.to_string(),
                width: None,
                height: None,
            });
        }

        let comic = NewComic {
            title: document
                .metadata()
                .get(PdfDocumentMetadataTagType::Title)
                .map(|t| t.value().to_string())
                .unwrap_or_else(|| title_from_path(path)),
            author: document
                .metadata()
                .get(PdfDocumentMetadataTagType::Author)
                .map(|t| t.value().to_string()),
            description: None,
            cover_path: page_list.first().map(|p| p.path.clone()),
            file_path: path.to_string_lossy().to_string(),
            format: "pdf".to_string(),
            page_count: page_count as i64,
            is_manga: false,
            bookmark_data: None,
            tags: Vec::new(),
            content_fingerprint: None,
        };

        Ok((comic, page_list))
    }

    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError> {
        let page_index: usize = page_path
            .parse()
            .map_err(|_| AppError::InvalidPage(format!("Invalid PDF page index: {}", page_path)))?;
        let page_index = u16::try_from(page_index).map_err(|_| {
            AppError::InvalidPage(format!("PDF page index is too large: {}", page_path))
        })?;

        let pdfium = init_pdfium()?;
        let document = pdfium
            .load_pdf_from_file(path, None)
            .map_err(|e| AppError::Parse(format!("Failed to load PDF: {}", e)))?;

        let page = document
            .pages()
            .get(page_index)
            .map_err(|e| AppError::InvalidPage(format!("PDF page error: {}", e)))?;

        let render_config = PdfRenderConfig::new()
            .set_target_width(1600)
            .set_maximum_height(2400);
        let bitmap = page
            .render_with_config(&render_config)
            .map_err(|e| AppError::Parse(format!("PDF render error: {}", e)))?;
        let image = bitmap.as_image();
        let mut bytes = Vec::new();
        image
            .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Jpeg)
            .map_err(|e| AppError::Internal(e.to_string()))?;
        Ok(bytes)
    }
}
