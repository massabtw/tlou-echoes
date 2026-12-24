$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$OutDir = Join-Path $RootDir "public\images"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$Headers = @{
  "User-Agent" = "tlou-echoes-dev/1.0 (https://github.com/massabtw/tlou-echoes)"
}

$Logos = @(
  @{ title = "File:The_Last_of_Us_logo.svg";           out = "tlou-logo.svg" },
  @{ title = "File:The_Last_of_Us_Fireflies_Logo.svg"; out = "fireflies-logo.svg" }
)

foreach ($item in $Logos) {
  $encodedTitle = [System.Uri]::EscapeDataString($item.title)
  $apiUrl = "https://commons.wikimedia.org/w/api.php?action=query&titles=$encodedTitle&prop=imageinfo&iiprop=url&format=json"
  Write-Output "Querying Wikimedia Commons for $($item.title)..."
  $resp = Invoke-RestMethod -Uri $apiUrl -Headers $Headers -Method Get
  $pages = $resp.query.pages.PSObject.Properties | ForEach-Object { $_.Value }
  $page = $pages | Select-Object -First 1

  if (-not $page -or -not $page.imageinfo -or $page.imageinfo.Count -eq 0) {
    throw "No imageinfo URL returned for $($item.title)"
  }

  $svgUrl = $page.imageinfo[0].url
  $dest = Join-Path $OutDir $item.out
  Write-Output "Downloading $svgUrl -> $dest"
  Invoke-WebRequest -Uri $svgUrl -Headers $Headers -OutFile $dest -UseBasicParsing

  $raw = (Get-Content -LiteralPath $dest -Raw -Encoding UTF8).TrimStart()
  if (-not ($raw.StartsWith("<svg") -or $raw.StartsWith("<?xml"))) {
    Remove-Item -LiteralPath $dest -Force -ErrorAction SilentlyContinue
    throw "Downloaded file $($item.out) is not valid SVG XML."
  }

  $size = (Get-Item -LiteralPath $dest).Length
  Write-Output "OK: $($item.out) ($size bytes)"
}
