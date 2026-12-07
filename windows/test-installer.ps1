# Røgtest af den færdige installer på en ren Windows-maskine (GitHub Actions).
# Installerer, starter appen, laver en rigtig lydbog af en prøve-EPUB og afinstallerer.
param([string]$Installer)
$ErrorActionPreference = 'Stop'
trap { Write-Host "::error::test: $($_.Exception.Message) [linje $($_.InvocationInfo.ScriptLineNumber)]"; exit 1 }
$root = Resolve-Path "$PSScriptRoot\.."
$tmp = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
function Note($m) { Write-Host "::notice::$m" }
function Fail($m) { Write-Host "::error::$m"; throw $m }
if (-not $Installer) { $Installer = (Get-ChildItem "$root\dist\MonaTool-Setup-*.exe" | Select-Object -First 1).FullName }
Note ("Installer: {0} ({1:N1} MB)" -f (Split-Path $Installer -Leaf), ((Get-Item $Installer).Length / 1MB))

# 1. Installer stille for den aktuelle bruger
$p = Start-Process $Installer -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER', '/TASKS=desktopicon', "/LOG=$tmp\install.log" -Wait -PassThru
if ($p.ExitCode -ne 0) { Get-Content "$tmp\install.log" -Tail 30; Fail "Installer sluttede med kode $($p.ExitCode)" }
$dir = "$env:LOCALAPPDATA\Programs\Mona Tool"
$app = "$dir\MonaTool.exe"
if (-not (Test-Path $app)) { Fail "MonaTool.exe blev ikke installeret i $dir" }
$lnk = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Mona Tool\Mona Tool.lnk"
$desk = [Environment]::GetFolderPath('Desktop') + '\Mona Tool.lnk'
Note ("Installeret: {0:N0} MB i {1}. Start-menu-genvej: {2}. Skrivebord: {3}" -f `
  ((Get-ChildItem $dir -Recurse | Measure-Object Length -Sum).Sum / 1MB), $dir, (Test-Path $lnk), (Test-Path $desk))
if (-not (Test-Path $lnk)) { Fail "Genvej i Start-menuen mangler" }

# 2. Start appen uden vindue og tjek serveren
$out = "$tmp\lydboeger"
$srv = Start-Process $app -ArgumentList '--ingen-browser', '--mappe', $out -PassThru
$status = $null
foreach ($i in 1..60) {
  try { $status = Invoke-RestMethod http://127.0.0.1:8765/api/status -TimeoutSec 2; break } catch { Start-Sleep 1 }
}
if (-not $status) { Get-Content "$env:LOCALAPPDATA\Mona Tool\mona-tool.log" -ErrorAction SilentlyContinue; Fail "Serveren svarede ikke" }
Note "Server svarer: version $($status.version), ffmpeg=$($status.ffmpeg), mappe=$($status.mappe)"
if (-not $status.ffmpeg) { Fail "Den medfølgende ffmpeg blev ikke fundet" }
$page = Invoke-WebRequest http://127.0.0.1:8765/ -UseBasicParsing
if ($page.Content -notmatch 'Mona Tool') { Fail "Scanneren blev ikke serveret på /" }
Note "Scanneren serveres på http://localhost:8765/ ($($page.Content.Length) tegn)"

# 3. Lav en lydbog af prøvebogen (rigtig dansk stemme; bip-motor hvis nettet til Microsoft svigter)
$epub = "$tmp\proeve.epub"
python "$root\lydbog\tests\make_sample.py" $epub
function Run-Job($motor) {
  $r = Invoke-RestMethod -Method Post -InFile $epub -ContentType 'application/epub+zip' `
    -Uri "http://127.0.0.1:8765/api/lydbog?motor=$motor&kapitler=1-2&navn=Testbog-$motor"
  $deadline = (Get-Date).AddMinutes(6)
  do { Start-Sleep 2; $j = Invoke-RestMethod "http://127.0.0.1:8765/api/job/$($r.id)" } `
    while ($j.tilstand -in 'venter', 'kører' -and (Get-Date) -lt $deadline)
  return $j
}
$job = Run-Job 'edge'
if ($job.tilstand -ne 'færdig') {
  Write-Host "::warning::Edge-stemmen fejlede ($($job.besked)). Prøver bip-motoren for at teste resten."
  $job = Run-Job 'tone'
}
if ($job.tilstand -ne 'færdig') { Get-Content "$env:LOCALAPPDATA\Mona Tool\mona-tool.log" -Tail 40; Fail "Lydbog fejlede: $($job.besked)" }
foreach ($f in $job.filer) { Note ("Lydbog-fil: {0} ({1:N0} KB)" -f $f.navn, ($f.bytes / 1KB)) }
if (-not ($job.filer | Where-Object { $_.navn -like '*.m4b' -and $_.bytes -gt 10000 })) { Fail "Ingen M4B" }
$dl = "$tmp\hentet.m4b"
Invoke-WebRequest "http://127.0.0.1:8765/api/job/$($job.id)/fil/0" -OutFile $dl -UseBasicParsing
$dur = & "$dir\_internal\ffmpeg\ffprobe.exe" -v error -show_entries format=duration -of csv=p=0 $dl
Note "Lydbogen kan hentes fra appen og varer $([math]::Round([double]$dur,1)) sekunder ($($job.besked))"
Stop-Process -Id $srv.Id -Force

# 4. Normal start: app-vindue i Edge, og appen stopper når vinduet lukkes
try {
  $gui = Start-Process $app -PassThru
  $ok = $false
  foreach ($i in 1..30) { try { Invoke-RestMethod http://127.0.0.1:8765/api/status -TimeoutSec 2 | Out-Null; $ok = $true; break } catch { Start-Sleep 1 } }
  Start-Sleep 5
  $edge = Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*edge-profil*' }
  Note "Normal start: server=$ok, Edge-app-vindue processer=$(@($edge).Count)"
  $edge | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  if ($gui.WaitForExit(20000)) { Note "Appen stoppede selv, da vinduet blev lukket" }
  else { Write-Host "::warning::Appen kørte stadig 20 s efter vinduet blev lukket"; Stop-Process -Id $gui.Id -Force }
} catch { Write-Host "::warning::Test af app-vinduet kunne ikke gennemføres: $_" }

# 5. Afinstaller
Start-Sleep 2
$p = Start-Process "$dir\unins000.exe" -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait -PassThru
Start-Sleep 3
if (Test-Path $app) { Fail "MonaTool.exe findes stadig efter afinstallering" }
Note "Afinstalleret (kode $($p.ExitCode)). Lydbøger bevaret: $(Test-Path $out)"
