$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$manifestPath = Join-Path $root 'manifest.json'

if (-not (Test-Path -LiteralPath $manifestPath)) {
  throw "manifest.json not found: $manifestPath"
}

$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $manifest.version
if ([string]::IsNullOrWhiteSpace($version)) {
  throw 'manifest.json has no version field'
}

# Only runtime files are packaged. README, build scripts and dist/ are excluded.
$files = @(
  'manifest.json',
  'background.js',
  'content.js',
  'url-utils.js',
  'preview.html',
  'preview.css',
  'preview.js',
  'sandbox.html',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
)

foreach ($file in $files) {
  if (-not (Test-Path -LiteralPath (Join-Path $root $file))) {
    throw "Missing file for packaging: $file"
  }
}

$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$zip = Join-Path $dist "git-html-preview-v$version.zip"

$stage = Join-Path $env:TEMP ('git-html-preview-pack-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $stage | Out-Null

try {
  foreach ($file in $files) {
    $destination = Join-Path $stage $file
    $parent = Split-Path -Parent $destination
    if (-not (Test-Path -LiteralPath $parent)) {
      New-Item -ItemType Directory -Force -Path $parent | Out-Null
    }
    Copy-Item -LiteralPath (Join-Path $root $file) -Destination $destination -Force
  }

  # Remove stale packages (including the current one) so Compress-Archive can overwrite
  Get-ChildItem -LiteralPath $dist -Filter 'git-html-preview-v*.zip' | ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Force
  }

  Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal

  $size = (Get-Item -LiteralPath $zip).Length
  Write-Host ('Package created: ' + $zip)
  Write-Host ('Size: ' + [math]::Round($size / 1KB, 1) + ' KB')
  Write-Host 'The ZIP root is the extension root (manifest.json at top level).'
}
finally {
  Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
}
