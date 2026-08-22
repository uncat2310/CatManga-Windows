use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;

use crate::db::models::{NewComic, NewPage};
use crate::error::AppError;
use crate::parser::{
    is_image_file, title_from_path, ComicParser, MAX_ARCHIVE_ENTRIES, MAX_PAGE_BYTES,
};

const MAX_METADATA_BYTES: u64 = 8 * 1024 * 1024;

pub struct EpubParser;

#[derive(Debug)]
struct ManifestItem {
    href: String,
    media_type: String,
}

#[derive(Debug, Default)]
struct Package {
    title: Option<String>,
    author: Option<String>,
    manifest: HashMap<String, ManifestItem>,
    manifest_order: Vec<String>,
    spine: Vec<String>,
}

impl ComicParser for EpubParser {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let file = File::open(path)?;
        let mut archive = zip::ZipArchive::new(file)?;
        if archive.len() > MAX_ARCHIVE_ENTRIES {
            return Err(AppError::Parse(format!(
                "EPUB contains too many entries (maximum {MAX_ARCHIVE_ENTRIES})"
            )));
        }

        let container = read_string_entry(&mut archive, "META-INF/container.xml")?;
        let opf_path = parse_container_path(&container)?;
        let opf = read_string_entry(&mut archive, &opf_path)?;
        let package = parse_package(&opf)?;

        let mut image_paths = Vec::new();
        let mut seen = HashSet::new();
        for idref in &package.spine {
            let item = package.manifest.get(idref).ok_or_else(|| {
                AppError::Parse(format!(
                    "EPUB spine references missing manifest item {idref}"
                ))
            })?;
            let content_path = resolve_archive_path(&opf_path, &item.href)?;
            if is_raster_image(item, &content_path) {
                if seen.insert(content_path.clone()) {
                    validate_archive_image(&mut archive, &content_path)?;
                    image_paths.push(content_path);
                }
                continue;
            }
            if !is_content_document(&item.media_type) {
                continue;
            }
            let content = read_string_entry(&mut archive, &content_path).map_err(|error| {
                AppError::Parse(format!(
                    "Unable to read EPUB spine item {content_path}: {error}"
                ))
            })?;
            for reference in extract_image_references(&content)? {
                let image_path = resolve_archive_path(&content_path, &reference)?;
                if is_image_file(Path::new(&image_path)) && seen.insert(image_path.clone()) {
                    validate_archive_image(&mut archive, &image_path)?;
                    image_paths.push(image_path);
                }
            }
        }

        // Some fixed-layout EPUBs omit usable XHTML image references. In that case,
        // retain deterministic manifest order rather than failing the whole import.
        if image_paths.is_empty() {
            for id in &package.manifest_order {
                let Some(item) = package.manifest.get(id) else {
                    continue;
                };
                if !item.media_type.to_ascii_lowercase().starts_with("image/") {
                    continue;
                }
                let image_path = resolve_archive_path(&opf_path, &item.href)?;
                if !is_image_file(Path::new(&image_path)) {
                    continue;
                }
                if seen.insert(image_path.clone()) {
                    validate_archive_image(&mut archive, &image_path)?;
                    image_paths.push(image_path);
                }
            }
        }

        if image_paths.is_empty() {
            return Err(AppError::Parse("No comic images found in EPUB".to_string()));
        }

        let pages: Vec<_> = image_paths
            .into_iter()
            .enumerate()
            .map(|(index, path)| NewPage {
                index: index as i64,
                path,
                width: None,
                height: None,
            })
            .collect();
        let comic = NewComic {
            title: package.title.unwrap_or_else(|| title_from_path(path)),
            author: package.author,
            description: None,
            cover_path: pages.first().map(|page| page.path.clone()),
            file_path: path.to_string_lossy().to_string(),
            format: "epub".to_string(),
            page_count: pages.len() as i64,
            is_manga: false,
            bookmark_data: None,
            tags: Vec::new(),
            content_fingerprint: None,
        };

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

fn read_string_entry(archive: &mut zip::ZipArchive<File>, path: &str) -> Result<String, AppError> {
    let mut entry = archive.by_name(path)?;
    if entry.size() > MAX_METADATA_BYTES {
        return Err(AppError::Parse(format!("EPUB entry {path} is too large")));
    }
    let mut content = String::with_capacity(entry.size() as usize);
    entry.read_to_string(&mut content)?;
    Ok(content)
}

fn validate_archive_image(archive: &mut zip::ZipArchive<File>, path: &str) -> Result<(), AppError> {
    let entry = archive
        .by_name(path)
        .map_err(|_| AppError::NotFound(format!("EPUB image {path} not found")))?;
    if entry.size() > MAX_PAGE_BYTES {
        return Err(AppError::Parse(format!(
            "Page {path} exceeds the 64 MiB limit"
        )));
    }
    Ok(())
}

fn parse_container_path(xml: &str) -> Result<String, AppError> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);
    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element))
                if element.local_name().as_ref() == b"rootfile" =>
            {
                if let Some(path) = attribute(&element, b"full-path", reader.decoder())? {
                    return percent_decode(&path);
                }
            }
            Ok(Event::Eof) => break,
            Err(error) => return Err(AppError::Parse(format!("Invalid EPUB container: {error}"))),
            _ => {}
        }
    }
    Err(AppError::Parse(
        "EPUB container does not reference an OPF package".to_string(),
    ))
}

