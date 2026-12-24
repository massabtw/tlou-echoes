$ErrorActionPreference = "Continue"

$RootDir = Split-Path -Parent $PSScriptRoot
$AudioDir = Join-Path $RootDir "public\audio"
New-Item -ItemType Directory -Force -Path $AudioDir | Out-Null

$Tracks = @(
  @{
    name = "01-all-gone.mp3"
    url  = "http://www.youtube.com/watch?v=BFYaCiA2dVQ"
  },
  @{
    name = "02-beyond-desolation.mp3"
    url  = "http://www.youtube.com/watch?v=35UTD2Sm4NU"
  }
)

foreach ($t in $Tracks) {
  $dest = Join-Path $AudioDir $t.name
  $template = Join-Path $AudioDir ([System.IO.Path]::GetFileNameWithoutExtension($t.name) + ".%(ext)s")
  Write-Output "Downloading $($t.name) from $($t.url)..."
  yt-dlp --no-playlist -x --audio-format mp3 --audio-quality 192K -o $template $t.url
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $dest)) {
    Write-Error "Failed to download $($t.name)"
    exit 1
  }

  Write-Output "=== PROBE & SILENCE DETECT: $($t.name) ==="
  cmd /c "ffprobe -v error -show_entries format=duration,bit_rate -of default=noprint_wrappers=1 `"$dest`""
  cmd /c "ffmpeg -hide_banner -i `"$dest`" -t 15 -af silencedetect=noise=-42dB:d=0.15 -f null - 2>&1" | Select-String -Pattern "silence_start|silence_end|silence_duration"
}

Write-Output "AUDIO_DONE"
