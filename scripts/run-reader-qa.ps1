param([string]$Exe='preview\CatManga-Glass-Reader-QA.exe')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$root=(Get-Location).Path
$qa=Join-Path $root ('ui-regression\run-'+[Guid]::NewGuid().ToString('N').Substring(0,10))
$fixture=[IO.Directory]::CreateDirectory((Join-Path $qa 'books')).FullName
$db=[IO.Directory]::CreateDirectory((Join-Path $qa 'db')).FullName
$base=Join-Path $root 'UI-QA'
Copy-Item -LiteralPath (Join-Path $base 'Demo Folder') -Destination $fixture -Recurse
Copy-Item -LiteralPath (Join-Path $base 'Demo Archive.cbz'),(Join-Path $base 'Demo PDF.pdf') -Destination $fixture
$folder=Join-Path $fixture 'Demo Folder'
for($n=3;$n -le 6;$n++){Copy-Item -LiteralPath (Join-Path $folder '2.png') -Destination (Join-Path $folder "$n.png")}
tar.exe --format 7zip -cf (Join-Path $fixture 'Demo Seven.7z') -C $folder 1.png 2.png
if($LASTEXITCODE){exit $LASTEXITCODE}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$ep=[IO.Directory]::CreateDirectory((Join-Path $qa 'epub')).FullName
[IO.Directory]::CreateDirectory((Join-Path $ep 'META-INF'))|Out-Null
[IO.File]::WriteAllText((Join-Path $ep 'mimetype'),'application/epub+zip')
[IO.File]::WriteAllText((Join-Path $ep 'META-INF\container.xml'),'<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
[IO.File]::WriteAllText((Join-Path $ep 'book.opf'),'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">qa</dc:identifier><dc:title>Demo EPUB</dc:title></metadata><manifest><item id="p1" href="p1.xhtml" media-type="application/xhtml+xml"/><item id="p2" href="p2.xhtml" media-type="application/xhtml+xml"/><item id="i1" href="1.png" media-type="image/png"/><item id="i2" href="2.png" media-type="image/png"/></manifest><spine><itemref idref="p1"/><itemref idref="p2"/></spine></package>')
foreach($n in 1,2){
 [IO.File]::WriteAllText((Join-Path $ep "p$n.xhtml"),('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>QA</title></head><body><img src="'+$n+'.png"/></body></html>'))
 Copy-Item -LiteralPath (Join-Path $folder "$n.png") -Destination $ep
}
[IO.Compression.ZipFile]::CreateFromDirectory($ep,(Join-Path $fixture 'Demo EPUB.epub'))
$rar=Join-Path $root 'UI-QA\Demo RAR.cbr';if(Test-Path -LiteralPath $rar){Copy-Item -LiteralPath $rar -Destination $fixture}
# A tiny synthetic PNG keeps the large-page-count fixture small.
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.IO.Compression
$bitmap=New-Object Drawing.Bitmap 2,2
$stream=New-Object IO.MemoryStream
try {$bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png);$png=$stream.ToArray()} finally {$bitmap.Dispose();$stream.Dispose()}
$archive=[IO.Compression.ZipFile]::Open((Join-Path $qa 'Large QA.cbz'),[IO.Compression.ZipArchiveMode]::Create)
try {
 for($i=1;$i -le 9000;$i++){
  $entry=$archive.CreateEntry(('{0:D5}.png' -f $i),[IO.Compression.CompressionLevel]::NoCompression).Open()
  try {$entry.Write($png,0,$png.Length)} finally {$entry.Dispose()}
 }
} finally {$archive.Dispose()}
$env:CATMANGA_QA_DATA=$db;$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $qa 'webview'
$port=Get-Random -Minimum 39100 -Maximum 58000
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-address=127.0.0.1 --remote-debugging-port=$port"
$target=(Resolve-Path $Exe).Path
$app=Start-Process -FilePath $target -WorkingDirectory ([IO.Path]::GetDirectoryName($target)) -WindowStyle Hidden -PassThru
$env:CATMANGA_QA_PID=[string]$app.Id
try{node scripts/reader-regression.mjs $port $fixture $db; $code=$LASTEXITCODE}
finally{if(!$app.HasExited){$app.CloseMainWindow()|Out-Null;if(!$app.WaitForExit(3500)){Stop-Process -Id $app.Id}}}
exit $code