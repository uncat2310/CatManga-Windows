import { invoke } from "@tauri-apps/api/core";

export async function getPageImage(comicId: number, pageIndex: number): Promise<string> {
  return toWebviewUrl(await invoke<string>("get_page_image", { comicId, pageIndex }));
}

export async function getThumbnail(comicId: number, thumbnailSize: number): Promise<string> {
  return toWebviewUrl(await invoke<string>("get_thumbnail", { comicId, thumbnailSize }));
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
  return /Windows/.test(navigator.userAgent) ? url.replace(/^manga:\/\//, "http://manga.localhost/") : url;
}