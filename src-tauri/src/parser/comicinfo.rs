use quick_xml::events::Event;
use quick_xml::Reader;

use crate::db::models::NewComic;
use crate::error::AppError;

const MAX_COMIC_INFO_BYTES: usize = 1024 * 1024;

#[derive(Debug, Default)]
pub struct ComicInfo {
    pub title: Option<String>,
    pub series: Option<String>,
    pub number: Option<String>,
    pub writer: Option<String>,
    pub summary: Option<String>,
    pub manga: Option<bool>,
    pub genres: Vec<String>,
}

pub fn parse(bytes: &[u8]) -> Result<ComicInfo, AppError> {
    if bytes.len() > MAX_COMIC_INFO_BYTES {
        return Err(AppError::Parse(
            "ComicInfo.xml exceeds the 1 MiB limit".to_string(),
        ));
    }
    let mut reader = Reader::from_reader(bytes);
    reader.config_mut().trim_text(true);
    let mut info = ComicInfo::default();
    let mut field: Option<Vec<u8>> = None;
    let mut buffer = Vec::new();

    loop {
        match reader.read_event_into(&mut buffer) {
            Ok(Event::Start(element)) => {
                field = Some(element.local_name().as_ref().to_ascii_lowercase());
            }
            Ok(Event::Text(text)) => {
                let value = text
                    .decode()
                    .map_err(|error| AppError::Parse(format!("Invalid ComicInfo.xml: {error}")))?
                    .trim()
                    .to_string();
                if value.is_empty() {
                    continue;
                }
                match field.as_deref() {
                    Some(b"title") => info.title = Some(value),
                    Some(b"series") => info.series = Some(value),
                    Some(b"number") => info.number = Some(value),
                    Some(b"writer") => info.writer = Some(value),
                    Some(b"summary") => info.summary = Some(value),
                    Some(b"manga") => {
                        info.manga = Some(matches!(
                            value.to_ascii_lowercase().as_str(),
                            "yes" | "true" | "1"
                        ));
                    }
                    Some(b"genre") => info.genres.push(value),
                    _ => {}
                }
            }
            Ok(Event::End(_)) => field = None,
            Ok(Event::Eof) => break,
            Err(error) => return Err(AppError::Parse(format!("Invalid ComicInfo.xml: {error}"))),
            _ => {}
        }
        buffer.clear();
    }
    Ok(info)
}

pub fn apply(comic: &mut NewComic, info: ComicInfo) {
    if let Some(title) = info.title.filter(|value| !value.is_empty()) {
        comic.title = title;
    } else if let Some(series) = info.series.filter(|value| !value.is_empty()) {
        comic.title = match info.number.filter(|value| !value.is_empty()) {
            Some(number) => format!("{series} #{number}"),
            None => series,
        };
    }
    if comic.author.is_none() {
        comic.author = info.writer.filter(|value| !value.is_empty());
    }
    if comic.description.is_none() {
        comic.description = info.summary.filter(|value| !value.is_empty());
    }
    if let Some(manga) = info.manga {
        comic.is_manga = manga;
    }
    for genre in info.genres.into_iter().flat_map(|genre| {
        genre
            .split([',', ';'])
            .map(str::trim)
            .map(str::to_string)
            .collect::<Vec<_>>()
    }) {
        if !genre.is_empty()
            && !comic
                .tags
                .iter()
                .any(|existing| existing.eq_ignore_ascii_case(&genre))
        {
            comic.tags.push(genre);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_and_applies_common_fields() {
        let info = parse(br#"<ComicInfo><Series>One Piece</Series><Number>7</Number><Writer>Oda</Writer><Summary>Story</Summary><Manga>Yes</Manga><Genre>Action, Shonen</Genre></ComicInfo>"#)
            .expect("parse ComicInfo");
        let mut comic = NewComic {
            title: "fallback".to_string(),
            author: None,
            description: None,
            cover_path: None,
            file_path: "book.cbz".to_string(),
            format: "cbz".to_string(),
            page_count: 1,
            is_manga: false,
            bookmark_data: None,
            tags: Vec::new(),
            content_fingerprint: None,
        };
        apply(&mut comic, info);
        assert_eq!(comic.title, "One Piece #7");
        assert_eq!(comic.author.as_deref(), Some("Oda"));
        assert_eq!(comic.description.as_deref(), Some("Story"));
        assert!(comic.is_manga);
        assert_eq!(comic.tags, vec!["Action", "Shonen"]);
    }
}
