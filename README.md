# MangaViewer

MangaViewer is a local-first desktop reader for manga and comics. It is built with Tauri v2, React, TypeScript, and Rust, and targets Apple Silicon macOS and 64-bit Windows.

The library database and imported files stay on the user's machine. MangaViewer does not include an online catalog, account system, telemetry, or cloud sync.

简体中文： [中文 README](README.zh-CN.md) · [中文用户指南](docs/USER_GUIDE.zh-CN.md)

## Highlights

- Import CBZ/ZIP, CBR/RAR, image-based EPUB, PDF, and folders containing images.
- Search title, author, description, and tags; filter by reading state, favorite, collection, or tag.
- Create and manage collections and tags, including batch operations.
- Resume reading progress, mark favorites, and detect files that moved or became unavailable.
- Single-page, cover-aware double-page, and vertical webtoon modes.
- LTR/RTL reading direction, touch/trackpad navigation, zoom, fit modes, fullscreen, and keyboard shortcuts.
- Read ComicInfo.xml metadata from archive/folder imports and native metadata from EPUB/PDF files.
- Dark, light, and system themes, configurable thumbnail/preload settings, and SQLite library backups.

## Screenshots

The screenshots below show the library view and the reader in single-page mode. The bundled sample images are representative UI captures; MangaViewer does not ship with any online catalog or comic content.

![MangaViewer library](docs/screenshots/01-library.png)

| Reader page | Reader page with navigation |
| --- | --- |
| ![MangaViewer reader page](docs/screenshots/02-reader-page-001.jpg) | ![MangaViewer reader page](docs/screenshots/03-reader-page-002.jpg) |

## Supported Formats

| Format | Support | Details |
| --- | --- | --- |
| CBZ / ZIP | Supported | Images are read from the archive in natural filename order. |
| CBR / RAR | Supported | Uses the bundled Rust RAR reader. |
| EPUB | Supported | Image-based and fixed-layout comic EPUBs; text-only novels are not supported. |
| PDF | Supported | Uses bundled Pdfium in release builds. |
| Folder | Supported | Recursively scans supported image files. |

Supported image decoders include JPEG, PNG, WebP, GIF, BMP, and SVG content documents in EPUBs. Unsupported files are ignored during import.

## Quick Start

### Requirements

- Node.js 22 or newer
- pnpm 11
- Rust toolchain (stable)
- macOS: Xcode Command Line Tools
- Windows: Visual Studio Build Tools and WebView2

### Install and run

```bash
pnpm install
pnpm tauri dev
```

Use **Add Files**, **Add Folder**, or drag files/folders into the library. Source files are never copied or deleted by an import. The library stores their paths and re-checks availability when the library is refreshed.

### Build and verify

```bash
pnpm build                 # frontend production build
pnpm test:frontend         # Vitest + Testing Library
pnpm test:rust             # Rust unit tests
pnpm check:all             # build, all tests, rustfmt, and Clippy (-D warnings)
pnpm tauri build           # platform installer/app bundle
```

`pnpm release:check` validates the platform Pdfium resource. `pnpm release:bundle-check` validates that a release installer exists after a Tauri build. The real-fixture import test is intentionally ignored unless `MANGAVIEWER_REAL_FIXTURES` points to local test files.

For development PDF support, MangaViewer first checks `PDFIUM_LIBRARY_PATH`; release builds use `src-tauri/resources/macos/libpdfium.dylib` on macOS or `src-tauri/resources/windows/pdfium.dll` on Windows.

## User Documentation

- [English user guide](docs/USER_GUIDE.en.md)
- [中文用户指南](docs/USER_GUIDE.zh-CN.md)

## Project Layout

```text
src/                    React + TypeScript UI, hooks, services, and state
src-tauri/src/          Tauri commands, parsers, SQLite database, cache, and protocol
src-tauri/resources/    Bundled Pdfium libraries and third-party license files
scripts/                Release resource and installer checks
.github/workflows/      CI and tagged-release workflows
```

The frontend calls typed Tauri commands through `src/services`. Rust owns parsing, page extraction, availability checks, progress persistence, migrations, and the in-memory image cache. Images are served to the UI through the `manga://` protocol and are not written as a permanent page cache.

## Data and Backups

MangaViewer creates `library.db` in the Tauri application data directory. Typical locations are:

- macOS: `~/Library/Application Support/com.itsvic.mangaviewer/library.db`
- Windows: `%APPDATA%\\com.itsvic.mangaviewer\\library.db`

The exact path is platform-controlled and can change with the application identifier. Use **Settings > Library Backup** to create a consistent SQLite backup while the application is running. Backups contain library metadata, progress, collections, and tags; imported comic files remain at their original locations.

## CI and Releases

Pull requests and pushes run frontend/Rust checks on macOS and Windows plus dependency audits. A tag matching `v*` starts the release workflow, which builds an Apple Silicon `.dmg` and a 64-bit Windows `.msi`, verifies resources and installers, and performs short startup smoke tests. Signing and notarization require repository secrets and release credentials.

## Limitations

- Text-only EPUBs are not supported.
- Double-page mode keeps the first page as a single cover and pairs subsequent pages; true spread-art detection is not implemented.
- macOS security-scoped bookmarks depend on App Sandbox integration. Hardened runtime and notarization still need signing credentials.
- Intel macOS is not published because the bundled Pdfium binary is Apple Silicon-only.
- There is no online metadata provider or AniList/MyAnimeList synchronization.

## License

MIT. See [LICENSE](LICENSE).
