<#
.SYNOPSIS
  kiro-backlog-todo セットアップ（依存導入 / バックログ置き場作成 / 設定生成 / ステアリング配置 / 起動）。

.DESCRIPTION
  このスクリプトが置かれたフォルダ（Power dir）を基準に、以下を冪等に行う:
    1. Node.js の存在確認
    2. backlog-dashboard の依存導入（npm install）
    3. バックログ置き場（既定 ~/.kiro/backlog）の作成と雛形配置
    4. config.example.json から config.json を生成（kiro CLI のパスを自動検出）
    5. ステアリング backlog-hub-rules.md を ~/.kiro/steering へ配置
    6. UTF-8 API ヘルパーを ~/.kiro/config へ配置
    7. （-Autostart 指定時）Windows スタートアップへ自動起動を登録
    8. ダッシュボードを起動して /api/health で生存確認

  既存ファイルは勝手に上書きしない。すでにあるものはスキップし、
  -Force を付けたときだけ .bak を取ってから置き換える。

  -Uninstall を付けると、常駐停止＋自動起動解除＋配置物の撤去を行う。
  ★ バックログ本体（~/.kiro/backlog 配下のmd）は絶対に削除しない。

.PARAMETER Uninstall
  アンインストールを実行する。

.PARAMETER Force
  既存の config.json / ステアリング / ヘルパーを .bak 退避のうえ上書きする。
  -Uninstall と併用すると node_modules も削除する。

.PARAMETER Autostart
  Windows のスタートアップに自動起動ショートカットを登録する。

.PARAMETER NoStart
  セットアップ後にダッシュボードを起動しない。

.PARAMETER BacklogDir
  バックログmdの置き場。既定 "$env:USERPROFILE\.kiro\backlog"。
  ★ 動作確認用に一時ディレクトリを指定すれば、本番のバックログに一切触れずに検証できる。

.PARAMETER SteeringDir
  ステアリングの配置先。既定 "$env:USERPROFILE\.kiro\steering"。

.PARAMETER ConfigDir
  PowerShellヘルパーの配置先。既定 "$env:USERPROFILE\.kiro\config"。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File setup.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File setup.ps1 -Autostart

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File setup.ps1 -Uninstall

.EXAMPLE
  # 本番環境に触らずに動作確認する
  powershell -ExecutionPolicy Bypass -File setup.ps1 -BacklogDir "$env:TEMP\bl-test" -SteeringDir "$env:TEMP\st-test" -ConfigDir "$env:TEMP\cf-test" -NoStart
#>
[CmdletBinding()]
param(
    [switch]$Uninstall,
    [switch]$Force,
    [switch]$Autostart,
    [switch]$NoStart,
    [string]$BacklogDir  = "$env:USERPROFILE\.kiro\backlog",
    [string]$SteeringDir = "$env:USERPROFILE\.kiro\steering",
    [string]$ConfigDir   = "$env:USERPROFILE\.kiro\config"
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# ============================================================
# パス定義
# ============================================================
$PowerDir     = $PSScriptRoot
$DashboardDir = Join-Path $PowerDir "backlog-dashboard"
$ConfigFile   = Join-Path $DashboardDir "config.json"
$ExampleFile  = Join-Path $DashboardDir "config.example.json"
$TemplateDir  = Join-Path $PowerDir "templates"
$SteeringSrc  = Join-Path $PowerDir "steering\backlog-hub-rules.md"
$HelperSrc    = Join-Path $PowerDir "scripts\Invoke-Utf8RestMethod.ps1"
$LauncherVbs  = Join-Path $PowerDir "start-dashboard.vbs"
$StartupDir   = [Environment]::GetFolderPath("Startup")
$ShortcutPath = Join-Path $StartupDir "kiro-backlog-dashboard.lnk"

$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"

# ============================================================
# ログ出力ヘルパー
# ============================================================
function Write-Step  { param([string]$m) Write-Host ""; Write-Host "==> $m" -ForegroundColor Cyan }
function Write-Ok    { param([string]$m) Write-Host "    [OK]   $m" -ForegroundColor Green }
function Write-Skip  { param([string]$m) Write-Host "    [SKIP] $m" -ForegroundColor DarkGray }
function Write-Warn2 { param([string]$m) Write-Host "    [WARN] $m" -ForegroundColor Yellow }
function Write-Err2  { param([string]$m) Write-Host "    [NG]   $m" -ForegroundColor Red }

# ============================================================
# 共通ユーティリティ
# ============================================================

# UTF-8(BOMなし)でテキストを書き出す
function Write-Utf8File {
    param([string]$Path, [string]$Content)
    $enc = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Content, $enc)
}

