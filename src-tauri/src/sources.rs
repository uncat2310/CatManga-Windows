use reqwest::{blocking::Client, redirect::Policy, Method, Url};
use serde::Serialize;
use std::{
    collections::HashSet,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, State};

type R<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn visible(name: &str) -> bool {
    !name.starts_with('.') && name != "__MACOSX"
}
fn comic(path: &Path) -> bool {
    path.extension().and_then(|s| s.to_str()).is_some_and(|s| {
        matches!(
            s.to_ascii_lowercase().as_str(),
            "cbz" | "zip" | "cbr" | "rar" | "epub" | "pdf" | "7z" | "cb7"
        )
    })
}

fn discover(p: &Path, depth: usize, dirs: &mut usize, output: &mut Vec<String>) -> R<()> {
    if *dirs >= 2500 || depth >= 32 {
        return Ok(());
    }
    let meta = fs::symlink_metadata(p).map_err(err)?;
    if meta.is_file() {
        if comic(p) {
            output.push(p.to_string_lossy().into_owned())
        }
        return Ok(());
    }
    if !meta.is_dir() {
        return Ok(());
    }
    *dirs += 1;
    let mut found_pages = false;
    for entry in fs::read_dir(p).map_err(err)?.flatten() {
        let name = entry.file_name();
        if !visible(&name.to_string_lossy()) {
            continue;
        }
        let Ok(t) = entry.file_type() else { continue };
        if t.is_symlink() {
            continue;
        }
        if t.is_file() && crate::parser::is_image_file(&entry.path()) {
            found_pages = true;
            continue;
        }
        if t.is_file() || t.is_dir() {
            if depth == 0 {
                discover(&entry.path(), depth + 1, dirs, output).ok();
            } else {
                let _ = discover(&entry.path(), depth + 1, dirs, output);
            }
        }
    }
    if found_pages {
        output.push(p.to_string_lossy().into_owned())
    }
    Ok(())
}
pub(crate) fn discover_books_in_path(path: &Path) -> R<Vec<String>> {
    let mut out = Vec::new();
    discover(path, 0, &mut 0, &mut out)?;
    crate::parser::natural_sort_strings(&mut out);
    Ok(out)
}

#[tauri::command]
pub async fn scan_source(path: String) -> R<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || discover_books_in_path(Path::new(&path)))
        .await
        .map_err(err)?
}

