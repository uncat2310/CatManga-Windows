//! Load separate DPI-appropriate Win32 window and taskbar icons from the
//! executable's multi-size icon resource.
use std::ffi::c_void;

type Handle = *mut c_void;

#[link(name = "kernel32")]
extern "system" {
    fn GetModuleHandleW(name: *const u16) -> Handle;
}

#[link(name = "user32")]
extern "system" {
    fn GetDpiForWindow(window: Handle) -> u32;
    fn GetSystemMetricsForDpi(index: i32, dpi: u32) -> i32;
    fn LoadImageW(
        module: Handle,
        name: *const u16,
        kind: u32,
        width: i32,
        height: i32,
        flags: u32,
    ) -> Handle;
    fn SendMessageW(window: Handle, message: u32, wparam: usize, lparam: isize) -> isize;
}

pub fn sync(window: Handle) {
    // The application icon resource ID is Tauri's ID (32512).
    // LR_SHARED keeps each icon alive for as long as the module is loaded.
    const APP_ICON: *const u16 = 32512_usize as *const u16;
    const IMAGE_ICON: u32 = 1;
    const LR_SHARED: u32 = 0x8000;
    const WM_SETICON: u32 = 0x80;
    unsafe {
        let module = GetModuleHandleW(std::ptr::null());
        if module.is_null() {
            return;
        }
        let dpi = GetDpiForWindow(window).max(96);
        // ICON_BIG (taskbar/Alt+Tab), then ICON_SMALL (caption).
        for (kind, x_metric, y_metric) in [(1, 11, 12), (0, 49, 50)] {
            let w = GetSystemMetricsForDpi(x_metric, dpi);
            let h = GetSystemMetricsForDpi(y_metric, dpi);
            let icon = LoadImageW(module, APP_ICON, IMAGE_ICON, w, h, LR_SHARED);
            if !icon.is_null() {
                SendMessageW(window, WM_SETICON, kind, icon as isize);
            }
        }
    }
}
