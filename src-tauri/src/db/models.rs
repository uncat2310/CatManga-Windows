#[derive(Debug, Clone)]
pub struct NewComic {
    pub title: String,
    pub author: Option<String>,
    pub description: Option<String>,
    pub cover_path: Option<String>,
    pub file_path: String,
    pub format: String,
    pub page_count: i64,
    pub is_manga: bool,
    pub bookmark_data: Option<Vec<u8>>,
    pub tags: Vec<String>,
    pub content_fingerprint: Option<String>,
}

#[derive(Debug, Clone)]
pub struct NewPage {
    pub index: i64,
    pub path: String,
    pub width: Option<i64>,
    pub height: Option<i64>,
}
