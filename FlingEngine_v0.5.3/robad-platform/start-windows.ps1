$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

# Load the same KEY=value configuration used by Termux and Ubuntu.
$envPath = Join-Path $PSScriptRoot 'aemarcos.env'
if (Test-Path $envPath) {
    Get-Content $envPath | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
            $separator = $line.IndexOf('=')
            $key = $line.Substring(0, $separator).Trim()
            $value = $line.Substring($separator + 1).Trim().Trim([char]34).Trim([char]39)
            if ($key -match '^[A-Za-z_][A-Za-z0-9_]*$') { [Environment]::SetEnvironmentVariable($key, $value, 'Process') }
        }
    }
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js no está instalado.' }
if (-not (Test-Path (Join-Path $PSScriptRoot 'node_modules'))) {
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar las dependencias.' }
}
npm run check
if ($LASTEXITCODE -ne 0) { throw 'Falló la comprobación de AEmarcos.' }

if (-not $env:PORT) { $env:PORT = '8080' }
if (-not $env:AEMARCOS_MAX_RSS_MB) { $env:AEMARCOS_MAX_RSS_MB = '953674' }
if (-not $env:AEMARCOS_MAX_HEAP_MB) { $env:AEMARCOS_MAX_HEAP_MB = '953674' }
if (-not $env:AEMARCOS_MEMORY_SAMPLES) { $env:AEMARCOS_MEMORY_SAMPLES = '3' }
$env:AEMARCOS_SUPERVISED = '1'
if (-not $env:AEMARCOS_MEMORY_CHECK_MS) { $env:AEMARCOS_MEMORY_CHECK_MS = '5000' }
# No artificial V8 heap cap: Node uses the runtime/host memory limit.

$restartWindow = [DateTimeOffset]::UtcNow
$restartCount = 0
$watchdogRestartUsed = $false
$healthyStreakStart = $null
$unresponsiveSeconds = 67
$healthyResetSeconds = 15
if ($env:AEMARCOS_UNRESPONSIVE_SECONDS) { $unresponsiveSeconds = [Math]::Max(10, [int]$env:AEMARCOS_UNRESPONSIVE_SECONDS) }
if ($env:AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS) { $healthyResetSeconds = [Math]::Max(5, [int]$env:AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS) }

function Test-AEmarcosHealth {
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:$($env:PORT)/healthz" -Method Get -TimeoutSec 2 -Headers @{ 'Cache-Control' = 'no-cache' }
        return ($health.ok -eq $true -and $health.shuttingDown -ne $true)
    } catch {
        return $false
    }
}

function Stop-AEmarcosHungProcess([System.Diagnostics.Process]$Process) {
    # Ask Node to handle SIGTERM and flush its indexes; force-kill only if it cannot.
    try { & node -e "try { process.kill($($Process.Id), 'SIGTERM'); } catch {}" 2>$null | Out-Null } catch {}
    for ($i = 0; $i -lt 10; $i++) {
        $Process.Refresh()
        if ($Process.HasExited) { return }
        Start-Sleep -Milliseconds 200
    }
    try { Stop-Process -Id $Process.Id -Force -ErrorAction SilentlyContinue } catch {}
    try { $Process.WaitForExit(3000) | Out-Null } catch {}
}

while ($true) {
    Write-Host "Iniciando Robad 2014 v1.9.103 en Windows, puerto $($env:PORT)..." -ForegroundColor Cyan
    $serverProcess = Start-Process -FilePath 'node' -ArgumentList @('server.js') -WorkingDirectory $PSScriptRoot -NoNewWindow -PassThru
    $lastHealthy = [DateTimeOffset]::UtcNow
    $healthyStreakStart = $null
    $watchdogAction = 0

    while ($true) {
        $serverProcess.Refresh()
        if ($serverProcess.HasExited) { break }

        if (Test-AEmarcosHealth) {
            $lastHealthy = [DateTimeOffset]::UtcNow
            if ($watchdogRestartUsed) {
                if ($null -eq $healthyStreakStart) { $healthyStreakStart = [DateTimeOffset]::UtcNow }
                elseif (([DateTimeOffset]::UtcNow - $healthyStreakStart).TotalSeconds -ge $healthyResetSeconds) {
                    $watchdogRestartUsed = $false
                    $healthyStreakStart = $null
                    Write-Host 'El servidor permaneció sano; se restablece la recuperación futura.' -ForegroundColor Green
                }
            }
        } else {
            $healthyStreakStart = $null
            if (([DateTimeOffset]::UtcNow - $lastHealthy).TotalSeconds -ge $unresponsiveSeconds) {
                if (-not $watchdogRestartUsed) {
                    $watchdogRestartUsed = $true
                    $watchdogAction = 1
                    Write-Warning "Sin respuesta durante $unresponsiveSeconds segundos. Se intentará un único reinicio de recuperación."
                    Stop-AEmarcosHungProcess $serverProcess
                } else {
                    $watchdogAction = 2
                    Write-Error "AEmarcos sigue sin responder $unresponsiveSeconds segundos después del reinicio. Se cierra y no se reiniciará automáticamente."
                    Stop-AEmarcosHungProcess $serverProcess
                }
                break
            }
        }
        Start-Sleep -Seconds 2
    }

    $serverProcess.Refresh()
    $exitCode = if ($serverProcess.HasExited) { $serverProcess.ExitCode } else { 1 }
    if ($watchdogAction -eq 2) { break }

    # Memory shutdown and fatal V8/OS exits require manual inspection.
    if ($exitCode -in @(75, 134, 137)) {
        Write-Warning "AEmarcos terminó por cierre preventivo/fallo fatal (código $exitCode). No se reiniciará automáticamente."
        break
    }

    $now = [DateTimeOffset]::UtcNow
    if (($now - $restartWindow).TotalSeconds -gt 300) { $restartWindow = $now; $restartCount = 0 }
    $restartCount++
    if ($restartCount -gt 3) { Write-Warning 'Límite de 3 reinicios en 5 minutos alcanzado.'; break }
    if ($watchdogAction -eq 1) {
        Write-Host 'Iniciando la única recuperación automática...' -ForegroundColor Yellow
    } else {
        Write-Host "El proceso terminó con código $exitCode. Reinicio controlado $restartCount/3..." -ForegroundColor Yellow
    }
    Start-Sleep -Seconds 2
}
