# 1280x800 캡처(img/<이름>-full.png)를 640x400 썸네일(img/<이름>.jpg)로 줄인다.
param([string[]]$Names = @("airport", "weather"))
Add-Type -AssemblyName System.Drawing
$img = Join-Path (Split-Path $PSScriptRoot) "img"
foreach ($n in $Names) {
  $src = [System.Drawing.Image]::FromFile((Join-Path $img "$n-full.png"))
  $bmp = New-Object System.Drawing.Bitmap 640, 400
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = "HighQualityBicubic"
  $g.DrawImage($src, 0, 0, 640, 400)
  $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
  $ep = New-Object System.Drawing.Imaging.EncoderParameters 1
  $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]85)
  $bmp.Save((Join-Path $img "$n.jpg"), $enc, $ep); $g.Dispose(); $bmp.Dispose(); $src.Dispose()
}
