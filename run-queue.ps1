[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$PromptDir = ".\prompts"
$LogDir    = ".\logs"
$DoneFile  = ".\.queue-done.log"

if (!(Test-Path $PromptDir)) {
    Write-Host "Khong tim thay thu muc prompts\." -ForegroundColor Red
    exit 1
}

if (!(Test-Path $LogDir))   { New-Item -ItemType Directory -Path $LogDir | Out-Null }
if (!(Test-Path $DoneFile)) { New-Item -ItemType File -Path $DoneFile | Out-Null }

$DoneList = Get-Content $DoneFile -Encoding UTF8 | Where-Object { $_.Trim() -ne "" }
$Prompts  = Get-ChildItem -Path $PromptDir -Filter "*.md" | Sort-Object Name

Write-Host "=== BAT DAU QUEUE B00 ARENA ($($Prompts.Count) prompts) ===" -ForegroundColor Cyan

foreach ($file in $Prompts) {
    if ($DoneList -contains $file.Name) {
        Write-Host "[SKIP] Da hoan thanh truoc do: $($file.Name)" -ForegroundColor DarkGray
        continue
    }

    Write-Host "`n[RUN] Dang chay: $($file.Name) ($(Get-Date -Format 'HH:mm:ss'))" -ForegroundColor Yellow
    $promptText = Get-Content -Path $file.FullName -Raw -Encoding UTF8
    $logPath    = Join-Path $LogDir "$($file.BaseName)-$(Get-Date -Format 'yyyyMMdd-HHmmss').log"

    $promptText | claude -p --dangerously-skip-permissions 2>&1 | Tee-Object -FilePath $logPath
    $exitCode = $LASTEXITCODE

    $logContent = Get-Content -Path $logPath -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
    if ($exitCode -ne 0 -or $logContent -match "rate limit|limit reached|overloaded|429") {
        Write-Host "`n[STOP] Dung tai $($file.Name) (ExitCode: $exitCode)." -ForegroundColor Red
        Write-Host "Xem chi tiet tai: $logPath" -ForegroundColor DarkYellow
        Write-Host "Khi het limit, chay lai: .\run-queue.ps1" -ForegroundColor Green
        exit 1
    }

    Add-Content -Path $DoneFile -Value $file.Name -Encoding UTF8
    Write-Host "[DONE] Hoan thanh: $($file.Name)" -ForegroundColor Green
    Start-Sleep -Seconds 5
}

Write-Host "`n=== HOAN THANH TOAN BO QUEUE! ===" -ForegroundColor Cyan