# 既存ファイルを .bak-<timestamp> へ退避する
function Backup-File {
    param([string]$Path)
    if (Test-Path -LiteralPath $Path) {
        $bak = "$Path.bak-$Stamp"
        Copy-Item -LiteralPath $Path -Destination $bak -Force
        Write-Ok "バックアップ: $bak"
        return $bak
    }
    return $null
}

# config.json（無ければ example）から port を読む
function Get-DashboardPort {
    foreach ($f in @($ConfigFile, $ExampleFile)) {
        if (Test-Path -LiteralPath $f) {
            try {
                $c = Get-Content -LiteralPath $f -Raw -Encoding UTF8 | ConvertFrom-Json
                if ($c.port) { return [int]$c.port }
            } catch { }
        }
    }
    return 3333
}

# /api/health を叩いて生存確認する
function Test-DashboardHealth {
    param([int]$Port)
    try {
        $r = Invoke-WebRequest -Uri "http://localhost:$Port/api/health" -UseBasicParsing -TimeoutSec 3
        return ($r.StatusCode -eq 200)
    } catch {
        return $false
    }
}

# 指定ポートを LISTEN している node.exe の PID を返す
function Get-DashboardPid {
    param([int]$Port)
    $pids = @()
    try {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop
        foreach ($c in $conns) { $pids += $c.OwningProcess }
    } catch {
        # Get-NetTCPConnection が使えない環境は netstat にフォールバック
        $lines = netstat -ano | Select-String ":$Port\s" | Select-String "LISTENING"
        foreach ($l in $lines) {
            $parts = ($l.ToString() -split '\s+') | Where-Object { $_ -ne '' }
            if ($parts.Length -ge 5) { $pids += [int]$parts[-1] }
        }
    }
    $result = @()
    foreach ($procId in ($pids | Sort-Object -Unique)) {
        try {
            $p = Get-Process -Id $procId -ErrorAction Stop
            # 誤爆防止: node.exe 以外は落とさない
            if ($p.ProcessName -eq 'node') { $result += $procId }
        } catch { }
    }
    return $result
}

