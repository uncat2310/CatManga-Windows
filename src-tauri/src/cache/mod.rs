use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex};

use tokio::sync::{Mutex as AsyncMutex, MutexGuard as AsyncMutexGuard, Semaphore};

const DEFAULT_CACHE_MAX_BYTES: usize = 256 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct CachedImage {
    pub bytes: Arc<[u8]>,
    pub mime_type: String,
}

#[derive(Debug)]
pub struct ImageCache {
    data: HashMap<String, CachedImage>,
    order: VecDeque<String>,
    max_bytes: usize,
    current_bytes: usize,
}

#[derive(Debug, Clone)]
pub struct CacheState {
    images: Arc<Mutex<ImageCache>>,
    key_locks: Arc<Mutex<HashMap<String, Arc<AsyncMutex<()>>>>>,
    decode_permits: Arc<Semaphore>,
}

#[derive(Debug)]
pub struct CacheKeyLock {
    registry: Arc<Mutex<HashMap<String, Arc<AsyncMutex<()>>>>>,
    key: String,
    lock: Arc<AsyncMutex<()>>,
}

impl CacheKeyLock {
    pub async fn lock(&self) -> AsyncMutexGuard<'_, ()> {
        self.lock.lock().await
    }
}

impl Drop for CacheKeyLock {
    fn drop(&mut self) {
        let Ok(mut locks) = self.registry.lock() else {
            return;
        };
        let is_current = locks
            .get(&self.key)
            .is_some_and(|current| Arc::ptr_eq(current, &self.lock));
        if is_current && Arc::strong_count(&self.lock) == 2 {
            locks.remove(&self.key);
        }
    }
}

impl Default for CacheState {
    fn default() -> Self {
        Self {
            images: Arc::new(Mutex::new(ImageCache::default())),
            key_locks: Arc::new(Mutex::new(HashMap::new())),
            decode_permits: Arc::new(Semaphore::new(4)),
        }
    }
}

impl CacheState {
    pub fn get(&self, key: &str) -> Result<Option<CachedImage>, String> {
        self.images
            .lock()
            .map_err(|error| error.to_string())
            .map(|mut cache| cache.get(key))
    }

    pub fn insert(&self, key: String, image: CachedImage) -> Result<(), String> {
        self.images
            .lock()
            .map_err(|error| error.to_string())?
            .insert(key, image);
        Ok(())
    }

    pub fn clear_prefix(&self, prefix: &str) -> Result<(), String> {
        self.images
            .lock()
            .map_err(|error| error.to_string())?
            .clear_prefix(prefix);
        self.key_locks
            .lock()
            .map_err(|error| error.to_string())?
            .retain(|key, _| !key.starts_with(prefix));
        Ok(())
    }

    pub fn key_lock(&self, key: &str) -> Result<CacheKeyLock, String> {
        let mut locks = self.key_locks.lock().map_err(|error| error.to_string())?;
        let lock = locks
            .entry(key.to_string())
            .or_insert_with(|| Arc::new(AsyncMutex::new(())))
            .clone();
        Ok(CacheKeyLock {
            registry: self.key_locks.clone(),
            key: key.to_string(),
            lock,
        })
    }

    pub fn decode_permits(&self) -> Arc<Semaphore> {
        self.decode_permits.clone()
    }
}

impl Default for ImageCache {
    fn default() -> Self {
        Self::new(DEFAULT_CACHE_MAX_BYTES)
    }
}

impl ImageCache {
    pub fn new(max_bytes: usize) -> Self {
        Self {
            data: HashMap::new(),
            order: VecDeque::new(),
            max_bytes,
            current_bytes: 0,
        }
    }

    pub fn get(&mut self, key: &str) -> Option<CachedImage> {
        let image = self.data.get(key).cloned()?;
        if let Some(pos) = self.order.iter().position(|k| k == key) {
            if let Some(key) = self.order.remove(pos) {
                self.order.push_back(key);
            }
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
            let Some(oldest) = self.order.pop_front() else {
                break;
            };
            if let Some(old) = self.data.remove(&oldest) {
                self.current_bytes -= old.bytes.len();
            }
        }

        self.current_bytes += size;
        self.order.push_back(key.clone());
        self.data.insert(key, image);
    }

    pub fn clear_prefix(&mut self, prefix: &str) {
        let keys: Vec<_> = self
            .data
            .keys()
            .filter(|key| key.starts_with(prefix))
            .cloned()
            .collect();
        for key in keys {
            if let Some(image) = self.data.remove(&key) {
                self.current_bytes -= image.bytes.len();
            }
        }
        self.order.retain(|key| !key.starts_with(prefix));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn image(size: usize) -> CachedImage {
        CachedImage {
            bytes: vec![1; size].into(),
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

    #[test]
    fn cache_clears_matching_prefix_only() {
        let mut cache = ImageCache::new(20);
        cache.insert("page:1:0".to_string(), image(4));
        cache.insert("page:2:0".to_string(), image(4));

        cache.clear_prefix("page:1:");

        assert!(cache.get("page:1:0").is_none());
        assert!(cache.get("page:2:0").is_some());
        assert_eq!(cache.current_bytes, 4);
    }

    #[test]
    fn dropped_key_lock_is_removed_from_registry() {
        let runtime = tokio::runtime::Runtime::new().expect("create runtime");
        runtime.block_on(async {
            let cache = CacheState::default();
            let key_lock = cache.key_lock("page:1:0").expect("create key lock");
            let guard = key_lock.lock().await;
            drop(guard);
            drop(key_lock);

            assert!(cache.key_locks.lock().expect("lock registry").is_empty());
        });
    }

    #[test]
    fn last_waiter_removes_shared_key_lock() {
        let cache = CacheState::default();
        let first = cache.key_lock("page:1:0").expect("first lock");
        let second = cache.key_lock("page:1:0").expect("second lock");

        drop(first);
        assert_eq!(cache.key_locks.lock().expect("lock registry").len(), 1);
        drop(second);
        assert!(cache.key_locks.lock().expect("lock registry").is_empty());
    }
}
