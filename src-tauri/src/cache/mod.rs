use std::collections::HashMap;
use std::sync::{Arc, Mutex};

const DEFAULT_CACHE_MAX_BYTES: usize = 256 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct CachedImage {
    pub bytes: Vec<u8>,
    pub mime_type: String,
}

#[derive(Debug)]
pub struct ImageCache {
    data: HashMap<String, CachedImage>,
    order: Vec<String>,
    max_bytes: usize,
    current_bytes: usize,
}

#[derive(Debug, Clone, Default)]
pub struct CacheState(pub Arc<Mutex<ImageCache>>);

impl Default for ImageCache {
    fn default() -> Self {
        Self::new(DEFAULT_CACHE_MAX_BYTES)
    }
}

impl ImageCache {
    pub fn new(max_bytes: usize) -> Self {
        Self {
            data: HashMap::new(),
            order: Vec::new(),
            max_bytes,
            current_bytes: 0,
        }
    }

    pub fn get(&mut self, key: &str) -> Option<CachedImage> {
        let image = self.data.get(key).cloned()?;
        if let Some(pos) = self.order.iter().position(|k| k == key) {
            let key = self.order.remove(pos);
            self.order.push(key);
        }
        Some(image)
    }

    pub fn insert(&mut self, key: String, image: CachedImage) {
        let size = image.bytes.len();
        if size > self.max_bytes {
            return;
        }

        if self.data.contains_key(&key) {
            if let Some(old) = self.data.remove(&key) {
                self.current_bytes -= old.bytes.len();
            }
            if let Some(pos) = self.order.iter().position(|k| k == &key) {
                self.order.remove(pos);
            }
        }

        while self.current_bytes + size > self.max_bytes && !self.order.is_empty() {
            let oldest = self.order.remove(0);
            if let Some(old) = self.data.remove(&oldest) {
                self.current_bytes -= old.bytes.len();
            }
        }

        self.current_bytes += size;
        self.order.push(key.clone());
        self.data.insert(key, image);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn image(size: usize) -> CachedImage {
        CachedImage {
            bytes: vec![1; size],
            mime_type: "image/jpeg".to_string(),
        }
    }

    #[test]
    fn default_cache_accepts_images() {
        let mut cache = ImageCache::default();
        cache.insert("page:1:0".to_string(), image(1024));

        assert!(cache.get("page:1:0").is_some());
    }

    #[test]
    fn cache_evicts_least_recently_used_entry() {
        let mut cache = ImageCache::new(10);
        cache.insert("a".to_string(), image(4));
        cache.insert("b".to_string(), image(4));
        assert!(cache.get("a").is_some());

        cache.insert("c".to_string(), image(4));

        assert!(cache.get("a").is_some());
        assert!(cache.get("b").is_none());
        assert!(cache.get("c").is_some());
    }

    #[test]
    fn cache_rejects_images_larger_than_capacity() {
        let mut cache = ImageCache::new(3);
        cache.insert("oversized".to_string(), image(4));

        assert!(cache.get("oversized").is_none());
    }
}