fn parse_package(xml: &str) -> Result<Package, AppError> {
    let mut package = Package::default();
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);
    let mut text_target: Option<&str> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) => match element.local_name().as_ref() {
                b"title" => text_target = Some("title"),
                b"creator" => text_target = Some("creator"),
                b"item" => add_manifest_item(&mut package, &element, reader.decoder())?,
                b"itemref" => add_spine_item(&mut package, &element, reader.decoder())?,
                _ => {}
            },
            Ok(Event::Empty(element)) => match element.local_name().as_ref() {
                b"item" => add_manifest_item(&mut package, &element, reader.decoder())?,
                b"itemref" => add_spine_item(&mut package, &element, reader.decoder())?,
                _ => {}
            },
            Ok(Event::Text(text)) => {
                let value = text
                    .decode()
                    .map_err(|error| AppError::Parse(format!("Invalid EPUB metadata: {error}")))?
                    .trim()
                    .to_string();
                if !value.is_empty() {
                    match text_target {
                        Some("title") if package.title.is_none() => package.title = Some(value),
                        Some("creator") if package.author.is_none() => package.author = Some(value),
                        _ => {}
                    }
                }
            }
            Ok(Event::End(element))
                if matches!(element.local_name().as_ref(), b"title" | b"creator") =>
            {
                text_target = None;
            }
            Ok(Event::Eof) => break,
            Err(error) => return Err(AppError::Parse(format!("Invalid EPUB package: {error}"))),
            _ => {}
        }
    }
    Ok(package)
}

fn add_manifest_item(
    package: &mut Package,
    element: &BytesStart<'_>,
    decoder: quick_xml::encoding::Decoder,
) -> Result<(), AppError> {
    let Some(id) = attribute(element, b"id", decoder)? else {
        return Ok(());
    };
    let Some(href) = attribute(element, b"href", decoder)? else {
        return Ok(());
    };
    let media_type = attribute(element, b"media-type", decoder)?.unwrap_or_default();
    package.manifest_order.push(id.clone());
    package
        .manifest
        .insert(id, ManifestItem { href, media_type });
    Ok(())
}

fn add_spine_item(
    package: &mut Package,
    element: &BytesStart<'_>,
    decoder: quick_xml::encoding::Decoder,
) -> Result<(), AppError> {
    if let Some(idref) = attribute(element, b"idref", decoder)? {
        package.spine.push(idref);
    }
    Ok(())
}

fn extract_image_references(xml: &str) -> Result<Vec<String>, AppError> {
    let mut references = Vec::new();
    let mut reader = Reader::from_str(xml);
    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element))
                if matches!(element.local_name().as_ref(), b"img" | b"image") =>
            {
                for name in [b"src".as_slice(), b"href".as_slice()] {
                    if let Some(value) = attribute(&element, name, reader.decoder())? {
                        references.push(value);
                        break;
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(error) => return Err(AppError::Parse(format!("Invalid EPUB page: {error}"))),
            _ => {}
        }
    }
    Ok(references)
}

fn attribute(
    element: &BytesStart<'_>,
    name: &[u8],
    decoder: quick_xml::encoding::Decoder,
) -> Result<Option<String>, AppError> {
    for attribute in element.attributes().with_checks(false) {
        let attribute = attribute
            .map_err(|error| AppError::Parse(format!("Invalid XML attribute: {error}")))?;
        if attribute.key.local_name().as_ref() == name {
            return attribute
                .decoded_and_normalized_value(quick_xml::XmlVersion::default(), decoder)
                .map(|value| Some(value.into_owned()))
                .map_err(|error| AppError::Parse(format!("Invalid XML attribute: {error}")));
        }
    }
    Ok(None)
}

fn resolve_archive_path(base_file: &str, reference: &str) -> Result<String, AppError> {
    let reference = reference
        .split(['#', '?'])
        .next()
        .unwrap_or_default()
        .replace('\\', "/");
    let reference = percent_decode(&reference)?;
    if reference.is_empty()
        || reference.starts_with('/')
        || reference.contains("://")
        || reference.starts_with("data:")
    {
        return Err(AppError::Parse(format!(
            "Unsupported EPUB resource reference: {reference}"
        )));
    }

    let joined = Path::new(base_file)
        .parent()
        .unwrap_or_else(|| Path::new(""))
        .join(reference);
    let mut normalized = PathBuf::new();
    for component in joined.components() {
        match component {
            Component::Normal(part) => normalized.push(part),
            Component::ParentDir => {
                if !normalized.pop() {
                    return Err(AppError::Parse(
                        "EPUB resource escapes the archive root".to_string(),
                    ));
                }
            }
            Component::CurDir => {}
            _ => {
                return Err(AppError::Parse(
                    "EPUB resource has an invalid archive path".to_string(),
                ));
            }
        }
    }
    Ok(normalized.to_string_lossy().replace('\\', "/"))
}

