import { invoke } from "@tauri-apps/api/core";
import {
  getCachedPageUrl,
  getCachedThumbUrl,
  setCachedPageUrl,
  setCachedThumbUrl,
} from "../lib/imageCache";

export async function getPageImage(comicId: number, pageIndex: number): Promise<string> {
  const cached = getCachedPageUrl(comicId, pageIndex);
  if (cached) return cached;
  const url = toWebviewUrl(await invoke<string>("get_page_image", { comicId, pageIndex }));
  setCachedPageUrl(comicId, pageIndex, url);
  return url;
}

export async function getThumbnail(comicId: number, thumbnailSize: number): Promise<string> {
  const cached = getCachedThumbUrl(comicId, thumbnailSize);
  if (cached) return cached;
  const url = toWebviewUrl(await invoke<string>("get_thumbnail", { comicId, thumbnailSize }));
  setCachedThumbUrl(comicId, thumbnailSize, url);
  return url;
}

export async function getPageThumbnail(
  comicId: number,
  pageIndex: number,
  thumbnailSize = 180
): Promise<string> {
  return toWebviewUrl(
    await invoke<string>("get_page_thumbnail", { comicId, pageIndex, thumbnailSize })
  );
}

function toWebviewUrl(url: string) {
  return /Windows/.test(navigator.userAgent)
    ? url.replace(/^manga:\/\//, "http://manga.localhost/")
    : url;
}
