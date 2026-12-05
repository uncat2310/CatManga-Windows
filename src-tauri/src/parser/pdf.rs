#[cfg(target_os = "windows")]
use std::collections::hash_map::DefaultHasher;
#[cfg(target_os = "windows")]
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
#[cfg(target_os = "windows")]
use std::sync::OnceLock;

use image::DynamicImage;
use pdfium_render::prelude::*;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::ComicParser;

#[cfg(target_os = "windows")]
static EMBEDDED_PDFIUM_DLL: &[u8] = include_bytes!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/resources/windows/pdfium.dll"
));

#[cfg(target_os = "windows")]
fn embedded_pdfium_hash() -> u64 {
    static HASH: OnceLock<u64> = OnceLock::new();
    *HASH.get_or_init(|| {
        let mut hasher = DefaultHasher::new();
        EMBEDDED_PDFIUM_DLL.hash(&mut hasher);
        hasher.finish()
    })
}

#[cfg(target_os = "windows")]
pub fn ensure_embedded_pdfium(base_dir: &Path) -> Result<PathBuf, AppError> {
    let runtime_dir = base_dir.join("runtime");
    let target = runtime_dir.join(format!(
        "pdfium-{}-{:016x}.dll",
        EMBEDDED_PDFIUM_DLL.len(),
        embedded_pdfium_hash()
    ));

    if target.is_file()
        && std::fs::metadata(&target)
            .map(|m| m.len() as usize == EMBEDDED_PDFIUM_DLL.len())
            .unwrap_or(false)
    {
        return Ok(target);
    }

    std::fs::create_dir_all(&runtime_dir)?;
    let tmp = runtime_dir.join(format!("pdfium-{}.tmp", std::process::id()));
    std::fs::write(&tmp, EMBEDDED_PDFIUM_DLL)?;
    if let Err(err) = std::fs::rename(&tmp, &target) {
        let _ = std::fs::remove_file(&tmp);
        if target.is_file()
            && std::fs::metadata(&target)
                .map(|m| m.len() as usize == EMBEDDED_PDFIUM_DLL.len())
                .unwrap_or(false)
        {
            return Ok(target);
        }
        return Err(err.into());
    }
    Ok(target)
}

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

    #[cfg(target_os = "windows")]
    if let Ok(extracted) = ensure_embedded_pdfium(&std::env::temp_dir().join("CatManga")) {
        return Some(extracted);
    }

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

        let (mut comic, page_list) =
            crate::parser::parsed_comic(path, "pdf", (0..page_count).map(|i| i.to_string()));
        let metadata = document.metadata();
        if let Some(title) = metadata.get(PdfDocumentMetadataTagType::Title) {
            comic.title = title.value().to_string();
        }
        comic.author = metadata
            .get(PdfDocumentMetadataTagType::Author)
            .map(|a| a.value().to_string());

        Ok((comic, page_list))
    }

    fn extract_page(path: &Path, page_path: &str) -> Result<Vec<u8>, AppError> {
        crate::parser::encode_jpeg(&render_page(path, page_path)?)
    }
}

pub fn render_page(path: &Path, page_path: &str) -> Result<DynamicImage, AppError> {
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
    Ok(bitmap.as_image())
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    fn embedded_pdfium_extracts_and_renders_demo_pdf() {
        let temp = tempfile::tempdir().expect("tempdir");
        let dll = ensure_embedded_pdfium(temp.path()).expect("extract embedded pdfium");
        assert!(dll.is_file());
        // Second call should reuse the cached DLL cleanly.
        let dll_again = ensure_embedded_pdfium(temp.path()).expect("reuse extracted pdfium");
        assert_eq!(dll, dll_again);

        let demo_pdf = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("repo root")
            .join("UI-QA")
            .join("Demo PDF.pdf");
        if demo_pdf.is_file() {
            std::env::set_var("PDFIUM_LIBRARY_PATH", &dll);
            let (comic, pages) = PdfParser::parse(&demo_pdf).expect("parse Demo PDF.pdf");
            assert!(!pages.is_empty());
            assert_eq!(comic.page_count as usize, pages.len());
            let img = render_page(&demo_pdf, &pages[0].path).expect("render page 0");
            assert!(img.width() > 0 && img.height() > 0);
        }
    }
}
