use std::path::{Path, PathBuf};

use crate::error::AppError;

#[cfg(target_os = "macos")]
use objc2::rc::Retained;

#[cfg(target_os = "macos")]
pub fn create_bookmark(path: &Path) -> Result<Vec<u8>, AppError> {
    use objc2_foundation::{NSURLBookmarkCreationOptions, NSURL};

    let url = NSURL::from_file_path(path)
        .or_else(|| NSURL::from_directory_path(path))
        .ok_or_else(|| AppError::Io("Failed to create NSURL from path".to_string()))?;

    let options = NSURLBookmarkCreationOptions::WithSecurityScope
        | NSURLBookmarkCreationOptions::SecurityScopeAllowOnlyReadAccess;

    let data = url
        .bookmarkDataWithOptions_includingResourceValuesForKeys_relativeToURL_error(
            options, None, None,
        )
        .map_err(|e| AppError::Internal(format!("Failed to create bookmark: {}", e)))?;

    Ok(data.to_vec())
}

#[cfg(not(target_os = "macos"))]
pub fn create_bookmark(_path: &Path) -> Result<Vec<u8>, AppError> {
    Ok(vec![])
}

#[cfg(target_os = "macos")]
pub struct SecurityScopedResource {
    url: Retained<objc2_foundation::NSURL>,
}

pub struct AccessedPath {
    path: PathBuf,
    #[cfg(target_os = "macos")]
    _resource: Option<SecurityScopedResource>,
}

impl AccessedPath {
    pub fn path(&self) -> &Path {
        &self.path
    }
}

#[cfg(target_os = "macos")]
impl Drop for SecurityScopedResource {
    fn drop(&mut self) {
        unsafe {
            self.url.stopAccessingSecurityScopedResource();
        }
    }
}

#[cfg(target_os = "macos")]
pub fn start_accessing_bookmark(
    data: Option<&[u8]>,
    fallback_path: &Path,
) -> Result<AccessedPath, AppError> {
    use objc2::runtime::Bool;
    use objc2_foundation::{NSData, NSURLBookmarkResolutionOptions, NSURL};

    let Some(data) = data.filter(|data| !data.is_empty()) else {
        return Ok(AccessedPath {
            path: fallback_path.to_path_buf(),
            _resource: None,
        });
    };

    let ns_data = NSData::with_bytes(data);
    let options = NSURLBookmarkResolutionOptions::WithSecurityScope;
    let mut is_stale = Bool::new(false);

    let url = unsafe {
        NSURL::URLByResolvingBookmarkData_options_relativeToURL_bookmarkDataIsStale_error(
            &ns_data,
            options,
            None,
            &mut is_stale as *mut objc2::runtime::Bool,
        )
    }
    .map_err(|e| AppError::Internal(format!("Failed to resolve bookmark: {}", e)))?;

    if is_stale.into() {
        // Bookmarks can become stale if the file is moved; we still try to access the resolved URL.
    }

    let path = url
        .to_file_path()
        .ok_or_else(|| AppError::Internal("Bookmark resolved to invalid path".to_string()))?;

    let started = unsafe { url.startAccessingSecurityScopedResource() };
    if !started {
        return Err(AppError::Internal(
            "Failed to access security-scoped resource".to_string(),
        ));
    }

    Ok(AccessedPath {
        path,
        _resource: Some(SecurityScopedResource { url }),
    })
}

#[cfg(not(target_os = "macos"))]
pub fn start_accessing_bookmark(
    _data: Option<&[u8]>,
    fallback_path: &Path,
) -> Result<AccessedPath, AppError> {
    Ok(AccessedPath {
        path: fallback_path.to_path_buf(),
    })
}
