$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class QaIcons {
 [StructLayout(LayoutKind.Sequential)] public struct ICONINFO { public int IsIcon; public uint X,Y; public IntPtr Mask,Color; }
 [StructLayout(LayoutKind.Sequential)] public struct BITMAP { public int Type,Width,Height,WidthBytes; public ushort Planes,BitsPixel; public IntPtr Bits; }
 [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr w,uint m,IntPtr p,IntPtr l);
 [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr window);
 [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int metric,uint dpi);
 [DllImport("user32.dll")] public static extern bool GetIconInfo(IntPtr icon,out ICONINFO data);
 [DllImport("gdi32.dll")] public static extern int GetObject(IntPtr handle,int count,out BITMAP data);
 [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr h);
 public static int IconWidth(IntPtr hwnd,int type) {
  var icon=SendMessage(hwnd,0x7f,new IntPtr(type),IntPtr.Zero);
  ICONINFO info; BITMAP bitmap;
  if(icon==IntPtr.Zero || !GetIconInfo(icon,out info)) return 0;
  try { return GetObject(info.Color,Marshal.SizeOf(typeof(BITMAP)),out bitmap)>0 ? bitmap.Width : 0; }
  finally { if(info.Color!=IntPtr.Zero)DeleteObject(info.Color);if(info.Mask!=IntPtr.Zero)DeleteObject(info.Mask); }
 }
}
'@
$window=[Diagnostics.Process]::GetProcessById([int]$env:CATMANGA_QA_PID).MainWindowHandle
if($window -eq [IntPtr]::Zero){throw 'QA window not found'}
$dpi=[QaIcons]::GetDpiForWindow($window)
@{dpi=$dpi;taskbar=[QaIcons]::IconWidth($window,1);expectedTaskbar=[QaIcons]::GetSystemMetricsForDpi(11,$dpi);caption=[QaIcons]::IconWidth($window,0);expectedCaption=[QaIcons]::GetSystemMetricsForDpi(49,$dpi)}|ConvertTo-Json -Compress
