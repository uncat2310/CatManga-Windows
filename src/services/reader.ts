import { invoke } from "@tauri-apps/api/core";

export async function getPageImage(comicId: number, pageIndex: number): Promise<string> {
  return invoke<string>("get_page_image", { comicId, pageIndex });
}

export async function getThumbnail(comicId: number, thumbnailSize: number): Promise<string> {
  return invoke<string>("get_thumbnail", { comicId, thumbnailSize });
}
