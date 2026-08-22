export interface Comic {
  id: number;
  title: string;
  author: string | null;
  description: string | null;
  coverPath: string | null;
  filePath: string;
  format: string;
  pageCount: number;
  currentPage: number;
  isManga: boolean;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastReadAt: string | null;
  isAvailable: boolean;
  availabilityError: string | null;
  tags: string[];
}

export interface Collection {
  id: number;
  name: string;
  createdAt: string;
}

export interface Tag {
  id: number;
  name: string;
  createdAt: string;
}

export interface Page {
  id: number;
  comicId: number;
  index: number;
  path: string;
  width: number | null;
  height: number | null;
}

export interface ComicFilter {
  query?: string;
  collectionId?: number;
  tagId?: number;
  status?: "all" | "reading" | "unread" | "finished" | "favorite";
  sortBy?: "title" | "added" | "updated" | "lastRead" | "progress";
  sortOrder?: "asc" | "desc";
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

export interface LibraryScanProgress {
  completed: number;
  total: number;
}

export interface LibraryScanResult extends LibraryScanProgress {
  cancelled: boolean;
}

export interface OpenComicResponse {
  comic: Comic;
  pages: Page[];
}
