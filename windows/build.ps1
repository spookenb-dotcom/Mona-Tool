# Bygger Mona Tool-installeren på Windows (bruges af GitHub Actions, kan også køres lokalt).
# Kræver: Python 3.12, Inno Setup 6 (ISCC.exe) og internet til pip og ffmpeg.
#   pwsh windows\build.ps1
$ErrorActionPreference = 'Stop'
# Fejl vises som annotationer i GitHub (så de kan læses uden loggen)
trap { Write-Host "::error::build.ps1: $($_.Exception.Message) [linje $($_.InvocationInfo.ScriptLineNumber)]"; exit 1 }
function Run([string]$what, [scriptblock]$cmd) {
  Write-Host "== $what"
  $log = Join-Path $env:TEMP ("mona-" + [guid]::NewGuid() + ".log")
  & $cmd *>&1 | Tee-Object -FilePath $log | Out-Host
  if ($LASTEXITCODE -ne 0) {
    $tail = (Get-Content $log -Tail 12) -join '%0A'
    Write-Host "::error::$what fejlede (kode $LASTEXITCODE)%0A$tail"
    exit 1
  }
}
$root = Resolve-Path "$PSScriptRoot\.."
Set-Location $root
$version = (Get-Content windows\VERSION -Raw).Trim()
$build = Join-Path $root 'build'
New-Item -ItemType Directory -Force $build, (Join-Path $root 'dist') | Out-Null

Write-Host "== Mona Tool $version"

# 1. Python-pakker
Run 'pip install' { python -m pip install --upgrade pip; python -m pip install "pyinstaller>=6.10" "edge-tts>=7.0" }

# 2. ffmpeg + ffprobe (LGPL-build fra BtbN)
$ffdir = Join-Path $build 'ffmpeg'
if (-not (Test-Path "$ffdir\ffmpeg.exe")) {
  $zip = Join-Path $build 'ffmpeg.zip'
  $url = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl-shared.zip'
  Write-Host "Henter $url"
  Invoke-WebRequest $url -OutFile $zip
  Expand-Archive $zip -DestinationPath "$build\ffmpeg-x" -Force
  New-Item -ItemType Directory -Force $ffdir | Out-Null
  Get-ChildItem "$build\ffmpeg-x" -Recurse -Include ffmpeg.exe, ffprobe.exe, *.dll | Copy-Item -Destination $ffdir
  Get-ChildItem "$build\ffmpeg-x" -Recurse -Filter LICENSE.txt | Select-Object -First 1 | Copy-Item -Destination "$ffdir\LICENSE-ffmpeg.txt"
}
& "$ffdir\ffmpeg.exe" -hide_banner -encoders | Select-String 'libmp3lame|aac ' | ForEach-Object { Write-Host $_ }

# 3. Web-scanneren (filerne i repoets rod)
$web = Join-Path $build 'web'
Remove-Item $web -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $web | Out-Null
Get-ChildItem $root -File | Where-Object { $_.Extension -in '.html', '.js', '.css', '.json', '.webmanifest' } |
  Copy-Item -Destination $web
Copy-Item icons -Destination $web -Recurse
if (-not (Test-Path "$web\index.html")) { throw "Fandt ikke web-scanneren (index.html)" }

# 4. Programmet (PyInstaller, én mappe)
$sep = ';'
Run PyInstaller { python -m PyInstaller --noconfirm --clean --windowed --name MonaTool `
  --icon "$root\windows\mona-tool.ico" `
  --distpath "$build\dist" --workpath "$build\work" --specpath $build `
  --paths "$root\lydbog" `
  --collect-submodules mona_lydbog --collect-all edge_tts `
  --add-data "$web${sep}web" `
  --add-binary "$ffdir\ffmpeg.exe${sep}ffmpeg" --add-binary "$ffdir\ffprobe.exe${sep}ffmpeg" `
  --add-binary "$ffdir\*.dll${sep}ffmpeg" `
  --add-data "$ffdir\LICENSE-ffmpeg.txt${sep}ffmpeg" `
  "$root\windows\launcher\mona_tool_app.py" }
if (-not (Test-Path "$build\dist\MonaTool\MonaTool.exe")) { throw "PyInstaller lavede ingen MonaTool.exe" }

# 5. Installeren (Inno Setup)
$iscc = (Get-Command iscc -ErrorAction SilentlyContinue).Source
if (-not $iscc) { $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" }
Run "Inno Setup" { & $iscc "/DAppVersion=$version" "/DSourceDir=$build\dist\MonaTool" "/DOutDir=$root\dist" windows\installer\MonaTool.iss }
$exe = Get-Item "$root\dist\MonaTool-Setup-$version.exe"
Write-Host ("::notice::Bygget: {0} ({1:N1} MB)" -f $exe.FullName, ($exe.Length / 1MB))
