use tauri::WebviewWindow;

#[tauri::command]
pub fn sync_window_caption(
    window: WebviewWindow,
    background: Option<u32>,
    foreground: Option<u32>,
    dark: bool,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Only the main window has a themed caption".into());
    }
    #[cfg(target_os = "windows")]
    {
        use std::ffi::c_void;
        #[link(name = "dwmapi")]
        extern "system" {
            fn DwmSetWindowAttribute(
                window: *mut c_void,
                attribute: u32,
                value: *const c_void,
                size: u32,
            ) -> i32;
        }
        const USE_IMMERSIVE_DARK_MODE: u32 = 20;
        const CAPTION_COLOR: u32 = 35;
        const TEXT_COLOR: u32 = 36;
        const COLOR_DEFAULT: u32 = u32::MAX;
        fn colorref(rgb: Option<u32>) -> u32 {
            rgb.map_or(COLOR_DEFAULT, |rgb| {
                ((rgb & 0xff) << 16) | (rgb & 0xff00) | ((rgb >> 16) & 0xff)
            })
        }
        let hwnd = window.hwnd().map_err(|error| error.to_string())?;
        for (attribute, value) in [
            (USE_IMMERSIVE_DARK_MODE, u32::from(dark)),
            (CAPTION_COLOR, colorref(background)),
            (TEXT_COLOR, colorref(foreground)),
        ] {
            // The HWND belongs to this live Tauri window; each attribute takes a
            // 32-bit BOOL or COLORREF. Older Windows builds may reject colors.
            let status = unsafe {
                DwmSetWindowAttribute(
                    hwnd.0,
                    attribute,
                    (&value as *const u32).cast(),
                    std::mem::size_of::<u32>() as u32,
                )
            };
            if status < 0 && attribute != USE_IMMERSIVE_DARK_MODE {
                return Err(format!(
                    "Unable to set Windows caption attribute {attribute}: {status:#x}"
                ));
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (background, foreground, dark);
    Ok(())
}