# ============================================================
# アンインストール
# ============================================================
function Invoke-Uninstall {
    Write-Host ""
    Write-Host "=== kiro-backlog-todo アンインストール ===" -ForegroundColor Magenta

    $port = Get-DashboardPort

    # --- 1. ダッシュボード停止 ---
    Write-Step "ダッシュボードを停止する（ポート $port）"
    $procIds = Get-DashboardPid -Port $port
    if ($procIds.Count -eq 0) {
        Write-Skip "起動していない"
    } else {
        foreach ($procId in $procIds) {
            try {
                Stop-Process -Id $procId -Force -ErrorAction Stop
                Write-Ok "停止した (PID $procId)"
            } catch {
                Write-Warn2 "停止できなかった (PID $procId): $($_.Exception.Message)"
            }
        }
    }

    # --- 2. 自動起動の解除 ---
    Write-Step "スタートアップ登録を解除する"
    if (Test-Path -LiteralPath $ShortcutPath) {
        Remove-Item -LiteralPath $ShortcutPath -Force
        Write-Ok "削除した: $ShortcutPath"
    } else {
        Write-Skip "登録されていない"
    }

    # --- 3. ステアリングの撤去（必ずバックアップを取る） ---
    Write-Step "ステアリングを撤去する"
    $steeringDst = Join-Path $SteeringDir "backlog-hub-rules.md"
    if (Test-Path -LiteralPath $steeringDst) {
        Backup-File -Path $steeringDst | Out-Null
        Remove-Item -LiteralPath $steeringDst -Force
        Write-Ok "削除した（バックアップは残してある）: $steeringDst"
    } else {
        Write-Skip "配置されていない"
    }

    # --- 4. ヘルパーの撤去 ---
    Write-Step "PowerShellヘルパーを撤去する"
    $helperDst = Join-Path $ConfigDir "Invoke-Utf8RestMethod.ps1"
    if (Test-Path -LiteralPath $helperDst) {
        Backup-File -Path $helperDst | Out-Null
        Remove-Item -LiteralPath $helperDst -Force
        Write-Ok "削除した: $helperDst"
    } else {
        Write-Skip "配置されていない"
    }

    # --- 5. node_modules（-Force のときだけ） ---
    Write-Step "依存パッケージ（node_modules）"
    $nm = Join-Path $DashboardDir "node_modules"
    if (Test-Path -LiteralPath $nm) {
        if ($Force) {
            Remove-Item -LiteralPath $nm -Recurse -Force
            Write-Ok "削除した: $nm"
        } else {
            Write-Skip "残した（削除したい場合は -Force を付ける）"
        }
    } else {
        Write-Skip "存在しない"
    }

    # --- 完了メッセージ ---
    Write-Host ""
    Write-Host "=== アンインストール完了 ===" -ForegroundColor Magenta
    Write-Host ""
    Write-Host "★ バックログ本体は削除していない（あなたのデータだから）:" -ForegroundColor Yellow
    Write-Host "    $BacklogDir" -ForegroundColor Yellow
    Write-Host "  完全に消したい場合は、中身を確認したうえで手動で削除してね。"
    Write-Host ""
    Write-Host "  Power 本体を消す場合はこのフォルダをまるごと削除:"
    Write-Host "    $PowerDir"
    Write-Host ""
    Write-Host "  各ワークスペースの .vscode/tasks.json に自動起動タスクを入れていた場合は、"
    Write-Host "  そのタスク定義も手動で外してね。"
    Write-Host ""
}

