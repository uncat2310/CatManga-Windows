use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Comic {
    pub id: i64,
    pub title: String,
    pub author: Option<String>,
    pub description: Option<String>,
    pub cover_path: Option<String>,
    pub file_path: String,
    pub format: String,
    pub page_count: i64,
    pub current_page: i64,
    pub is_manga: bool,
    pub is_favorite: bool,
    pub created_at: String,
    pub updated_at: String,
    pub last_read_at: Option<String>,
    pub is_available: bool,
    pub availability_error: Option<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub id: i64,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: i64,
    pub name: String,
    pub created_at: String,
}

#[cfg(test)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub id: i64,
    pub comic_id: i64,
    pub index: i64,
    pub path: String,
    pub width: Option<i64>,
    pub height: Option<i64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComicFilter {
    pub query: Option<String>,
    pub collection_id: Option<i64>,
    pub tag_id: Option<i64>,
    pub status: Option<String>, // all | reading | unread | finished | favorite
    pub sort_by: Option<String>, // title | added | updated | last_read | progress
    pub sort_order: Option<String>, // asc | desc
}

fn default_auto_scan_interval() -> i64 {
    5
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,       // dark | light | system
    pub reader_mode: String, // single | double | webtoon
    pub fit_mode: String,    // fitPage | fitWidth | fitHeight | original
    pub direction: String,   // ltr | rtl
    pub background: String,  // black | dark | white
    pub ui_hide_delay: i64,  // ms
    pub preload_pages: i64,
    pub thumbnail_size: i64,
    #[serde(default = "default_auto_scan_interval")]
    pub auto_scan_interval: i64, // minutes; 0 = manual + startup only
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            reader_mode: "double".to_string(),
            fit_mode: "fitPage".to_string(),
            direction: "ltr".to_string(),
            background: "black".to_string(),
            ui_hide_delay: 3000,
            preload_pages: 3,
            thumbnail_size: 300,
            auto_scan_interval: 5,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddComicRequest {
    pub path: String,
    pub collection_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenComicResponse {
    pub comic: Comic,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateComicMetadataRequest {
    pub id: i64,
    pub title: String,
    pub author: Option<String>,
    pub description: Option<String>,
    pub is_manga: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NamedCount {
    pub id: i64,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryStats {
    pub all: i64,
    pub reading: i64,
    pub unread: i64,
    pub finished: i64,
    pub favorite: i64,
    pub collections: Vec<NamedCount>,
    pub tags: Vec<NamedCount>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryFolder {
    pub id: i64,
    pub path: String,
    pub collection_id: Option<i64>,
    pub created_at: String,
}
