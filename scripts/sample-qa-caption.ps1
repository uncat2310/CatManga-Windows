$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class QaCaption {
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L,T,R,B; }
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect rect);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
}
'@
$hwnd=[Diagnostics.Process]::GetProcessById([int]$env:CATMANGA_QA_PID).MainWindowHandle
if($hwnd -eq [IntPtr]::Zero){throw 'QA window not found'}
$r=New-Object 'QaCaption+Rect'
if(![QaCaption]::GetWindowRect($hwnd,[ref]$r)){throw 'Cannot read QA window bounds'}
$bmp=[Drawing.Bitmap]::new(($r.R-$r.L),($r.B-$r.T))
$g=[Drawing.Graphics]::FromImage($bmp)
try{
 $dc=$g.GetHdc()
 try{if(![QaCaption]::PrintWindow($hwnd,$dc,2)){throw 'Cannot render QA window'}}
 finally{$g.ReleaseHdc($dc)}
 $x=[int]($bmp.Width*.5)
 $pixels=@(for($y=12;$y -le 23;$y++){($bmp.GetPixel($x,$y).ToArgb() -band 0xffffff)})
 $label=@(for($y=10;$y -le 48;$y++){for($i=30;$i -le 270;$i+=1){($bmp.GetPixel($i,$y).ToArgb() -band 0xffffff)}})|Sort-Object -Unique
 $best=$pixels|Group-Object|Sort-Object Count -Descending|Select-Object -First 1
 @{rgb=[int]$best.Name; textColors=@($label)} | ConvertTo-Json -Compress
}finally{$g.Dispose();$bmp.Dispose()}
