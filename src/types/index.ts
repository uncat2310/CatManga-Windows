export interface Comic {
  id: number;
  title: string;
  author?: string;
  description?: string;
  coverPath?: string;
  filePath: string;
  format: string;
  pageCount: number;
  currentPage: number;
  isManga: boolean;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastReadAt?: string;
}

export interface Page {
  id: number;
  comicId: number;
  index: number;
  path: string;
  width?: number;
  height?: number;
}

export interface ComicFilter {
  query?: string;
  collectionId?: number;
  status?: "all" | "reading" | "unread" | "finished" | "favorite";
  sortBy?: "title" | "added" | "updated" | "lastRead" | "progress";
  sortOrder?: "asc" | "desc";
}

export interface ReaderState {
  comicId: number;
  currentPage: number;
  totalPages: number;
  readingMode: "single" | "double" | "webtoon";
  direction: "ltr" | "rtl";
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  zoom: number;
  background: "black" | "dark" | "white";
}

export interface AppSettings {
  theme: "dark" | "light" | "system";
  readerMode: "single" | "double" | "webtoon";
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  direction: "ltr" | "rtl";
  background: "black" | "dark" | "white";
  uiHideDelay: number;
  preloadPages: number;
  thumbnailSize: number;
}

export interface AddComicRequest {
  path: string;
  collectionId?: number;
}

export interface OpenComicResponse {
  comic: Comic;
  pages: Page[];
}