# ============================================================
# インストール
# ============================================================
function Invoke-Install {
    Write-Host ""
    Write-Host "=== kiro-backlog-todo セットアップ ===" -ForegroundColor Magenta
    Write-Host "    Power dir   : $PowerDir"
    Write-Host "    Backlog dir : $BacklogDir"
    Write-Host "    Steering dir: $SteeringDir"

    # --- 1. Node.js 確認 ---
    Write-Step "Node.js を確認する"
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCmd) {
        Write-Err2 "node が見つからない。Node.js 18 以上を入れてから再実行してね。"
        Write-Host  "         https://nodejs.org/"
        throw "Node.js not found"
    }
    $nodeVer = (& node -v)
    Write-Ok "node $nodeVer ($($nodeCmd.Source))"
    $major = [int](($nodeVer.TrimStart('v') -split '\.')[0])
    if ($major -lt 18) {
        Write-Warn2 "Node.js 18 以上を推奨（現在 $nodeVer）"
    }

    # --- 2. 依存導入 ---
    Write-Step "依存パッケージを導入する（npm install）"
    if (-not (Test-Path -LiteralPath $DashboardDir)) {
        throw "backlog-dashboard フォルダが見つからない: $DashboardDir"
    }
    Push-Location $DashboardDir
    try {
        & npm install --no-fund --no-audit 2>&1 | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkGray }
        if ($LASTEXITCODE -ne 0) { throw "npm install が失敗した (exit $LASTEXITCODE)" }
        Write-Ok "導入完了"
    } finally {
        Pop-Location
    }

    # --- 3. バックログ置き場の作成 ---
    Write-Step "バックログ置き場を用意する"
    foreach ($d in @($BacklogDir, (Join-Path $BacklogDir "archive"), (Join-Path $BacklogDir "decisions"))) {
        if (Test-Path -LiteralPath $d) {
            Write-Skip "既にある: $d"
        } else {
            New-Item -ItemType Directory -Path $d -Force | Out-Null
            Write-Ok "作成した: $d"
        }
    }

    $today = Get-Date -Format "yyyy-MM-dd"
    $seedFiles = @(
        @{ Src = (Join-Path $TemplateDir "inbox.backlog.md"); Dst = (Join-Path $BacklogDir "inbox.backlog.md") },
        @{ Src = (Join-Path $TemplateDir "00_index.md");      Dst = (Join-Path $BacklogDir "00_index.md") }
    )
    foreach ($f in $seedFiles) {
        if (Test-Path -LiteralPath $f.Dst) {
            Write-Skip "既にある（触らない）: $($f.Dst)"
        } elseif (Test-Path -LiteralPath $f.Src) {
            $body = [System.IO.File]::ReadAllText($f.Src, [System.Text.Encoding]::UTF8)
            $body = $body.Replace("YYYY-MM-DD", $today)
            Write-Utf8File -Path $f.Dst -Content $body
            Write-Ok "配置した: $($f.Dst)"
        }
    }
    Write-Host "    （_counter.md はダッシュボード起動時に自動生成される）" -ForegroundColor DarkGray

    # --- 4. config.json の生成 ---
    Write-Step "config.json を用意する"
    $writeConfig = $false
    if (-not (Test-Path -LiteralPath $ConfigFile)) {
        $writeConfig = $true
    } elseif ($Force) {
        Backup-File -Path $ConfigFile | Out-Null
        $writeConfig = $true
    } else {
        Write-Skip "既にある（触らない）: $ConfigFile"
        Write-Host "    上書きしたい場合は -Force を付ける（.bak を取ってから置き換える）" -ForegroundColor DarkGray
    }

    if ($writeConfig) {
        if (-not (Test-Path -LiteralPath $ExampleFile)) { throw "config.example.json が無い: $ExampleFile" }
        $cfg = Get-Content -LiteralPath $ExampleFile -Raw -Encoding UTF8 | ConvertFrom-Json

        # backlogDir: 既定パスなら "~/.kiro/backlog" 表記のまま、指定があれば絶対パスを入れる
        $defaultBacklog = "$env:USERPROFILE\.kiro\backlog"
        if ($BacklogDir -eq $defaultBacklog) {
            $cfg.backlogDir = "~/.kiro/backlog"
        } else {
            $cfg.backlogDir = $BacklogDir.Replace('\', '/')
        }

        # kiro CLI のパスを自動検出
        $kiroCandidates = @(
            (Join-Path $env:LOCALAPPDATA "Programs\Kiro\bin\kiro.cmd"),
            (Join-Path ${env:ProgramFiles} "Kiro\bin\kiro.cmd")
        )
        $kiroFound = $null
        foreach ($c in $kiroCandidates) {
            if ($c -and (Test-Path -LiteralPath $c)) { $kiroFound = $c; break }
        }
        if (-not $kiroFound) {
            $w = Get-Command kiro -ErrorAction SilentlyContinue
            if ($w) { $kiroFound = $w.Source }
        }
        if ($kiroFound) {
            $cfg.kiroCliPath = $kiroFound.Replace('\', '/')
            Write-Ok "kiro CLI を検出: $kiroFound"
        } else {
            $cfg.kiroCliPath = ""
            Write-Warn2 "kiro CLI が見つからなかった。ワークスペース起動機能を使うなら config.json の kiroCliPath を手で設定してね（他の機能は動く）"
        }

        # サンプルのプロジェクト定義は Inbox だけ残す
        $cfg.projects = @($cfg.projects | Where-Object { $_.file -eq 'inbox' })

        $json = $cfg | ConvertTo-Json -Depth 10
        Write-Utf8File -Path $ConfigFile -Content ($json + "`n")
        Write-Ok "生成した: $ConfigFile"
    }

    # --- 5. ステアリングの配置 ---
    Write-Step "ステアリングを配置する"
    if (-not (Test-Path -LiteralPath $SteeringDir)) {
        New-Item -ItemType Directory -Path $SteeringDir -Force | Out-Null
        Write-Ok "作成した: $SteeringDir"
    }
    $steeringDst = Join-Path $SteeringDir "backlog-hub-rules.md"
    if ((Test-Path -LiteralPath $steeringDst) -and -not $Force) {
        Write-Skip "既にある（触らない）: $steeringDst"
        Write-Host "    更新したい場合は -Force を付ける（.bak を取ってから置き換える）" -ForegroundColor DarkGray
    } else {
        if (Test-Path -LiteralPath $steeringDst) { Backup-File -Path $steeringDst | Out-Null }
        Copy-Item -LiteralPath $SteeringSrc -Destination $steeringDst -Force
        Write-Ok "配置した: $steeringDst"
    }

    # --- 6. PowerShellヘルパーの配置 ---
    Write-Step "UTF-8 APIヘルパーを配置する"
    if (-not (Test-Path -LiteralPath $ConfigDir)) {
        New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null
        Write-Ok "作成した: $ConfigDir"
    }
    $helperDst = Join-Path $ConfigDir "Invoke-Utf8RestMethod.ps1"
    if ((Test-Path -LiteralPath $helperDst) -and -not $Force) {
        Write-Skip "既にある（触らない）: $helperDst"
    } else {
        if (Test-Path -LiteralPath $helperDst) { Backup-File -Path $helperDst | Out-Null }
        Copy-Item -LiteralPath $HelperSrc -Destination $helperDst -Force
        Write-Ok "配置した: $helperDst"
    }

    # --- 7. 自動起動の登録（任意） ---
    Write-Step "自動起動（Windows スタートアップ）"
    if ($Autostart) {
        if (-not (Test-Path -LiteralPath $LauncherVbs)) { throw "ランチャーが無い: $LauncherVbs" }
        $sh = New-Object -ComObject WScript.Shell
        $sc = $sh.CreateShortcut($ShortcutPath)
        $sc.TargetPath       = "wscript.exe"
        $sc.Arguments        = """$LauncherVbs"""
        $sc.WorkingDirectory = $PowerDir
        $sc.Description      = "kiro-backlog-todo dashboard"
        $sc.Save()
        Write-Ok "登録した: $ShortcutPath"
    } else {
        Write-Skip "登録しない（-Autostart を付けると登録する）"
    }

    # --- 8. 起動と生存確認 ---
    $port = Get-DashboardPort
    Write-Step "ダッシュボードを起動する（ポート $port）"
    if ($NoStart) {
        Write-Skip "起動しない（-NoStart 指定）"
    } elseif (Test-DashboardHealth -Port $port) {
        Write-Ok "既に起動している"
    } else {
        Start-Process -FilePath "wscript.exe" -ArgumentList """$LauncherVbs""" -WindowStyle Hidden | Out-Null
        $ok = $false
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 500
            if (Test-DashboardHealth -Port $port) { $ok = $true; break }
        }
        if ($ok) {
            Write-Ok "起動した"
        } else {
            Write-Warn2 "起動確認できなかった。手動で確認してね:"
            Write-Host  "           cd `"$DashboardDir`"; node server.js" -ForegroundColor DarkGray
        }
    }

    # --- 完了メッセージ ---
    Write-Host ""
    Write-Host "=== セットアップ完了 ===" -ForegroundColor Magenta
    Write-Host ""
    Write-Host "  ダッシュボード : http://localhost:$port" -ForegroundColor Green
    Write-Host "  バックログ置場 : $BacklogDir"
    Write-Host "  設定ファイル   : $ConfigFile"
    Write-Host ""
    Write-Host "  次にやること:"
    Write-Host "    1. ブラウザで http://localhost:$port を開く"
    Write-Host "    2. 右上の設定から新しいワークスペース（プロジェクト）を作る"
    Write-Host "    3. 使い方は TUTORIAL.md を読む"
    Write-Host ""
    Write-Host "  ⚠ ダッシュボードは認証なしで待ち受ける。共有ネットワークでの利用は"
    Write-Host "    README.md の「セキュリティ上の注意」を必ず読んでね。" -ForegroundColor Yellow
    Write-Host ""
}

# ============================================================
# エントリポイント
# ============================================================
try {
    if ($Uninstall) { Invoke-Uninstall } else { Invoke-Install }
    exit 0
} catch {
    Write-Host ""
    Write-Err2 $_.Exception.Message
    Write-Host ""
    exit 1
}
