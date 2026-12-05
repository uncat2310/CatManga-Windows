use tauri::http::{Request, Response};

use crate::cache::CacheState;

pub fn handle_manga_request(request: Request<Vec<u8>>, cache: CacheState) -> Response<Vec<u8>> {
    let uri = request.uri().to_string();
    let parts: Vec<&str> = uri
        .trim_start_matches("manga://")
        .trim_start_matches("http://manga.localhost/")
        .trim_start_matches("https://manga.localhost/")
        .trim_start_matches("localhost/")
        .split('/')
        .collect();

    let cache_key = if parts.len() >= 3 && parts[0] == "page" {
        format!("page:{}:{}", parts[1], parts[2])
    } else if parts.len() >= 4 && parts[0] == "pthumb" {
        format!("pthumb:{}:{}:{}", parts[1], parts[2], parts[3])
    } else if parts.len() >= 3 && parts[0] == "thumb" {
        format!("thumb:{}:{}", parts[1], parts[2])
    } else if parts.len() >= 2 && parts[0] == "thumb" {
        format!("thumb:{}", parts[1])
    } else {
        return plain_response(404, b"Not found".to_vec());
    };

    let image = match cache.get(&cache_key) {
        Ok(image) => image,
        Err(_) => return plain_response(500, b"Image cache unavailable".to_vec()),
    };

    if let Some(img) = image {
        return Response::builder()
            .status(200)
            .header("Content-Type", img.mime_type.clone())
            .header("Cache-Control", "private, max-age=86400, immutable")
            .header("Access-Control-Allow-Origin", "http://tauri.localhost")
            .header("X-Content-Type-Options", "nosniff")
            .body(img.bytes.to_vec())
            .unwrap_or_else(|_| plain_response(500, b"Invalid image response".to_vec()));
    }

    plain_response(404, b"Image not cached".to_vec())
}

fn plain_response(status: u16, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}
