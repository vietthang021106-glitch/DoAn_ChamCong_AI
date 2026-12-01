param(
    [ValidateSet('finetuned','original')]
    [string]$ModelProfile = 'finetuned',
    [switch]$EnableTestDbWrites
)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$Runtime = Join-Path $Root 'runtime'
$Logs = Join-Path $Runtime 'logs'
$EnvFile = Join-Path $Root '.env'
$ProfileFile = Join-Path $Root 'models\model_profiles.json'
if (-not (Test-Path -LiteralPath $EnvFile)) { throw 'Clone .env is missing. Use the clone-local setup described in reports/FINETUNED_INTEGRATION.md.' }
if (-not (Test-Path -LiteralPath $ProfileFile)) { throw 'Model profile manifest is missing.' }
New-Item -ItemType Directory -Force -Path $Logs | Out-Null
foreach ($line in [IO.File]::ReadAllLines($EnvFile)) {
    $text = $line.Trim()
    if ($text -eq '' -or $text.StartsWith('#')) { continue }
    $i = $text.IndexOf('=')
    if ($i -lt 1) { continue }
    $name = $text.Substring(0, $i).Trim()
    $value = $text.Substring($i + 1).Trim()
    if ($name -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') { continue }
    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
}
$manifest = Get-Content -LiteralPath $ProfileFile -Raw | ConvertFrom-Json
if (-not $manifest.profiles.$ModelProfile) { throw "Profile '$ModelProfile' is missing from model_profiles.json." }
$selectedProfile = $manifest.profiles.$ModelProfile
$modelPath = Join-Path $Root $selectedProfile.recognition_onnx
if (-not (Test-Path -LiteralPath $modelPath)) { throw "Model file is missing: $modelPath" }
$actualHash = (Get-FileHash -LiteralPath $modelPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualHash -ne $selectedProfile.sha256.ToLowerInvariant()) { throw "Selected model SHA-256 mismatch for profile '$ModelProfile'." }
if ($env:MARIADB_HOST -ne '127.0.0.1' -or $env:MARIADB_PORT -ne '3311' -or $env:MARIADB_USER -ne 'pbl4_clone_app') {
    throw 'Refusing to start: clone DB must use 127.0.0.1:3311 and the restricted pbl4_clone_app account.'
}
if ($selectedProfile.gallery_database -notin @('pbl4_arcface_finetuned_test','pbl4_buffalo_original_test','pbl4_arcface_finetuned_test_20261201','pbl4_buffalo_original_test_20261201')) {
    throw 'Refusing to start: model profile points outside the clone database allowlist.'
}
$env:CLONE_TEST_DB_WRITES_ENABLED = if ($EnableTestDbWrites) { '1' } else { '0' }
$env:APP_ENV = 'testing'
$env:FACE_MODEL = $ModelProfile
$env:FACE_RECOGNITION_THRESHOLD = [string]$selectedProfile.threshold_reference
$env:MARIADB_DATABASE = $selectedProfile.gallery_database
$env:KIOSK_ATTENDANCE_WRITES_ENABLED = '0'
$env:AI1_BASE_URL = 'http://127.0.0.1:5101'
$env:AI1_SERVICE_URL = 'http://127.0.0.1:5101'
$env:PHP_EMPLOYEE_URL = 'http://127.0.0.1:8081/?action=index'
$env:PHP_FACE_GALLERY_URL = 'http://127.0.0.1:8081/?action=internal_face_gallery'
$env:CAMERA_FRAME_URL = 'http://127.0.0.1:5100/internal/camera/frame'
$env:FLASK_CAMERA_FRAME_URL = 'http://127.0.0.1:5100/internal/camera/frame'
$env:CAMERA_SERVICE_PORT = '5100'
$env:AI1_PORT = '5101'
$env:SQLSERVER_DATABASE = 'DoAn_ChamCong_AI_Finetuned_Test'
$env:PYTHON_EXECUTABLE = Join-Path $Root '.venv\Scripts\python.exe'
$mysql = 'C:\xampp\mysql\bin\mysql.exe'
$mysqld = 'C:\xampp\mysql\bin\mysqld.exe'
$mysqlIni = Join-Path $Runtime 'mariadb\my.ini'
$mysqlSecret = Join-Path $Runtime 'mariadb\root.secret'
if (-not (Test-Path -LiteralPath $mysqlSecret)) { throw 'Clone-local MariaDB root secret is missing.' }
$env:MYSQL_PWD = [IO.File]::ReadAllText($mysqlSecret).Trim()
function Test-Listener([int]$Port) {
    return @((Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)).Count -gt 0
}
function Test-CloneDatabase {
    $value = & $mysql --protocol=tcp --host=127.0.0.1 --port=3311 --user=root --connect-timeout=3 --batch --skip-column-names -e 'SELECT @@port, @@datadir' 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $value) { return $false }
    $parts = ([string]$value).Trim().Split("`t")
    if ($parts.Count -lt 2 -or $parts[0] -ne '3311') { return $false }
    $dataPath = [regex]::Replace($parts[1].Replace('/', '\'), '\\{2,}', '\').TrimEnd('\')
    $expected = (Join-Path $Runtime 'mariadb\database').TrimEnd('\')
    return $dataPath.Equals($expected, [StringComparison]::OrdinalIgnoreCase)
}
if (-not (Test-CloneDatabase)) {
    if (Test-Listener 3311) { throw 'Port 3311 is occupied by a database that is not the clone datadir; refusing to connect or alter it.' }
    if (-not (Test-Path -LiteralPath $mysqlIni)) { throw 'Clone MariaDB configuration is missing.' }
    $dbOut = Join-Path $Logs 'mariadb.stdout.log'
    $dbErr = Join-Path $Logs 'mariadb.stderr.log'
    $dbArguments = '--defaults-file="' + $mysqlIni + '" --console'
    Start-Process -FilePath $mysqld -ArgumentList $dbArguments -WorkingDirectory 'C:\xampp\mysql\bin' -WindowStyle Hidden -RedirectStandardOutput $dbOut -RedirectStandardError $dbErr | Out-Null
    $ready = $false
    for ($i=0; $i -lt 30; $i++) { Start-Sleep -Seconds 1; if (Test-CloneDatabase) { $ready=$true; break } }
    if (-not $ready) { throw 'Clone MariaDB did not become ready. Inspect runtime/logs/mariadb.*.log.' }
}
$tables = & $mysql --protocol=tcp --host=127.0.0.1 --port=3311 --user=root --batch --skip-column-names -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$($selectedProfile.gallery_database)'" 2>$null
Remove-Item Env:\MYSQL_PWD -ErrorAction SilentlyContinue
if ($LASTEXITCODE -ne 0 -or [int]$tables -lt 10) { throw "Clone schema is incomplete in $($selectedProfile.gallery_database)." }
$listenPorts = @(8081,5100,5101)
foreach ($port in $listenPorts) { if (Test-Listener $port) { throw "Port $port is already in use. Stop only the previous clone session before restarting." } }
$php = 'C:\xampp\php\php.exe'
$python = Join-Path $Root '.venv\Scripts\python.exe'
if (-not (Test-Path $php)) { throw 'XAMPP PHP executable is missing.' }
if (-not (Test-Path $python)) { throw 'Clone Python environment is missing.' }
$processes = @()
$phpOut=Join-Path $Logs 'php.stdout.log'; $phpErr=Join-Path $Logs 'php.stderr.log'
$phpArg='-S 127.0.0.1:8081 -t "'+$Root+'"'
$phpProcess=Start-Process -FilePath $php -ArgumentList $phpArg -WorkingDirectory $Root -WindowStyle Hidden -PassThru -RedirectStandardOutput $phpOut -RedirectStandardError $phpErr
$processes += [pscustomobject]@{Name='php';Pid=$phpProcess.Id;Path=$php;Port=8081;Started=$phpProcess.StartTime.ToString('o')}
for ($i=0; $i -lt 15 -and -not (Test-Listener 8081); $i++) { Start-Sleep -Seconds 1 }
if (-not (Test-Listener 8081)) { throw 'Clone PHP did not bind to 127.0.0.1:8081.' }
$web = Invoke-WebRequest -Uri 'http://127.0.0.1:8081/?action=login' -UseBasicParsing -TimeoutSec 10
if ($web.StatusCode -ne 200 -or $web.Content -notmatch 'login-username') { throw 'Clone PHP login page health check failed.' }
Remove-Item Env:\MARIADB_PASSWORD -ErrorAction SilentlyContinue
Remove-Item Env:\MARIADB_USER -ErrorAction SilentlyContinue
Remove-Item Env:\MARIADB_HOST -ErrorAction SilentlyContinue
Remove-Item Env:\MARIADB_PORT -ErrorAction SilentlyContinue
Remove-Item Env:\MARIADB_DATABASE -ErrorAction SilentlyContinue
Remove-Item Env:\MYSQL_PWD -ErrorAction SilentlyContinue
$camOut=Join-Path $Logs 'camera.stdout.log'; $camErr=Join-Path $Logs 'camera.stderr.log'
$cameraScript = Join-Path $Root 'app.py'
$camProcess=Start-Process -FilePath $python -ArgumentList ('"' + $cameraScript + '"') -WorkingDirectory $Root -WindowStyle Hidden -PassThru -RedirectStandardOutput $camOut -RedirectStandardError $camErr
$processes += [pscustomobject]@{Name='camera-api';Pid=$camProcess.Id;Path=$python;Port=5100;Started=$camProcess.StartTime.ToString('o')}
$aiOut=Join-Path $Logs 'ai1.stdout.log'; $aiErr=Join-Path $Logs 'ai1.stderr.log'
$aiScript = Join-Path $Root 'ai_service.py'
$aiProcess=Start-Process -FilePath $python -ArgumentList ('"' + $aiScript + '"') -WorkingDirectory $Root -WindowStyle Hidden -PassThru -RedirectStandardOutput $aiOut -RedirectStandardError $aiErr
$processes += [pscustomobject]@{Name='ai1';Pid=$aiProcess.Id;Path=$python;Port=5101;Started=$aiProcess.StartTime.ToString('o')}
$health=$null
for ($i=0; $i -lt 90; $i++) {
    Start-Sleep -Seconds 1
    try { $health=Invoke-RestMethod -Uri 'http://127.0.0.1:5101/health' -TimeoutSec 3 } catch { continue }
    if ($health.model_ready -and $health.gallery_ready) { break }
}
if (-not $health -or -not $health.model_ready -or -not $health.gallery_ready) { throw 'AI1 model/gallery readiness failed. Inspect runtime/logs/ai1.*.log.' }
if ($health.model -ne "buffalo_l_$ModelProfile" -or $health.model_sha256 -ne $selectedProfile.sha256 -or $health.embedding_dimensions -ne 512) { throw 'AI1 health returned an unexpected model profile, hash, or embedding size.' }
if (-not (Test-Listener 5100)) { throw 'Clone camera relay API did not bind to 127.0.0.1:5100.' }
$manifest = [pscustomobject]@{Root=$Root;ModelProfile=$ModelProfile;Database=$selectedProfile.gallery_database;AttendanceWritesEnabled=$false;Processes=$processes}
[IO.File]::WriteAllText((Join-Path $Runtime 'clone_services.json'),($manifest|ConvertTo-Json -Depth 5),(New-Object Text.UTF8Encoding($false)))
Remove-Item Env:\MYSQL_PWD -ErrorAction SilentlyContinue
Write-Output "CLONE_READY profile=$ModelProfile db=$($selectedProfile.gallery_database) web=http://127.0.0.1:8081 ai=http://127.0.0.1:5101 camera_api=http://127.0.0.1:5100 attendance_writes=disabled"
