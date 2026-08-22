# MangaViewer User Guide

## Importing comics

From the library screen, choose **Add Files** for one or more archives/documents or **Add Folder** for an image directory. You can also drag files or folders into the window. Supported inputs are CBZ/ZIP, CBR/RAR, image-based EPUB, PDF, and folders containing supported images.

Imports are local references: MangaViewer does not copy, move, or delete the source. Refreshing the library checks the path and a content fingerprint. If a file moved, was renamed, or became unreadable, it remains in the library with an **Unavailable** state until the source is restored or the item is removed.

## Organizing the library

- Use the sidebar to view all, unread, reading, finished, or favorite titles.
- Search matches title, author, description, and tag names. `%`, `_`, and `\\` are treated as literal search characters.
- Create, rename, and delete collections and tags from the sidebar. Deleting a collection or tag does not delete comic files.
- Turn on selection mode to select visible titles, then move them to a collection, add/remove a tag, mark them unread/finished, or remove them from the library.
- Removing a title only removes its library record. The source file remains untouched.

## Metadata

For CBZ, CBR, and folders, an adjacent or embedded `ComicInfo.xml` can provide title/series, issue number, writer, summary, manga direction, and genres. Genres become tags. EPUB and PDF metadata is read from the document when available; the filename is used as a fallback title.

## Reading

Open an available title to resume at its saved page. The overlay appears when the pointer moves and hides after the configured delay. Click the left/right overlay zones, use the progress bar, scroll a webtoon, or use the controls below.

| Key | Action |
| --- | --- |
| `ArrowLeft` / `ArrowRight` | Previous/next page, reversed automatically for RTL |
| `Space`, `PageDown` / `PageUp` | Next/previous page |
| `Home` / `End` | First/last page |
| `+` or `=` / `-` | Zoom in/out |
| `0`, `1`, `2` | Fit page, fit width, fit height |
| `D` | Cycle single, double, and webtoon modes |
| `M` | Toggle reading direction |
| `F` | Toggle fullscreen |
| `B` | Show the reader overlay |
| `Esc` | Close the reader |

Touch swipes and trackpad wheel gestures navigate pages. In paged modes, a wheel gesture first scrolls content when the page is larger than the viewport; once an edge is reached it changes page.

Double-page mode keeps page 1 as a cover and pairs pages 2-3, 4-5, and so on. RTL comics reverse the visual order. Webtoon mode uses a vertical viewport and updates progress as pages enter the reading position.

## Settings

Settings are saved immediately to the local SQLite database.

| Setting | Meaning |
| --- | --- |
| Theme | Dark, light, or follow the operating system |
| Default reader mode | Single page, double page, or webtoon |
| Default fit mode | Fit page, fit width, fit height, or original size |
| Reading direction | LTR or RTL; ComicInfo manga metadata can force RTL per title |
| Reader background | Black, dark gray, or white |
| UI hide delay | Overlay delay in milliseconds, clamped to 0-30,000 |
| Preload pages | Neighboring pages to decode ahead, clamped to 0-20 |
| Thumbnail size | Cover decode size in pixels, clamped to 96-1024 |

The **Library Backup** button writes a consistent SQLite backup to a path chosen in the save dialog. Keep backups separate from the source comic files.

## Troubleshooting

- If a title is unavailable, restore the original path and refresh the library, or remove and re-import it.
- If a PDF cannot open in development, set `PDFIUM_LIBRARY_PATH` to a compatible Pdfium library. Release bundles include the expected native library.
- If progress cannot be saved, use the backup command and inspect the application data directory permissions.
- A failed import leaves the other selected items intact; the library reports the failed paths in the error banner.
