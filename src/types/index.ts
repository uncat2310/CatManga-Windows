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
  autoScanInterval: number;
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
  added?: number;
  cancelled: boolean;
}

export interface LibraryFolder {
  id: number;
  path: string;
  collectionId: number | null;
  createdAt: string;
}

export interface OpenComicResponse {
  comic: Comic;
}

export interface UpdateComicMetadataRequest {
  id: number;
  title: string;
  author: string | null;
  description: string | null;
  isManga: boolean;
}

export interface NamedCount {
  id: number;
  count: number;
}

export interface LibraryStats {
  all: number;
  reading: number;
  unread: number;
  finished: number;
  favorite: number;
  collections: NamedCount[];
  tags: NamedCount[];
}

export type ShelfDensity = "compact" | "comfortable" | "large";
