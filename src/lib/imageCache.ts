const MAX_PAGE_URLS = 400;
const MAX_THUMB_URLS = 800;
const MAX_DECODED_IMAGES = 16;

const pageUrlCache = new Map<string, string>();
const thumbUrlCache = new Map<string, string>();
const decodedImages = new Map<string, HTMLImageElement>();

function pageKey(comicId: number, pageIndex: number) {
  return `${comicId}:${pageIndex}`;
}

function thumbKey(comicId: number, thumbnailSize: number) {
  return `${comicId}:${thumbnailSize}`;
}

function touch<K, V>(map: Map<K, V>, key: K, value: V, limit: number) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > limit) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function getCachedPageUrl(comicId: number, pageIndex: number): string | null {
  const key = pageKey(comicId, pageIndex);
  const url = pageUrlCache.get(key);
  if (!url) return null;
  touch(pageUrlCache, key, url, MAX_PAGE_URLS);
  return url;
}

export function setCachedPageUrl(comicId: number, pageIndex: number, url: string) {
  touch(pageUrlCache, pageKey(comicId, pageIndex), url, MAX_PAGE_URLS);
}

export function getCachedThumbUrl(comicId: number, thumbnailSize: number): string | null {
  const key = thumbKey(comicId, thumbnailSize);
  const url = thumbUrlCache.get(key);
  if (!url) return null;
  touch(thumbUrlCache, key, url, MAX_THUMB_URLS);
  return url;
}

export function setCachedThumbUrl(comicId: number, thumbnailSize: number, url: string) {
  touch(thumbUrlCache, thumbKey(comicId, thumbnailSize), url, MAX_THUMB_URLS);
}

export function warmImageDecode(url: string) {
  if (typeof Image === "undefined") return;
  const existing = decodedImages.get(url);
  if (existing) {
    touch(decodedImages, url, existing, MAX_DECODED_IMAGES);
    return;
  }
  const img = new Image();
  img.decoding = "async";
  img.crossOrigin = "anonymous";
  img.src = url;
  touch(decodedImages, url, img, MAX_DECODED_IMAGES);
  if (typeof img.decode === "function") {
    void img.decode().catch(() => {
      // Ignore decode rejections for off-screen/unmounted prefetches.
    });
  }
}

export function releaseComicPageCache(comicId: number) {
  const prefix = `${comicId}:`;
  for (const [key, url] of [...pageUrlCache.entries()]) {
    if (key.startsWith(prefix)) {
      pageUrlCache.delete(key);
      decodedImages.delete(url);
    }
  }
  decodedImages.clear();
}

export function invalidateComicImageCache(comicId: number) {
  const prefix = `${comicId}:`;
  for (const [key, url] of [...pageUrlCache.entries()]) {
    if (key.startsWith(prefix)) {
      pageUrlCache.delete(key);
      decodedImages.delete(url);
    }
  }
  for (const [key, url] of [...thumbUrlCache.entries()]) {
    if (key.startsWith(prefix)) {
      thumbUrlCache.delete(key);
      decodedImages.delete(url);
    }
  }
}

export function clearAllImageCaches() {
  pageUrlCache.clear();
  thumbUrlCache.clear();
  decodedImages.clear();
}
