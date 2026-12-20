# CatManga Windows

一个以本地书库为主的漫画阅读器。用 Rust、Tauri 2、React 和 TypeScript 构建。

- 图片目录、CBZ/ZIP、CBR/RAR、7Z/CB7、图片 EPUB 和 PDF 按整本导入。
- 单页、双页、条漫、从右往左阅读、全屏、进度恢复和可收起的阅读工具栏。
- 书架搜索、筛选、收藏、收藏夹、标签、批量操作和 SQLite 备份。
- SMB 通过 Windows 已连接的共享访问；WebDAV 可浏览并下载选中的书到本地。WebDAV 登录信息不保存在应用数据库。
- 书库与阅读进度保存在本机。本仓库不包含个人书库，UI-QA 只有合成测试样本。

## 在 Windows 构建

需要 Node.js 22+、仓库指定的 pnpm、Rust stable、Windows MSVC 构建工具和 WebView2。

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm build
cargo build --release --locked --manifest-path src-tauri/Cargo.toml
```

构建后可执行文件在 `src-tauri/target/release/mangaviewer.exe`。复制 EXE 到别处时，将 `src-tauri/resources/windows/pdfium.dll` 随包放在 EXE 旁的 `windows/pdfium.dll`，以保留 PDF 阅读功能。

前端测试：`corepack pnpm test:frontend`。Rust 测试：`cargo test --locked --manifest-path src-tauri/Cargo.toml`。Windows 测试与性能实测分别见 [READER-QA.md](READER-QA.md) 和 [PERFORMANCE-R2.md](PERFORMANCE-R2.md)。

## 许可与致谢

本仓库中由 uncat2310 原创的新增和修改部分采用 [MITNC-1.0](LICENSE)。

基于 [MangaViewer](https://github.com/itsVicOC/mangaViewer) 修改，保留其 MIT 许可和作者署名。阅读工具栏使用 [Glisse](https://github.com/0kzh/glisse)。PDF 渲染使用 PDFium；其第三方许可随原始组件保留。
