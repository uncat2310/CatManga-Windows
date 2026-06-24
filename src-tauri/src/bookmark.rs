use std::path::{Path, PathBuf};

use crate::error::AppError;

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
pub fn resolve_bookmark(data: &[u8]) -> Result<PathBuf, AppError> {
    use objc2::runtime::Bool;
    use objc2_foundation::{NSData, NSURLBookmarkResolutionOptions, NSURL};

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
        // Bookmarks can become stale if the file is moved; we still return the resolved path.
    }

    let path = url
        .to_file_path()
        .ok_or_else(|| AppError::Internal("Bookmark resolved to invalid path".to_string()))?;

    // Start accessing the security-scoped resource. The caller is responsible for stopping access
    // when done; for simplicity we start it here and expect callers to manage the lifetime.
    unsafe {
        url.startAccessingSecurityScopedResource();
    }

    Ok(path)
}

#[cfg(not(target_os = "macos"))]
pub fn resolve_bookmark(_data: &[u8]) -> Result<PathBuf, AppError> {
    Err(AppError::Internal(
        "Bookmarks are only supported on macOS".to_string(),
    ))
}
