import { invoke } from "@tauri-apps/api/core";
import type {
  AddComicRequest,
  Collection,
  Comic,
  ComicFilter,
  LibraryFolder,
  LibraryScanResult,
  LibraryStats,
  OpenComicResponse,
  Tag,
  UpdateComicMetadataRequest,
} from "../types";

export async function addComic(request: AddComicRequest): Promise<Comic> {
  return invoke<Comic>("add_comic", { request });
}

export async function listComics(filter: ComicFilter = {}): Promise<Comic[]> {
  return invoke<Comic[]>("list_comics", { filter });
}

export async function refreshLibrary(): Promise<LibraryScanResult> {
  return invoke<LibraryScanResult>("refresh_library");
}

export async function cancelLibraryRefresh(): Promise<boolean> {
  return invoke<boolean>("cancel_library_refresh");
}

export async function listLibraryFolders(): Promise<LibraryFolder[]> {
  return invoke<LibraryFolder[]>("list_library_folders");
}

export async function addLibraryFolder(
  path: string,
  collectionId?: number
): Promise<LibraryFolder> {
  return invoke<LibraryFolder>("add_library_folder", { path, collectionId });
}

export async function removeLibraryFolder(id: number): Promise<void> {
  return invoke("remove_library_folder", { id });
}

export async function syncLibraryFolders(): Promise<LibraryScanResult> {
  return invoke<LibraryScanResult>("sync_library_folders");
}

export async function listCollections(): Promise<Collection[]> {
  return invoke<Collection[]>("list_collections");
}

export async function createCollection(name: string): Promise<Collection> {
  return invoke<Collection>("create_collection", { name });
}

export async function renameCollection(id: number, name: string): Promise<void> {
  return invoke("rename_collection", { id, name });
}

export async function deleteCollection(id: number): Promise<void> {
  return invoke("delete_collection", { id });
}

export async function moveComicsToCollection(
  comicIds: number[],
  collectionId: number | null,
): Promise<void> {
  return invoke("move_comics_to_collection", { comicIds, collectionId });
}

export async function listTags(): Promise<Tag[]> {
  return invoke<Tag[]>("list_tags");
}

export async function createTag(name: string): Promise<Tag> {
  return invoke<Tag>("create_tag", { name });
}

export async function renameTag(id: number, name: string): Promise<void> {
  return invoke("rename_tag", { id, name });
}

export async function deleteTag(id: number): Promise<void> {
  return invoke("delete_tag", { id });
}

export async function setComicTags(comicId: number, tagIds: number[]): Promise<void> {
  return invoke("set_comic_tags", { comicId, tagIds });
}

export async function addTagToComics(comicIds: number[], tagId: number): Promise<void> {
  return invoke("add_tag_to_comics", { comicIds, tagId });
}

export async function removeTagFromComics(comicIds: number[], tagId: number): Promise<void> {
  return invoke("remove_tag_from_comics", { comicIds, tagId });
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

export async function setComicsReadState(
  comicIds: number[],
  readState: "unread" | "finished",
): Promise<void> {
  return invoke("set_comics_read_state", { comicIds, readState });
}

export async function removeComics(comicIds: number[]): Promise<void> {
  return invoke("remove_comics", { comicIds });
}

export async function removeComic(id: number): Promise<void> {
  return invoke("remove_comic", { id });
}

export async function updateComicMetadata(request: UpdateComicMetadataRequest): Promise<Comic> {
  return invoke<Comic>("update_comic_metadata", { request });
}

export async function getComicCollectionIds(comicId: number): Promise<number[]> {
  return invoke<number[]>("get_comic_collection_ids", { comicId });
}

export async function getLibraryStats(): Promise<LibraryStats> {
  return invoke<LibraryStats>("get_library_stats");
}

export async function revealComicInExplorer(id: number): Promise<void> {
  return invoke("reveal_comic_in_explorer", { id });
}
