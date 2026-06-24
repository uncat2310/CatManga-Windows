# MangaViewer

A desktop manga/comic reader for macOS with Windows support planned, built with Tauri v2, React, TypeScript, and Rust.

## Features

- Read local comics in CBZ, CBR, EPUB, PDF, and nested image folders.
- Clean library view with cover thumbnails, reading progress, and favorites.
- Simple reader with single-page, double-page, and webtoon (vertical scroll) modes.
- LTR and RTL reading directions; keyboard navigation and shortcuts.
- Dark/light theme support.
- macOS native window and menu bar.

## Supported Formats

| Format | Status | Notes |
|--------|--------|-------|
| CBZ/ZIP | ✅ Supported | Streaming extraction |
| CBR/RAR | ✅ Supported | Via unrar crate |
| EPUB | ✅ Supported | Image-based / fixed-layout EPUBs |
| PDF | ✅ Supported | Bundled Pdfium on macOS/Windows |
| Folders | ✅ Supported | Recursive image scan |

## Development

### Prerequisites

- [Node.js](https://nodejs.org/) (v22+)
- [pnpm](https://pnpm.io/)
- [Rust](https://rustup.rs/)
- macOS: Xcode Command Line Tools
- Windows: Visual Studio Build Tools + WebView2

### Install dependencies

```bash
pnpm install
```

### Run in development mode

```bash
pnpm tauri dev
```

During development PDF support will fall back to a system `libpdfium.dylib` if available, otherwise it uses the bundled copy in `src-tauri/resources/macos/libpdfium.dylib` after a release build.

### Build release app

```bash
pnpm tauri build
```

Artifacts:

- macOS `.app`: `src-tauri/target/release/bundle/macos/MangaViewer.app`
- macOS `.dmg`: `src-tauri/target/release/bundle/dmg/MangaViewer_0.1.0_aarch64.dmg`
- Windows `.msi`: `src-tauri/target/release/bundle/msi/MangaViewer_0.1.0_x64_en-US.msi`

### Run checks

```bash
pnpm typecheck
pnpm build
pnpm check
pnpm test:rust
```

## Project Structure

```
├── src/                    # React + TypeScript frontend
│   ├── components/         # UI components
│   ├── hooks/              # React hooks
│   ├── services/           # Tauri command wrappers
│   ├── state/              # Jotai atoms
│   └── types/              # Shared TypeScript types
├── src-tauri/              # Rust backend
│   ├── src/commands/       # Tauri commands
│   ├── src/parser/         # Comic format parsers
│   ├── src/db/             # SQLite database
│   ├── src/cache/          # Image cache
│   ├── src/bookmark.rs     # macOS security-scoped bookmarks
│   ├── src/protocol.rs     # manga:// URI scheme
│   └── resources/          # Bundled native libraries (pdfium)
├── .github/workflows/      # CI/CD workflows
└── README.md
```

## Known Limitations

- Text-based EPUBs (novels) are not supported; only image/fixed-layout comic EPUBs.
- Double-page mode pairs adjacent pages but does not yet detect cover pages or true spread artwork.
- macOS security-scoped bookmarks are implemented but rely on the app running inside the App Sandbox; further testing with hardened runtime/notarization is needed.
- Windows build pipeline is configured but not yet validated on a Windows runner.

## Roadmap

- [x] Bundle Pdfium binary for distribution
- [x] macOS security-scoped bookmarks
- [x] Windows build configuration
- [ ] Double-page spread detection
- [ ] Touchpad gesture support
- [ ] ComicInfo.xml metadata
- [ ] Collections and tags
- [ ] AniList / MyAnimeList tracking

## License

MIT. See [LICENSE](LICENSE).
