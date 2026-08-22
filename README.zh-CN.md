# MangaViewer

MangaViewer 是一款本地优先的漫画与电子漫画桌面阅读器，使用 Tauri v2、React、TypeScript 和 Rust 构建，面向 Apple Silicon macOS 与 64 位 Windows。

资料库、阅读进度和导入文件路径都保存在用户设备上。MangaViewer 不包含在线目录、账号系统、遥测或云同步。

English: [README](README.md) · [English user guide](docs/USER_GUIDE.en.md)

## 功能亮点

- 导入 CBZ/ZIP、CBR/RAR、图片型 EPUB、PDF，以及包含图片的文件夹。
- 搜索标题、作者、简介和标签，按阅读状态、收藏、合集或标签筛选。
- 创建和管理合集与标签，支持批量操作。
- 保存阅读进度、收藏状态，并检测已移动或不可用的源文件。
- 支持单页、封面单独显示的双页，以及纵向条漫模式。
- 支持 LTR/RTL 阅读方向、触控板/触摸导航、缩放、适合页面/宽度/高度、全屏和键盘快捷键。
- 从 ComicInfo.xml、EPUB 和 PDF 元数据读取标题、作者、简介、阅读方向和类型。
- 支持深色、浅色和跟随系统主题，可配置缩略图、预加载和 SQLite 资料库备份。

## 项目截图

下面的截图展示资料库和阅读器界面。仓库中的示例图片仅用于展示界面，应用本身不提供在线漫画目录或内容。

![MangaViewer 资料库](docs/screenshots/01-library.png)

| 阅读器页面 | 阅读器页面（另一页） |
| --- | --- |
| ![MangaViewer 阅读器页面](docs/screenshots/02-reader-page-001.jpg) | ![MangaViewer 阅读器页面](docs/screenshots/03-reader-page-002.jpg) |

## 支持的格式

| 格式 | 支持情况 | 说明 |
| --- | --- | --- |
| CBZ / ZIP | 支持 | 按自然文件名顺序读取压缩包中的图片。 |
| CBR / RAR | 支持 | 使用内置 Rust RAR 读取器。 |
| EPUB | 支持 | 支持图片型和固定版式漫画 EPUB；不支持纯文本小说。 |
| PDF | 支持 | 发布包使用内置 Pdfium。 |
| 文件夹 | 支持 | 递归扫描支持的图片文件。 |

支持 JPEG、PNG、WebP、GIF、BMP，以及 EPUB 中的 SVG 内容文档。导入时会忽略不支持的文件。

## 快速开始

### 环境要求

- Node.js 22 或更高版本
- pnpm 11
- Rust stable 工具链
- macOS：Xcode Command Line Tools
- Windows：Visual Studio Build Tools 与 WebView2

### 安装与运行

```bash
pnpm install
pnpm tauri dev
```

在应用中使用 **Add Files**、**Add Folder**，或将文件/文件夹拖入资料库。导入只记录源路径，不会复制、移动或删除源文件。

### 构建与检查

```bash
pnpm build                 # 前端生产构建
pnpm test:frontend         # Vitest 与 Testing Library
pnpm test:rust             # Rust 单元测试
pnpm check:all             # 构建、测试、rustfmt 和 Clippy
pnpm tauri build           # 构建平台安装包
```

`pnpm release:check` 检查发布所需的 Pdfium 原生资源，`pnpm release:bundle-check` 检查 Tauri 安装包是否生成。开发环境的 PDF 支持优先读取 `PDFIUM_LIBRARY_PATH`；发布包使用 `src-tauri/resources/macos/libpdfium.dylib` 或 `src-tauri/resources/windows/pdfium.dll`。

## 文档

- [中文用户指南](docs/USER_GUIDE.zh-CN.md)
- [English user guide](docs/USER_GUIDE.en.md)
- [GitHub Releases](https://github.com/itsVicOC/mangaViewer/releases)

## 项目结构

```text
src/                    React + TypeScript 界面、hooks、服务和状态
src-tauri/src/          Tauri 命令、解析器、SQLite 数据库、缓存和协议
src-tauri/resources/    内置 Pdfium 库及第三方许可证文件
scripts/                发布资源和安装包检查脚本
.github/workflows/      CI 与标签发布工作流
```

前端通过 `src/services` 调用类型安全的 Tauri 命令。Rust 负责解析、页面提取、可用性检查、进度持久化、数据库迁移和内存图片缓存；图片通过 `manga://` 协议提供给界面，不会写入永久页面缓存。

## 数据与备份

MangaViewer 会在 Tauri 应用数据目录创建 `library.db`。常见位置如下：

- macOS：`~/Library/Application Support/com.itsvic.mangaviewer/library.db`
- Windows：`%APPDATA%\\com.itsvic.mangaviewer\\library.db`

使用 **Settings > Library Backup** 在应用运行时创建一致性的 SQLite 备份。备份包含资料库元数据、进度、合集和标签；导入的漫画文件仍保留在原始位置。

## CI 与发布

Pull Request 和代码推送会在 macOS、Windows 上运行前端/Rust 检查及依赖审计。推送匹配 `v*` 的标签会触发发布工作流，构建 Apple Silicon `.dmg` 和 64 位 Windows `.msi`，并执行资源、安装包和启动冒烟检查。签名与公证需要仓库密钥和发布凭据。

## 已知限制

- 不支持纯文本 EPUB。
- 双页模式始终将第 1 页作为单独封面，再配对第 2-3、4-5 页；尚未实现真正的跨页插图检测。
- macOS 安全范围书签依赖 App Sandbox 集成；硬化运行时和公证仍需要签名凭据。
- 内置 Pdfium 仅支持 Apple Silicon，因此不发布 Intel macOS 构建。
- 没有在线元数据服务，也不与 AniList/MyAnimeList 同步。

## 许可证

本项目采用 MIT License，详见 [LICENSE](LICENSE)。
