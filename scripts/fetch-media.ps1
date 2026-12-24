param(
  [switch]$Act2Only,
  [switch]$KeepCheckFrame
)

$ErrorActionPreference = "Continue"

$RootDir = Split-Path -Parent $PSScriptRoot
$MediaDir = Join-Path $RootDir "public\media"
$TempDir = Join-Path $RootDir "temp-media"
New-Item -ItemType Directory -Force -Path $MediaDir, $TempDir | Out-Null

$vidOnly = "bv*[height<=1080][ext=mp4]/bv*[height<=1080]/b"
$vidWithAudio = "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b"

function Ensure-Source($fileName, $url, $fmt, $section = "") {
  $dest = Join-Path $TempDir $fileName
  if (Test-Path -LiteralPath $dest) {
    Write-Host "Using cached source: $fileName"
    return $dest
  }
  Write-Host "Downloading source $fileName from $url..."
  if ($section -ne "") {
    yt-dlp --no-playlist --no-warnings -f $fmt --download-sections $section --force-keyframes-at-cuts -o $dest $url | Out-Host
  } elseif ($fmt -eq $vidWithAudio) {
    yt-dlp --no-playlist --no-warnings -f $fmt --merge-output-format mp4 -o $dest $url | Out-Host
  } else {
    yt-dlp --no-playlist --no-warnings -f $fmt -o $dest $url | Out-Host
  }
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $dest)) {
    throw "Failed to download $fileName"
  }
  return $dest
}

if (-not $Act2Only) {
  # Download only if not already cached in temp-media/
  $s01 = Ensure-Source "01-src.mp4" "http://www.youtube.com/watch?v=usaAd7CvVMk" $vidOnly
  $s02 = Ensure-Source "02-src.mp4" "http://www.youtube.com/watch?v=aF9-uhwPYS8" $vidOnly
  $s03 = Ensure-Source "03-src.mp4" "http://www.youtube.com/watch?v=WxO2IwJwz44" $vidOnly
  $s04 = Ensure-Source "04-src.mp4" "http://www.youtube.com/watch?v=xNzRdQShjNM" $vidOnly
  $s05 = Ensure-Source "05-src.mp4" "http://www.youtube.com/watch?v=rjiS13_sNQ8" $vidOnly "*00:01:30-00:02:05"
  $s06 = Ensure-Source "06-src.mp4" "http://www.youtube.com/watch?v=B0-OnabwrOE" $vidOnly
}
$sEp = Ensure-Source "epilogue-src.mp4" "http://www.youtube.com/watch?v=FP_XI-srJb4" $vidWithAudio

function Encode-TunnelClip($src, $start, $end, $vf, $outName) {
  $out = Join-Path $MediaDir $outName
  Write-Output "Encoding tunnel clip $outName ($start -> $end)..."
  ffmpeg -y -hide_banner -loglevel error -ss $start -to $end -i $src -vf $vf -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart -an $out
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed for $outName" }
}

function Encode-AwakeningClip($src, $start, $end, $outName) {
  $out = Join-Path $MediaDir $outName
  Write-Output "Encoding awakening clip $outName ($start -> $end)..."
  ffmpeg -y -hide_banner -loglevel error -ss $start -to $end -i $src -vf "scale=2112:1188,crop=1920:1080:24:16" -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 192k -af "loudnorm=I=-16:TP=-1.5:LRA=11" $out
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed for $outName" }
}

if (-not $Act2Only) {
  # Tunnel clips (01..06, 1280x720 muted)
  Encode-TunnelClip $s01 "00:00:30.0" "00:00:39.0" "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=contrast=1.06:saturation=1.05" "01-giraffes.mp4"
  Encode-TunnelClip $s02 "00:01:44.0" "00:01:59.0" "scale=1434:806,crop=1280:720:77:16" "02-the-lie.mp4"
  Encode-TunnelClip $s03 "00:01:54.5" "00:02:04.5" "scale=1560:878,crop=1280:720:140:0,eq=contrast=1.05:saturation=1.04" "03-museum.mp4"
  Encode-TunnelClip $s04 "00:00:21.5" "00:00:34.0" "scale=1536:864,crop=1280:720:0:0" "04-joel-hands.mp4"
  Encode-TunnelClip $s05 "00:00:02.0" "00:00:11.0" "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,hue=s=0.58,eq=contrast=1.10:brightness=-0.04" "05-seattle-rain.mp4"
  Encode-TunnelClip $s06 "00:00:18.5" "00:00:27.5" "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,hue=s=0.52,eq=contrast=1.08:brightness=-0.05" "06-santa-barbara.mp4"
}

# Awakening clips (07..09, 1920x1080 with normalized original audio, tighter top-left crop removing ZmU GaminG)
Encode-AwakeningClip $sEp "00:01:11.5" "00:01:30.5" "07-broken-guitar.mp4"
Encode-AwakeningClip $sEp "00:04:41.0" "00:04:53.5" "08a-porch-again.mp4"
Encode-AwakeningClip $sEp "00:05:16.5" "00:05:44.5" "08b-porch-forgive.mp4"
Encode-AwakeningClip $sEp "00:06:17.0" "00:06:43.5" "09-guitar-window.mp4"

# Extract verification frame from 09-guitar-window.mp4
$check09 = Join-Path $TempDir "check-09.png"
ffmpeg -y -hide_banner -loglevel error -ss 10.0 -i (Join-Path $MediaDir "09-guitar-window.mp4") -vframes 1 $check09
if ($LASTEXITCODE -ne 0) { throw "Failed to extract check-09.png" }

Write-Output "=== FFPROBE VALIDATION ==="
$clips = if ($Act2Only) {
  @("07-broken-guitar.mp4", "08a-porch-again.mp4", "08b-porch-forgive.mp4", "09-guitar-window.mp4")
} else {
  @(
    "01-giraffes.mp4", "02-the-lie.mp4", "03-museum.mp4",
    "04-joel-hands.mp4", "05-seattle-rain.mp4", "06-santa-barbara.mp4",
    "07-broken-guitar.mp4", "08a-porch-again.mp4", "08b-porch-forgive.mp4", "09-guitar-window.mp4"
  )
}
foreach ($c in $clips) {
  $p = Join-Path $MediaDir $c
  $mb = [math]::Round((Get-Item -LiteralPath $p).Length / 1MB, 2)
  $info = cmd /c "ffprobe -v error -show_entries stream=codec_type,width,height -show_entries format=duration -of compact=p=0:nk=1 `"$p`""
  Write-Output ("{0,-24} {1,6} MB | {2}" -f $c, $mb, ($info -join " / "))
}
if (-not $KeepCheckFrame -and (Test-Path -LiteralPath $TempDir)) {
  Remove-Item -Recurse -Force $TempDir
}
Write-Output "MEDIA_ENCODE_DONE"
