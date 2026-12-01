[CmdletBinding()]
param(
    [switch]$StopDatabase,
    [switch]$ValidateOnly
)
$ErrorActionPreference='Stop'
$Root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$Runtime=Join-Path $Root 'runtime'
$StatePath=Join-Path $Runtime 'clone_services.json'
$validated=@()
if(Test-Path -LiteralPath $StatePath){
    $state=Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    if((Resolve-Path -LiteralPath $state.Root).Path -ne $Root){throw 'Service state root mismatch; refusing to stop processes.'}
    foreach($item in @($state.Processes)){
        $proc=Get-Process -Id ([int]$item.Pid) -ErrorAction SilentlyContinue
        $listeners=@(Get-NetTCPConnection -State Listen -LocalPort ([int]$item.Port) -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -eq '127.0.0.1' })
        if(-not $proc){
            if($listeners.Count -gt 0){throw "Recorded process for $($item.Name) is missing while port $($item.Port) is still occupied; refusing to stop an unknown owner."}
            if($ValidateOnly){throw "Recorded clone process is missing: $($item.Name) PID $($item.Pid)."}
            Write-Output "ALREADY_STOPPED $($item.Name)"
            continue
        }
        $recordedStart=[DateTimeOffset]::Parse([string]$item.Started).LocalDateTime
        if([Math]::Abs(($proc.StartTime-$recordedStart).TotalSeconds)-gt 5){throw "PID $($item.Pid) was reused; refusing to stop it."}
        $processInfo=Get-CimInstance Win32_Process -Filter "ProcessId=$([int]$item.Pid)"
        if(-not $processInfo){throw "Could not verify command line for PID $($item.Pid); refusing to stop it."}
        $commandLine=[string]$processInfo.CommandLine
        $processIdsToStop=@([int]$item.Pid)
        if($item.Name -eq 'php'){
            if($proc.Path -ne 'C:\xampp\php\php.exe' -or $commandLine -notmatch [regex]::Escape('-S 127.0.0.1:8081') -or $commandLine -notmatch [regex]::Escape($Root)){
                throw 'PHP PID does not match the clone web command.'
            }
            if(@($listeners | Where-Object { $_.OwningProcess -eq [int]$item.Pid }).Count -ne 1){throw 'PHP listener does not belong to its recorded clone PID.'}
        }elseif($item.Name -in @('ai1','camera-api')){
            $targetScript=if($item.Name -eq 'ai1'){Join-Path $Root 'ai_service.py'}else{Join-Path $Root 'app.py'}
            $scriptName=[IO.Path]::GetFileName($targetScript)
            $scriptArgument=[regex]::Escape($scriptName)
            $hasScriptArgument=($commandLine.Contains($targetScript) -or [regex]::IsMatch($commandLine,'(?:^|\s)"?'+$scriptArgument+'"?(\s|$)'))
            if($proc.ProcessName -notmatch '^python' -or $proc.Path -ne (Join-Path $Root '.venv\Scripts\python.exe') -or -not $hasScriptArgument){
                throw "Python parent PID does not match the expected clone executable/script for $($item.Name)."
            }
            $owners=@($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
            if($owners.Count -ne 1){throw "Expected exactly one loopback listener owner for clone service $($item.Name)."}
            if([int]$owners[0] -ne [int]$item.Pid){
                $childId=[int]$owners[0]
                $child=Get-CimInstance Win32_Process -Filter "ProcessId=$childId"
                $childProc=Get-Process -Id $childId -ErrorAction SilentlyContinue
                if(-not $child -or -not $childProc){throw "Could not inspect listener child for clone service $($item.Name)."}
                if([int]$child.ParentProcessId -ne [int]$item.Pid -or $childProc.ProcessName -notmatch '^python' -or [IO.Path]::GetFileName([string]$child.ExecutablePath) -notmatch '^python\.exe$'){
                    throw "Listener PID $childId is not a verified Python child of the recorded clone service."
                }
                $childCommand=[string]$child.CommandLine
                if(-not ($childCommand.Contains($targetScript) -or [regex]::IsMatch($childCommand,'(?:^|\s)"?'+$scriptArgument+'"?(\s|$)'))){
                    throw "Listener child command does not target the expected clone script for $($item.Name)."
                }
                if([Math]::Abs(($childProc.StartTime-$recordedStart).TotalSeconds)-gt 10){throw "Listener child PID $childId start time does not match the clone service record."}
                $processIdsToStop=@($childId,[int]$item.Pid)
            }elseif(@($listeners | Where-Object { $_.OwningProcess -eq [int]$item.Pid }).Count -ne 1){
                throw "Python listener does not match the recorded clone PID for $($item.Name)."
            }
        }else{
            throw "Unknown process type '$($item.Name)'; refusing to stop it."
        }
        foreach($processId in $processIdsToStop){
            $rank=if($processId -eq [int]$item.Pid){1}else{0}
            $validated += [pscustomobject]@{Name=$item.Name;Pid=$processId;Port=[int]$item.Port;Rank=$rank}
        }
    }
    if($ValidateOnly){
        foreach($entry in $validated){Write-Output "VALIDATED $($entry.Name) pid=$($entry.Pid) port=$($entry.Port)"}
        Write-Output 'VALIDATE_ONLY: service manifest retained.'
    }else{
        foreach($entry in ($validated | Sort-Object Rank)){
            $proc=Get-Process -Id $entry.Pid -ErrorAction SilentlyContinue
            if($proc){Stop-Process -Id $entry.Pid -ErrorAction Stop;Write-Output "STOPPED $($entry.Name) pid=$($entry.Pid)"}
        }
        Remove-Item -LiteralPath $StatePath -Force
    }
}else{Write-Output 'No clone service PID manifest found.'}
if($StopDatabase){
    $mysql='C:\xampp\mysql\bin\mysql.exe'
    $admin='C:\xampp\mysql\bin\mysqladmin.exe'
    $secret=Join-Path $Runtime 'mariadb\root.secret'
    $datadir=(Join-Path $Runtime 'mariadb\database').TrimEnd('\')
    if(-not(Test-Path -LiteralPath $secret)){throw 'Clone MariaDB root credential is missing.'}
    $env:MYSQL_PWD=[IO.File]::ReadAllText($secret).Trim()
    try{
        $query=& $mysql --protocol=tcp --host=127.0.0.1 --port=3311 --user=root --batch --skip-column-names -e 'SELECT @@datadir, @@port' 2>$null
        if($LASTEXITCODE -eq 0){
            $parts=([string]$query).Trim().Split([char]9)
            $actual=[regex]::Replace($parts[0].Replace('/','\'), '\\{2,}', '\').TrimEnd('\')
            if($actual -ne $datadir -or $parts[1] -ne '3311'){throw 'Active MariaDB does not match clone datadir/port; refusing shutdown.'}
            if($ValidateOnly){Write-Output 'VALIDATED clone MariaDB datadir and port; not stopped.'}
            else{
                & $admin --protocol=tcp --host=127.0.0.1 --port=3311 --user=root shutdown 2>$null
                if($LASTEXITCODE -ne 0){throw 'Clone MariaDB shutdown failed.'}
                Write-Output 'STOPPED clone MariaDB'
            }
        }else{Write-Output 'Clone MariaDB was not listening.'}
    }finally{Remove-Item Env:\MYSQL_PWD -ErrorAction SilentlyContinue}
}