#[derive(Clone)]
struct Server {
    base: Url,
    client: Client,
    user: String,
    password: String,
}
#[derive(Clone)]
enum Item {
    ImageFolder(Vec<Url>),
    File(Url),
}
#[derive(Clone, Serialize)]
pub struct DavCard {
    id: usize,
    title: String,
    format: String,
}
type DavSession = (Server, Vec<(DavCard, Item)>);
#[derive(Default)]
pub struct DavState(std::sync::Mutex<Option<DavSession>>);
impl Server {
    fn req(&self, method: Method, url: &Url) -> reqwest::blocking::RequestBuilder {
        let r = self.client.request(method, url.clone());
        if self.user.is_empty() {
            r
        } else {
            r.basic_auth(&self.user, Some(&self.password))
        }
    }
    fn list(&self, url: &Url) -> R<Vec<(Url, String, bool)>> {
        let res = self
            .req(Method::from_bytes(b"PROPFIND").map_err(err)?, url)
            .header("Depth", "1")
            .header("Content-Type", "application/xml")
            .body(r#"<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>"#)
            .send()
            .and_then(|r| r.error_for_status())
            .map_err(neterr)?;
        let mut b = Vec::new();
        res.take(8 * 1024 * 1024).read_to_end(&mut b).map_err(err)?;
        let doc = roxmltree::Document::parse(std::str::from_utf8(&b).map_err(err)?).map_err(err)?;
        let mut out = Vec::new();
        for el in doc
            .descendants()
            .filter(|e| e.has_tag_name(("DAV:", "response")))
        {
            let Some(h) = el
                .children()
                .find(|e| e.has_tag_name(("DAV:", "href")))
                .and_then(|e| e.text())
            else {
                continue;
            };
            let Ok(mut next) = url.join(h) else { continue };
            let path = next.path().trim_end_matches('/');
            let Some((parent, leaf)) = path.rsplit_once('/') else {
                continue;
            };
            if next.origin() != self.base.origin()
                || !next.username().is_empty()
                || next.password().is_some()
                || next.query().is_some()
                || next.fragment().is_some()
                || parent != url.path().trim_end_matches('/')
                || !next.path().starts_with(self.base.path())
            {
                continue;
            }
            let name = decode(leaf);
            if !visible(&name) || name.contains(['/', '\\', '\0']) {
                continue;
            }
            let dir = el
                .descendants()
                .any(|e| e.has_tag_name(("DAV:", "collection")));
            if dir && !next.path().ends_with('/') {
                next.path_segments_mut()
                    .map_err(|_| "无效 WebDAV 路径")?
                    .push("");
            }
            out.push((next, name, dir));
        }
        Ok(out)
    }
    fn get_into(&self, url: &Url, out: PathBuf, max: u64) -> R<u64> {
        let res = self
            .req(Method::GET, url)
            .send()
            .and_then(|r| r.error_for_status())
            .map_err(neterr)?;
        let mut f = fs::File::create(out).map_err(err)?;
        let n = std::io::copy(&mut res.take(max + 1), &mut f).map_err(err)?;
        if n > max {
            return Err("下载超过大小上限".into());
        }
        f.flush().map_err(err)?;
        Ok(n)
    }
}
fn neterr(e: reqwest::Error) -> String {
    if let Some(s) = e.status() {
        format!("WebDAV HTTP {s}")
    } else if e.is_timeout() {
        "WebDAV 请求超时".into()
    } else {
        "WebDAV 连接或响应失败".into()
    }
}
fn decode(s: &str) -> String {
    let mut buf = Vec::new();
    let mut i = 0;
    let b = s.as_bytes();
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(s) = std::str::from_utf8(&b[i + 1..i + 3]) {
                if let Ok(v) = u8::from_str_radix(s, 16) {
                    buf.push(v);
                    i += 3;
                    continue;
                }
            }
        }
        buf.push(b[i]);
        i += 1
    }
    String::from_utf8_lossy(&buf).into_owned()
}
fn scan_dav(
    s: &Server,
    u: &Url,
    title: &str,
    items: &mut Vec<(DavCard, Item)>,
    seen: &mut HashSet<Url>,
    until: Instant,
    depth: usize,
) -> R<()> {
    if depth > 16 || seen.len() >= 400 || Instant::now() > until || !seen.insert(u.clone()) {
        return Ok(());
    }
    let mut pages = Vec::new();
    let mut children = Vec::new();
    for (u, name, dir) in s.list(u)? {
        if dir {
            children.push((u, name));
            continue;
        }
        if crate::parser::is_image_file(Path::new(&name)) {
            pages.push((name, u));
            continue;
        }
        if comic(Path::new(&name)) {
            let format = name.rsplit_once('.').unwrap().1.to_ascii_lowercase();
            items.push((
                DavCard {
                    id: items.len(),
                    title: name,
                    format,
                },
                Item::File(u),
            ));
        }
    }
    if !pages.is_empty() {
        pages.sort_by(|a, b| natord::compare(&a.0, &b.0));
        items.push((
            DavCard {
                id: items.len(),
                title: title.into(),
                format: "folder".into(),
            },
            Item::ImageFolder(pages.into_iter().map(|(_, u)| u).collect()),
        ));
    }
    for (u, n) in children {
        let _ = scan_dav(s, &u, &n, items, seen, until, depth + 1);
    }
    Ok(())
}
#[tauri::command]
pub async fn scan_dav_source(
    address: String,
    username: String,
    password: String,
    state: State<'_, DavState>,
) -> R<Vec<DavCard>> {
    let x = tauri::async_runtime::spawn_blocking(move || {
        let mut base = Url::parse(&address).map_err(|_| "请输入完整的 WebDAV 地址")?;
        if !matches!(base.scheme(), "http" | "https")
            || base.host_str().is_none()
            || !base.username().is_empty()
            || base.password().is_some()
            || base.query().is_some()
            || base.fragment().is_some()
        {
            return Err("WebDAV 地址不能包含账号、密码、查询或片段".into());
        }
        if !base.path().ends_with('/') {
            base.path_segments_mut()
                .map_err(|_| "无效 WebDAV 地址")?
                .push("");
        }
        let s = Server {
            base,
            client: Client::builder()
                .redirect(Policy::none())
                .timeout(Duration::from_secs(20))
                .build()
                .map_err(neterr)?,
            user: username,
            password,
        };
        let title = decode(
            s.base
                .path()
                .trim_end_matches('/')
                .rsplit('/')
                .next()
                .filter(|a| !a.is_empty())
                .unwrap_or("WebDAV"),
        );
        let mut items = Vec::new();
        scan_dav(
            &s,
            &s.base,
            &title,
            &mut items,
            &mut HashSet::new(),
            Instant::now() + Duration::from_secs(40),
            0,
        )?;
        Ok::<_, String>((s, items))
    })
    .await
    .map_err(err)??;
    let cards = x.1.iter().map(|(c, _)| c.clone()).collect();
    *state.0.lock().map_err(err)? = Some(x);
    Ok(cards)
}
#[tauri::command]
pub async fn import_dav_book(
    id: usize,
    collection_id: Option<i64>,
    app: AppHandle,
    state: State<'_, DavState>,
    db: State<'_, crate::db::DbState>,
    image_cache: State<'_, crate::cache::CacheState>,
) -> R<i64> {
    let (s, card, item) = {
        let lock = state.0.lock().map_err(err)?;
        let (s, items) = lock.as_ref().ok_or("请先读取 WebDAV 书库")?;
        let (c, i) = items.get(id).ok_or("找不到漫画")?;
        (s.clone(), c.clone(), i.clone())
    };
    let cache = std::env::var_os("CATMANGA_QA_DATA")
        .map(PathBuf::from)
        .unwrap_or(app.path().app_data_dir().map_err(err)?)
        .join("WebDAV Books");
    let (draft, name) = tauri::async_runtime::spawn_blocking(move || {
        let max = 768 * 1024 * 1024u64;
        fs::create_dir_all(&cache).map_err(err)?;
        let draft = tempfile::tempdir_in(&cache).map_err(err)?;
        let stem = card
            .title
            .rsplit_once('.')
            .filter(|_| card.format != "folder")
            .map(|p| p.0)
            .unwrap_or(&card.title);
        let title: String = stem
            .chars()
            .map(|c| {
                if c.is_control() || "<>:\"/\\|?*".contains(c) {
                    '_'
                } else {
                    c
                }
            })
            .take(80)
            .collect();
        let title = format!("书 {}", title.trim_end_matches([' ', '.']));
        let name = match item {
            Item::File(u) => {
                let name = format!("{title}.{}", card.format);
                s.get_into(&u, draft.path().join(&name), max)?;
                name
            }
            Item::ImageFolder(pages) => {
                if pages.len() > 1500 {
                    return Err("单本超过 1500 页，暂不下载".into());
                }
                let p = draft.path().join(&title);
                fs::create_dir(&p).map_err(err)?;
                let mut left = max;
                for (i, url) in pages.iter().enumerate() {
                    let ext = url
                        .path()
                        .rsplit('.')
                        .next()
                        .unwrap_or("jpg")
                        .to_ascii_lowercase();
                    let n = s.get_into(
                        url,
                        p.join(format!("{:05}.{ext}", i + 1)),
                        left.min(64 * 1024 * 1024),
                    )?;
                    left -= n;
                }
                title
            }
        };
        Ok::<_, String>((draft, name))
    })
    .await
    .map_err(err)??;
    let request = crate::types::AddComicRequest {
        path: draft.path().join(name).to_string_lossy().into_owned(),
        collection_id,
    };
    let id = crate::commands::library::import_comic(&db, &image_cache, request)
        .await
        .map_err(err)?;
    let _ = draft.keep();
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn separate_books() {
        let dir = tempfile::tempdir().unwrap();
        for n in ["甲", "乙"] {
            let p = dir.path().join(n);
            fs::create_dir(&p).unwrap();
            fs::write(p.join("1.png"), b"fake").unwrap();
        }
        fs::write(dir.path().join("test.cbz"), b"fake").unwrap();
        let mut out = vec![];
        discover(dir.path(), 0, &mut 0, &mut out).unwrap();
        assert_eq!(out.len(), 3);
    }
}
