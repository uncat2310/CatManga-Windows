use hashlink::LinkedHashMap;
use std::collections::HashMap;
use std::path::PathBuf;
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
    data: LinkedHashMap<String, CachedImage>,
    max_bytes: usize,
    current_bytes: usize,
}

#[derive(Debug, Clone)]
pub struct CacheState {
    images: Arc<Mutex<ImageCache>>,
    key_locks: Arc<Mutex<HashMap<String, Arc<AsyncMutex<()>>>>>,
    decode_permits: Arc<Semaphore>,
    disk_thumb_dir: Option<PathBuf>,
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
        let permits = std::thread::available_parallelism()
            .map(|n| n.get().clamp(4, 8))
            .unwrap_or(4);
        Self {
            images: Arc::new(Mutex::new(ImageCache::default())),
            key_locks: Arc::new(Mutex::new(HashMap::new())),
            decode_permits: Arc::new(Semaphore::new(permits)),
            disk_thumb_dir: None,
        }
    }
}

impl CacheState {
    pub fn with_disk_thumb_dir(dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&dir);
        Self {
            disk_thumb_dir: Some(dir),
            ..Self::default()
        }
    }

    pub fn read_disk_thumb(&self, comic_id: i64, size: u32) -> Option<CachedImage> {
        let path = self.disk_thumb_path(comic_id, size)?;
        let bytes = std::fs::read(path).ok()?;
        if bytes.is_empty() {
            return None;
        }
        Some(CachedImage {
            bytes: bytes.into(),
            mime_type: "image/jpeg".to_string(),
        })
    }

    pub fn write_disk_thumb(&self, comic_id: i64, size: u32, bytes: &[u8]) {
        let Some(target) = self.disk_thumb_path(comic_id, size) else {
            return;
        };
        let Some(dir) = target.parent() else {
            return;
        };
        if std::fs::create_dir_all(dir).is_err() {
            return;
        }
        let tmp = dir.join(format!("{comic_id}_{size}_{}.tmp", std::process::id()));
        if std::fs::write(&tmp, bytes).is_ok() && std::fs::rename(&tmp, &target).is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
    }

    pub fn clear_disk_thumbs(&self, comic_id: i64) {
        let Some(dir) = &self.disk_thumb_dir else {
            return;
        };
        let prefix = format!("{comic_id}_");
        let Ok(entries) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let name = entry.file_name();
            if name
                .to_str()
                .is_some_and(|s| s.starts_with(&prefix) && s.ends_with(".jpg"))
            {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }

    fn disk_thumb_path(&self, comic_id: i64, size: u32) -> Option<PathBuf> {
        self.disk_thumb_dir
            .as_ref()
            .map(|dir| dir.join(format!("{comic_id}_{size}.jpg")))
    }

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
            data: LinkedHashMap::new(),
            max_bytes,
            current_bytes: 0,
        }
    }

    pub fn get(&mut self, key: &str) -> Option<CachedImage> {
        self.data.to_back(key).map(|image| image.clone())
    }

    pub fn insert(&mut self, key: String, image: CachedImage) {
        let size = image.bytes.len();
        if size > self.max_bytes {
            return;
        }

        if let Some(old) = self.data.remove(&key) {
            self.current_bytes -= old.bytes.len();
        }
        while self.current_bytes > self.max_bytes - size {
            let (_, oldest) = self
                .data
                .pop_front()
                .expect("positive byte count has an entry");
            self.current_bytes -= oldest.bytes.len();
        }
        self.current_bytes += size;
        self.data.insert(key, image);
    }

    pub fn clear_prefix(&mut self, prefix: &str) {
        let mut removed = 0;
        self.data.retain(|key, image| {
            let keep = !key.starts_with(prefix);
            if !keep {
                removed += image.bytes.len();
            }
            keep
        });
        self.current_bytes -= removed;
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
    fn generated_cache_sequences_match_reference() {
        let keys: Vec<_> = (0..40).map(|i| format!("page:{}:{i}", i % 5)).collect();
        let mut state = 777_u32;
        for capacity in [0, 1, 28, 96, 512] {
            let mut cache = ImageCache::new(capacity);
            let mut reference = Vec::<(String, usize)>::new();
            for _ in 0..2000 {
                state ^= state << 13;
                state ^= state >> 17;
                state ^= state << 5;
                let key = &keys[state as usize % keys.len()];
                let pos = reference.iter().position(|(k, _)| k == key);
                match (state >> 16) % 8 {
                    0 => {
                        let prefix = format!("page:{}:", (state >> 9) % 5);
                        reference.retain(|(k, _)| !k.starts_with(&prefix));
                        cache.clear_prefix(&prefix);
                    }
                    1..=3 => {
                        let size = pos.map(|i| {
                            let entry = reference.remove(i);
                            let size = entry.1;
                            reference.push(entry);
                            size
                        });
                        assert_eq!(cache.get(key).map(|x| x.bytes.len()), size);
                    }
                    _ => {
                        let size = (state >> 23) as usize % 100;
                        if size <= capacity {
                            if let Some(pos) = pos {
                                reference.remove(pos);
                            }
                            while reference.iter().map(|(_, n)| n).sum::<usize>() + size > capacity
                            {
                                reference.remove(0);
                            }
                            reference.push((key.clone(), size));
                        }
                        cache.insert(key.clone(), image(size));
                    }
                }
                assert_eq!(
                    cache
                        .data
                        .iter()
                        .map(|(k, v)| (k.clone(), v.bytes.len()))
                        .collect::<Vec<_>>(),
                    reference
                );
                assert_eq!(
                    cache.current_bytes,
                    reference.iter().map(|(_, n)| n).sum::<usize>()
                );
            }
        }
    }

    #[test]
    #[ignore = "release-mode microbenchmark, not a wall-clock assertion"]
    fn compare_cache_hits() {
        use std::{collections::VecDeque, hint::black_box, time::Instant};
        for count in [128, 1024, 8192, 16_384] {
            let pages: Vec<_> = (0..count).map(|i| format!("page:1:{i}")).collect();
            let reads: Vec<_> = (0..35_000).map(|i| (i * 8191 + i / 11) % count).collect();
            let (mut previous, mut current) = (vec![], vec![]);
            for _ in 0..5 {
                let mut old = HashMap::new();
                let mut order = VecDeque::new();
                let mut new = ImageCache::new(count * 128);
                let value = image(128);
                for page in &pages {
                    old.insert(page.clone(), value.clone());
                    order.push_back(page.clone());
                    new.insert(page.clone(), value.clone());
                }
                let start = Instant::now();
                for &read in &reads {
                    let key = black_box(&pages[read]);
                    let hit = old.get(key).cloned();
                    let pos = order.iter().position(|candidate| candidate == key).unwrap();
                    let key = order.remove(pos).unwrap();
                    order.push_back(key);
                    black_box(hit);
                }
                previous.push(start.elapsed().as_secs_f64() * 1000.0);
                let start = Instant::now();
                for &read in &reads {
                    black_box(new.get(black_box(pages[read].as_str())));
                }
                current.push(start.elapsed().as_secs_f64() * 1000.0);
            }
            previous.sort_by(f64::total_cmp);
            current.sort_by(f64::total_cmp);
            println!(
                "CACHE {count} entries: {:.3} -> {:.3} ms ({:.2}x)",
                previous[2],
                current[2],
                previous[2] / current[2]
            );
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

    #[test]
    fn disk_thumb_cache_persists_and_clears_by_comic_id() {
        let dir = tempfile::tempdir().expect("tempdir");
        let cache = CacheState::with_disk_thumb_dir(dir.path().join("thumbs"));
        cache.write_disk_thumb(42, 300, b"fake-jpeg-bytes");
        cache.write_disk_thumb(43, 300, b"other-jpeg-bytes");

        let hit = cache.read_disk_thumb(42, 300).expect("disk thumb hit");
        assert_eq!(&*hit.bytes, b"fake-jpeg-bytes");

        cache.clear_disk_thumbs(42);
        assert!(cache.read_disk_thumb(42, 300).is_none());
        assert!(cache.read_disk_thumb(43, 300).is_some());
    }
}
