use super::{
    is_image_file, natural_sort_strings, ComicParser, MAX_ARCHIVE_ENTRIES, MAX_PAGE_BYTES,
};
use crate::{
    db::models::{NewComic, NewPage},
    error::AppError,
};
use std::path::Path;
#[cfg(windows)]
use std::{
    io::Read,
    process::{Command, Stdio},
};
pub struct SevenZip;
fn run(path: &Path, args: &[&str], limit: u64) -> Result<Vec<u8>, AppError> {
    #[cfg(not(windows))]
    {
        let _ = (path, args, limit);
        Err(AppError::UnsupportedFormat(
            "7Z requires Windows tar.exe in this build".into(),
        ))
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let root = std::env::var_os("SystemRoot")
            .ok_or_else(|| AppError::Parse("Windows directory not found".into()))?;
        let tar = Path::new(&root).join("System32").join("tar.exe");
        let mut child = Command::new(tar)
            .creation_flags(0x08000000)
            .arg(args[0])
            .arg(path)
            .args(&args[1..])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let mut out = Vec::new();
        let read = child
            .stdout
            .take()
            .unwrap()
            .take(limit + 1)
            .read_to_end(&mut out);
        if out.len() as u64 > limit || read.is_err() {
            let _ = child.kill();
        }
        let ok = child.wait()?.success();
        read?;
        if !ok || out.len() as u64 > limit {
            return Err(AppError::Parse(
                "Cannot read 7Z, or the size limit was exceeded".into(),
            ));
        }
        Ok(out)
    }
}
fn valid(name: &str) -> bool {
    !name.starts_with(['@', '-', '/'])
        && !name.contains(['*', '?', '[', ']', '\\'])
        && name
            .split('/')
            .all(|s| !s.starts_with('.') && s != "__MACOSX")
}
impl ComicParser for SevenZip {
    fn parse(path: &Path) -> Result<(NewComic, Vec<NewPage>), AppError> {
        let list = String::from_utf8(run(path, &["-tf"], 16 * 1024 * 1024)?)
            .map_err(|_| AppError::Parse("7Z filenames are not UTF-8".into()))?;
        let mut names: Vec<String> = list
            .lines()
            .filter(|n| valid(n) && is_image_file(Path::new(n)))
            .map(str::to_owned)
            .collect();
        if names.len() > MAX_ARCHIVE_ENTRIES {
            return Err(AppError::Parse("7Z contains too many pages".into()));
        }
        natural_sort_strings(&mut names);
        Ok(crate::parser::parsed_comic(path, "7z", names))
    }
    fn extract_page(path: &Path, page: &str) -> Result<Vec<u8>, AppError> {
        if !valid(page) {
            return Err(AppError::InvalidPage(
                "Unsupported filename inside 7Z".into(),
            ));
        }
        run(path, &["-xOf", "--", page], MAX_PAGE_BYTES)
    }
}