fn is_content_document(media_type: &str) -> bool {
    let media_type = media_type.to_ascii_lowercase();
    media_type.starts_with("application/xhtml+xml")
        || media_type.starts_with("text/html")
        || media_type.starts_with("image/svg+xml")
}

fn is_raster_image(item: &ManifestItem, path: &str) -> bool {
    item.media_type.to_ascii_lowercase().starts_with("image/") && is_image_file(Path::new(path))
}

fn percent_decode(value: &str) -> Result<String, AppError> {
    let mut decoded = Vec::with_capacity(value.len());
    let bytes = value.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            if index + 2 >= bytes.len() {
                return Err(AppError::Parse(format!(
                    "Invalid percent-encoded EPUB path: {value}"
                )));
            }
            let high = hex_value(bytes[index + 1]).ok_or_else(|| {
                AppError::Parse(format!("Invalid percent-encoded EPUB path: {value}"))
            })?;
            let low = hex_value(bytes[index + 2]).ok_or_else(|| {
                AppError::Parse(format!("Invalid percent-encoded EPUB path: {value}"))
            })?;
            decoded.push((high << 4) | low);
            index += 3;
        } else {
            decoded.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8(decoded)
        .map_err(|_| AppError::Parse(format!("EPUB path is not valid UTF-8: {value}")))
}

fn hex_value(value: u8) -> Option<u8> {
    match value {
        b'0'..=b'9' => Some(value - b'0'),
        b'a'..=b'f' => Some(value - b'a' + 10),
        b'A'..=b'F' => Some(value - b'A' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::time::{SystemTime, UNIX_EPOCH};
    use zip::write::SimpleFileOptions;

    #[test]
    fn package_parser_preserves_spine_order() {
        let package = parse_package(
            r#"<package><metadata><dc:title>Book</dc:title></metadata><manifest>
            <item id="p2" href="2.xhtml" media-type="application/xhtml+xml"/>
            <item id="p1" href="1.xhtml" media-type="application/xhtml+xml"/>
            </manifest><spine><itemref idref="p1"/><itemref idref="p2"/></spine></package>"#,
        )
        .expect("parse package");

        assert_eq!(package.title.as_deref(), Some("Book"));
        assert_eq!(package.spine, ["p1", "p2"]);
    }

    #[test]
    fn svg_is_treated_as_a_content_document() {
        assert!(is_content_document("image/svg+xml"));
        assert!(!is_content_document("image/jpeg"));
    }

    #[test]
    fn archive_paths_cannot_escape_root() {
        assert_eq!(
            resolve_archive_path("OPS/pages/1.xhtml", "../images/1.jpg").expect("resolve image"),
            "OPS/images/1.jpg"
        );
        assert!(resolve_archive_path("OPS/1.xhtml", "../../secret.jpg").is_err());
    }

    #[test]
    fn archive_paths_decode_uri_escapes() {
        assert_eq!(
            resolve_archive_path("OPS/pages/1.xhtml", "../images/page%201.jpg")
                .expect("resolve escaped image"),
            "OPS/images/page 1.jpg"
        );
    }

    #[test]
    fn epub_parser_uses_spine_image_order() {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        let path = std::env::temp_dir().join(format!("mangaviewer-{unique}.epub"));
        let file = File::create(&path).expect("create epub");
        let mut writer = zip::ZipWriter::new(file);
        let options = SimpleFileOptions::default();
        let entries = [
            (
                "META-INF/container.xml",
                r#"<container><rootfiles><rootfile full-path="OPS/content.opf"/></rootfiles></container>"#,
            ),
            (
                "OPS/content.opf",
                r#"<package><metadata><dc:title>Ordered</dc:title></metadata><manifest>
                <item id="second" href="pages/2.svg" media-type="image/svg+xml"/>
                <item id="first" href="pages/1.xhtml" media-type="application/xhtml+xml"/>
                </manifest><spine><itemref idref="first"/><itemref idref="second"/></spine></package>"#,
            ),
            (
                "OPS/pages/1.xhtml",
                r#"<html><img src="../images/1.jpg"/></html>"#,
            ),
            (
                "OPS/pages/2.svg",
                r#"<svg><image href="../images/2.jpg"/></svg>"#,
            ),
            ("OPS/images/1.jpg", "image-one"),
            ("OPS/images/2.jpg", "image-two"),
        ];
        for (name, content) in entries {
            writer.start_file(name, options).expect("start entry");
            writer.write_all(content.as_bytes()).expect("write entry");
        }
        writer.finish().expect("finish epub");

        let (_, pages) = EpubParser::parse(&path).expect("parse epub");
        std::fs::remove_file(&path).expect("remove epub");

        assert_eq!(pages[0].path, "OPS/images/1.jpg");
        assert_eq!(pages[1].path, "OPS/images/2.jpg");
    }
}
