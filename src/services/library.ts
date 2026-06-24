import { invoke } from "@tauri-apps/api/core";
import type { Comic, ComicFilter, AddComicRequest, OpenComicResponse } from "../types";

export async function addComic(request: AddComicRequest): Promise<Comic> {
  return invoke<Comic>("add_comic", { request });
}

export async function listComics(filter: ComicFilter = {}): Promise<Comic[]> {
  return invoke<Comic[]>("list_comics", { filter });
}

export async function getComic(id: number): Promise<OpenComicResponse> {
  return invoke<OpenComicResponse>("get_comic_command", { id });
}

export async function updateReadingProgress(comicId: number, currentPage: number): Promise<void> {
  return invoke("update_reading_progress", { comicId, currentPage });
}

export async function setFavorite(comicId: number, favorite: boolean): Promise<void> {
  return invoke("set_favorite", { comicId, favorite });
}

export async function removeComic(id: number): Promise<void> {
  return invoke("remove_comic", { id });
}
