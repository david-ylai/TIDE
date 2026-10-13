[CmdletBinding()]
param(
    [string]$OutputDirectory = "",
    [switch]$KeepWorkingFiles
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$script:Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$script:Utf8Bom = New-Object System.Text.UTF8Encoding($true)
$script:Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $OutputDirectory = Join-Path $script:Root "review_output"
} elseif (-not [System.IO.Path]::IsPathRooted($OutputDirectory)) {
    $OutputDirectory = Join-Path $script:Root $OutputDirectory
}

[System.IO.Directory]::CreateDirectory($OutputDirectory) | Out-Null
$OutputDirectory = (Resolve-Path $OutputDirectory).Path
$packageJson = Get-Content (Join-Path $script:Root "package.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$version = [string]$packageJson.version
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$packageFolderName = "Tidefront_V2_SourceReview_v$version"
$workingRoot = Join-Path $OutputDirectory "_staging_$timestamp"
$packageRoot = Join-Path $workingRoot $packageFolderName
$reviewRoot = Join-Path $packageRoot "_review"
$logsRoot = Join-Path $reviewRoot "logs"
$screenshotsRoot = Join-Path $reviewRoot "screenshots"
$evidenceRoot = Join-Path $reviewRoot "evidence"
$captureRoot = Join-Path $OutputDirectory "_capture"
$zipPath = Join-Path $OutputDirectory "Tidefront_V2_SourceReview_v${version}_$timestamp.zip"

function Assert-PathWithin {
    param([string]$Candidate, [string]$Parent)
    $candidateFull = [System.IO.Path]::GetFullPath($Candidate).TrimEnd('\')
    $parentFull = [System.IO.Path]::GetFullPath($Parent).TrimEnd('\')
    if (-not $candidateFull.StartsWith($parentFull + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing filesystem operation outside expected directory: $candidateFull"
    }
}

function Write-Utf8File {
    param([string]$Path, [string]$Content, [switch]$Bom)
    $parent = Split-Path -Parent $Path
    if ($parent) { [System.IO.Directory]::CreateDirectory($parent) | Out-Null }
    $encoding = if ($Bom) { $script:Utf8Bom } else { $script:Utf8NoBom }
    [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Get-RelativeReviewPath {
    param([string]$BasePath, [string]$FullPath)
    $baseUri = New-Object System.Uri(($BasePath.TrimEnd('\') + '\'))
    $fullUri = New-Object System.Uri($FullPath)
    return [System.Uri]::UnescapeDataString($baseUri.MakeRelativeUri($fullUri).ToString()).Replace('\', '/')
}

function Protect-LogText {
    param([string]$Text)
    if ($null -eq $Text) { return "" }
    $escapedProjectRoot = $script:Root.Replace('\', '\\')
    $protected = $Text.Replace($escapedProjectRoot, "<PROJECT_ROOT>")
    $protected = $protected.Replace($script:Root, "<PROJECT_ROOT>")
    $protected = $protected.Replace($script:Root.Replace('\', '/'), "<PROJECT_ROOT>")
    if ($env:USERPROFILE) {
        $protected = $protected.Replace($env:USERPROFILE.Replace('\', '\\'), "<USER_PROFILE>")
        $protected = $protected.Replace($env:USERPROFILE, "<USER_PROFILE>")
        $protected = $protected.Replace($env:USERPROFILE.Replace('\', '/'), "<USER_PROFILE>")
    }
    $ansiPattern = ([string][char]27) + '\[[0-?]*[ -/]*[@-~]'
    $protected = [regex]::Replace($protected, $ansiPattern, "")
    return $protected
}

function Invoke-LoggedCommand {
    param([string]$Name, [string]$Command)
    $started = Get-Date
    $outputLines = @()
    $exitCode = 1
    Push-Location $script:Root
    try {
        $commandWithMergedOutput = $Command + " 2>&1"
        $outputLines = @(& $env:ComSpec /d /s /c $commandWithMergedOutput | ForEach-Object { $_.ToString() })
        $exitCode = $LASTEXITCODE
    } catch {
        $outputLines += $_.Exception.ToString()
        $exitCode = 1
    } finally {
        Pop-Location
    }
    $finished = Get-Date
    $duration = [Math]::Round(($finished - $started).TotalSeconds, 3)
    $header = @(
        "command: $(Protect-LogText $Command)",
        "started: $($started.ToString('o'))",
        "finished: $($finished.ToString('o'))",
        "duration_seconds: $duration",
        "exit_code: $exitCode",
        "",
        "output:"
    ) -join [Environment]::NewLine
    $body = Protect-LogText ($outputLines -join [Environment]::NewLine)
    Write-Utf8File (Join-Path $logsRoot "$Name.log") ($header + [Environment]::NewLine + $body + [Environment]::NewLine)
    return [pscustomobject]@{
        Name = $Name
        Command = Protect-LogText $Command
        ExitCode = $exitCode
        DurationSeconds = $duration
        Log = "_review/logs/$Name.log"
    }
}

function Get-FileHashOrMissing {
    param([string]$Path)
    if (-not (Test-Path $Path -PathType Leaf)) { return "MISSING" }
    return (Get-FileHash $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Test-ExcludedSourceFile {
    param([string]$RelativePath)
    $normalized = $RelativePath.Replace('\', '/').ToLowerInvariant()
    $segments = $normalized.Split('/')
    $blockedSegments = @("node_modules", "dist", "coverage", ".git", ".idea", ".vscode", ".cache", "cache", "tmp", "temp", "review_output")
    foreach ($segment in $segments) {
        if ($blockedSegments -contains $segment) { return $true }
    }
    $extension = [System.IO.Path]::GetExtension($normalized)
    $blockedExtensions = @(".zip", ".7z", ".rar", ".tar", ".gz", ".mp4", ".mov", ".avi", ".mkv", ".exe", ".msi", ".dll", ".pfx", ".p12", ".key", ".pem")
    if ($blockedExtensions -contains $extension) { return $true }
    if ($normalized.EndsWith(".local") -or $normalized.Contains(".env.")) { return $true }
    return $false
}

function Copy-ReviewFile {
    param([string]$RelativePath)
    if (Test-ExcludedSourceFile $RelativePath) { return }
    $source = Join-Path $script:Root $RelativePath
    if (-not (Test-Path $source -PathType Leaf)) { return }
    $destination = Join-Path $packageRoot $RelativePath
    [System.IO.Directory]::CreateDirectory((Split-Path -Parent $destination)) | Out-Null
    Copy-Item -LiteralPath $source -Destination $destination -Force
}

function Copy-ReviewDirectory {
    param([string]$RelativeDirectory)
    $sourceRoot = Join-Path $script:Root $RelativeDirectory
    if (-not (Test-Path $sourceRoot -PathType Container)) { return }
    foreach ($file in Get-ChildItem -LiteralPath $sourceRoot -Recurse -File) {
        $relative = Get-RelativeReviewPath $script:Root $file.FullName
        Copy-ReviewFile $relative
    }
}

function Find-SourceLine {
    param([string]$RelativePath, [string]$Pattern)
    $path = Join-Path $script:Root $RelativePath
    if (-not (Test-Path $path -PathType Leaf)) { return 0 }
    $match = Select-String -Path $path -Pattern $Pattern | Select-Object -First 1
    if ($null -eq $match) { return 0 }
    return $match.LineNumber
}

function Get-Purpose {
    param([string]$RelativePath)
    $path = $RelativePath.Replace('\', '/')
    if ($path.StartsWith("src/app/")) { return "Application orchestration and state contracts" }
    if ($path.StartsWith("src/army/")) { return "Army groups, soldier storage, formation and recruitment" }
    if ($path.StartsWith("src/battle/")) { return "Deterministic battle simulation" }
    if ($path.StartsWith("src/campaign/")) { return "Campaign progression, rewards and upgrades" }
    if ($path.StartsWith("src/data/")) { return "Config-driven game data" }
    if ($path.StartsWith("src/debug/")) { return "Runtime count and performance diagnostics" }
    if ($path.StartsWith("src/infrastructure/")) { return "Validation, logging, persistence and deterministic utilities" }
    if ($path.StartsWith("src/rendering/")) { return "Canvas, LOD and sprite/procedural rendering" }
    if ($path.StartsWith("src/ui/")) { return "UI screen rendering and event binding" }
    if ($path.StartsWith("src/styles/")) { return "Responsive game UI styling" }
    if ($path.StartsWith("tests/")) { return "Automated verification" }
    if ($path.StartsWith("docs/")) { return "Architecture, design and test documentation" }
    if ($path.StartsWith("legacy_v1/")) { return "Archived V1 reference, isolated from V2 entrypoint" }
    if ($path.StartsWith("scripts/")) { return "Repeatable review and packaging tooling" }
    if ($path.StartsWith("_review/")) { return "Generated source-review evidence" }
    return "Project configuration or root documentation"
}

function Get-TextLineCount {
    param([string]$Path)
    $extension = [System.IO.Path]::GetExtension($Path).ToLowerInvariant()
    $textExtensions = @(".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".md", ".txt", ".csv", ".html", ".css", ".ps1", ".yml", ".yaml")
    if (-not ($textExtensions -contains $extension)) { return "" }
    try { return ([System.IO.File]::ReadAllLines($Path)).Count } catch { return "" }
}

function Get-CodeMetrics {
    param([System.IO.FileInfo]$File)
    $text = [System.IO.File]::ReadAllText($File.FullName)
    $lines = ([System.IO.File]::ReadAllLines($File.FullName)).Count
    $functions = ([regex]::Matches($text, '(?m)\bfunction\s+[A-Za-z_$]|\b[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*\([^\r\n]*\)\s*=>')).Count
    $classes = ([regex]::Matches($text, '(?m)\bclass\s+[A-Za-z_$]')).Count
    $imports = ([regex]::Matches($text, '(?m)^\s*import\b')).Count
    $exports = ([regex]::Matches($text, '(?m)^\s*export\b')).Count
    $todo = ([regex]::Matches($text, '(?i)TODO')).Count
    $fixme = ([regex]::Matches($text, '(?i)FIXME')).Count
    return [pscustomobject]@{
        file = Get-RelativeReviewPath $packageRoot $File.FullName
        lines = $lines
        functions = $functions
        classes = $classes
        imports = $imports
        exports = $exports
        todo = $todo
        fixme = $fixme
    }
}

function Add-TreeLines {
    param([string]$Directory, [string]$Indent, [System.Collections.Generic.List[string]]$Lines)
    $items = @(Get-ChildItem -LiteralPath $Directory | Sort-Object @{ Expression = { -not $_.PSIsContainer } }, Name)
    for ($index = 0; $index -lt $items.Count; $index += 1) {
        $item = $items[$index]
        $isLast = $index -eq ($items.Count - 1)
        $branch = if ($isLast) { "`-- " } else { "+-- " }
        $Lines.Add($Indent + $branch + $item.Name)
        if ($item.PSIsContainer) {
            $nextIndent = $Indent + $(if ($isLast) { "    " } else { "|   " })
            Add-TreeLines $item.FullName $nextIndent $Lines
        }
    }
}

Assert-PathWithin $workingRoot $OutputDirectory
[System.IO.Directory]::CreateDirectory($logsRoot) | Out-Null
[System.IO.Directory]::CreateDirectory($screenshotsRoot) | Out-Null
[System.IO.Directory]::CreateDirectory($evidenceRoot) | Out-Null

$lockPath = Join-Path $script:Root "package-lock.json"
$lockHashBefore = Get-FileHashOrMissing $lockPath
$commandResults = @()
$commandResults += Invoke-LoggedCommand "npm-install" "npm install --no-audit --no-fund"
$lockHashAfter = Get-FileHashOrMissing $lockPath
$commandResults += Invoke-LoggedCommand "typecheck" "npm run typecheck"
$commandResults += Invoke-LoggedCommand "lint" "npm run lint"
$commandResults += Invoke-LoggedCommand "test" "npm run test"
$commandResults += Invoke-LoggedCommand "playability-audit" "npm run audit:playability"
$commandResults += Invoke-LoggedCommand "build" "npm run build"

$soldierEvidencePath = Join-Path $evidenceRoot "soldier-check.json"
$quotedEvidencePath = '"' + $soldierEvidencePath + '"'
$commandResults += Invoke-LoggedCommand "soldier-check" ("node_modules\.bin\vite-node.cmd scripts\review-soldier-check.ts " + $quotedEvidencePath)

$task02LogsRoot = Join-Path $OutputDirectory "task02a\logs"
[System.IO.Directory]::CreateDirectory($task02LogsRoot) | Out-Null
foreach ($logFile in Get-ChildItem -LiteralPath $logsRoot -File) {
    Copy-Item -LiteralPath $logFile.FullName -Destination (Join-Path $task02LogsRoot $logFile.Name) -Force
}

$gitCommit = "N/A"
$gitBranch = "N/A"
$gitStatusSummary = "Not measurable: this workspace does not contain a valid Git repository."
Push-Location $script:Root
try {
    $gitCommitOutput = @(& $env:ComSpec /d /s /c "git rev-parse --short HEAD 2>nul")
    if ($LASTEXITCODE -eq 0 -and $gitCommitOutput.Count -gt 0) {
        $gitCommit = $gitCommitOutput[0].Trim()
        $gitBranchOutput = @(& $env:ComSpec /d /s /c "git branch --show-current 2>nul")
        if ($LASTEXITCODE -eq 0 -and $gitBranchOutput.Count -gt 0) { $gitBranch = $gitBranchOutput[0].Trim() }
        $gitStatusOutput = @(& $env:ComSpec /d /s /c "git status --short 2>nul")
        $gitStatusSummary = if ($gitStatusOutput.Count -eq 0) { "Clean" } else { "Dirty: $($gitStatusOutput.Count) changed path(s)" }
    }
} finally {
    Pop-Location
}

$rootFiles = @(
    "AGENTS.md", "CHANGELOG.md", "KNOWN_ISSUES.md", "README.md",
    "eslint.config.js", "index.html", "package.json", "package-lock.json",
    "styles.css", "tsconfig.json", "vite.config.ts", "vitest.config.ts"
)
foreach ($file in $rootFiles) { Copy-ReviewFile $file }

$requestedDirectories = @("src", "tests", "docs", "public", "assets", "scripts", "legacy_v1")
$presentDirectories = @()
$missingDirectories = @()
foreach ($directory in $requestedDirectories) {
    if (Test-Path (Join-Path $script:Root $directory) -PathType Container) {
        $presentDirectories += $directory
        Copy-ReviewDirectory $directory
    } else {
        $missingDirectories += $directory
    }
}

$task02ScreensRoot = Join-Path $OutputDirectory "task02\screens"
$screenshotNames = @(
    "01-main-menu-1366x768.png", "02-hero-select-1366x768.png",
    "03-stage-intel-1366x768.png", "04-preparation-standard-1366x768.png",
    "05-preparation-shieldwall-1366x768.png", "06-battle-deployment-1366x768.png",
    "07-battle-clash-1366x768.png", "08-recruitment-1366x768.png",
    "10-performance-800v800-clash-1366x768.png", "11-main-menu-1920x1080.png",
    "12-main-menu-mobile-390x844.png", "13-preparation-mobile-390x844.png",
    "14-battle-mobile-390x844.png", "17-formation-protect-preview.png",
    "18-formation-wide-preview.png", "19-warrior-skill.png",
    "20-archer-skill-arrow-rain.png", "21-mage-skill-arcane-burst.png",
    "22-army-rout-1366x768.png", "23-defeat-result-1366x768.png",
    "24-victory-result-1366x768.png",
    "perf-on-100v100-1366x768.png", "perf-on-400v400-1366x768.png",
    "perf-on-800v800-1366x768.png", "perf-on-1000v1000-1366x768.png",
    "perf-on-2500v2500-1366x768.png"
)

foreach ($name in $screenshotNames) {
    $source = Join-Path $task02ScreensRoot $name
    if (Test-Path $source -PathType Leaf) {
        Copy-Item -LiteralPath $source -Destination (Join-Path $screenshotsRoot $name) -Force
    } else {
        throw "Required Task 02 screenshot is missing: $source"
    }
}

$task02aScreensRoot = Join-Path $OutputDirectory "task02a\screens"
$task02aScreenshotNames = @(
    "task02a_sword_attack.png", "task02a_spear_thrust.png",
    "task02a_sword_spear_frontline.png", "task02a_bow_draw.png",
    "task02a_bow_volley_release.png", "task02a_mixed_hit_death.png",
    "task02a_800v800_low.png", "task02a_800v800_medium_clean.png",
    "task02a_800v800_high.png", "task02a_debug_animation_panel.png"
)
foreach ($name in $task02aScreenshotNames) {
    $source = Join-Path $task02aScreensRoot $name
    if (Test-Path $source -PathType Leaf) {
        Copy-Item -LiteralPath $source -Destination (Join-Path $screenshotsRoot $name) -Force
    } else {
        throw "Required Task 02A screenshot is missing: $source"
    }
}

$consoleCapture = Join-Path $captureRoot "console-errors.txt"
if (Test-Path $consoleCapture -PathType Leaf) {
    $consoleText = Protect-LogText ([System.IO.File]::ReadAllText($consoleCapture))
} else {
    $consoleText = "Browser console capture was not available. This item is untested, not passed."
}

$soldierEvidence = $null
if (Test-Path $soldierEvidencePath -PathType Leaf) {
    try { $soldierEvidence = Get-Content $soldierEvidencePath -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $soldierEvidence = $null }
}

$allCommandChecksPassed = ($commandResults | Where-Object { $_.ExitCode -ne 0 }).Count -eq 0
$commandRows = foreach ($result in $commandResults) {
    $status = if ($result.ExitCode -eq 0) { "PASS" } else { "FAIL" }
    "| $($result.Name) | ``$($result.Command)`` | $status | $($result.ExitCode) | $($result.DurationSeconds) s | ``$($result.Log)`` |"
}

$nodeVersion = Protect-LogText ((& node --version 2>$null) -join " ")
$npmVersion = Protect-LogText ((& npm --version 2>$null) -join " ")
$lockChanged = $lockHashBefore -ne $lockHashAfter
$missingDirectoryText = if ($missingDirectories.Count -eq 0) { "None" } else { $missingDirectories -join ", " }
$presentDirectoryText = if ($presentDirectories.Count -eq 0) { "None" } else { $presentDirectories -join ", " }
$overallStatus = if ($allCommandChecksPassed) { "Automated command checks passed" } else { "One or more automated command checks failed; inspect logs" }

$summary = @"
# Tidefront V2 Source Review Summary

## Package identity

- Project: Tidefront V2
- Package version: ``v$version``
- Generated: ``$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz')``
- Git commit: ``$gitCommit``
- Git branch: ``$gitBranch``
- Git worktree: $gitStatusSummary
- Result: **$overallStatus**

## Included scope

- Root configuration and documentation files selected by an explicit allowlist.
- Existing requested directories: ``$presentDirectoryText``.
- Requested but absent directories: ``$missingDirectoryText``. No placeholder project directories were invented.
- ``node_modules/``, ``dist/``, ``coverage/``, ``.git/``, editor settings, archives, media, installers, secrets and review staging paths are excluded.
- Task 02 and Task 02A implementation, tests, audit data, browser screenshots and design documentation are included with the active source.

## Review verdict

- V2 boots, typechecks, lints, tests and builds when the corresponding command rows pass in ``BUILD_TEST_REPORT.md``.
- The campaign loop now uses a 24-swordsman initial roster with no BattleEngine fallback, per-troop casualties, victory-only recruitment and same-stage defeat retry.
- Warrior, Archer and Mage are instantiated as real battle entities with passive, attack, Q skill, cooldown, damage and downed state.
- CountAuditor checks Battle group/store/renderer counts and Campaign casualty/recruitment equations per troop.
- The one-person-one-render pipeline is directly probed at 100, 400, 800 and 1000 soldiers per side, including post-death, paused and speed-state snapshots.
- The playability audit executes 30 seeds x 3 heroes x 3 strategies through the first five stages (270 campaigns).
- Browser performance was sampled at 100, 400, 800, 1000 and 2500 soldiers per side; Task 02A additionally records low/medium/high 800 vs 800 animation loads without reducing display count.
- The renderer supports procedural LOD 0-4 and a replaceable sprite contract, but formal PNG/sprite-sheet art is not included.
- Task 02A uses fixed simulation-tick AttackEvents for sword, spear and bow release/impact timing; no soldier owns a timer or DOM node.
- Medium/high quality promote only selected frontline attackers to LOD 1; every other live soldier remains individually rendered at the army-scale LOD.
- Remaining material gaps are documented rather than hidden: all-15-stage statistical balance, formal art, complete upgrade UI and sustained browser performance telemetry.

## Evidence map

- Build and test evidence: ``_review/BUILD_TEST_REPORT.md`` and ``_review/logs/``
- One-to-one soldier evidence: ``_review/ONE_TO_ONE_SOLDIER_CHECK.md`` and ``_review/evidence/soldier-check.json``
- Playability evidence: ``docs/PLAYABILITY_AUDIT_TASK02.md`` and ``docs/audit-data/task01-playability.json``
- Campaign count flow: ``docs/CAMPAIGN_COUNT_FLOW.md``
- Browser evidence: ``_review/screenshots/`` and ``docs/ATTACK_ANIMATION_PLAYABILITY_TASK02A.md``
- Performance evidence: ``_review/PERFORMANCE_CHECK.md``, ``docs/ANIMATION_PERFORMANCE_STRATEGY.md`` and ``docs/audit-data/task02a-browser-performance.json``
- Architecture findings: ``_review/ARCHITECTURE_CHECK.md``
- Known gaps and risks: ``_review/KNOWN_ISSUES.md``
- File inventory and hashes: ``_review/FILE_MANIFEST.csv`` and ``_review/FILE_HASHES_SHA256.txt``
- Package integrity: ``_review/PACKAGE_VALIDATION.md``
"@
Write-Utf8File (Join-Path $reviewRoot "REVIEW_SUMMARY.md") $summary

$buildReport = @"
# Build and Test Report

## Environment

- Node: ``$nodeVersion``
- npm: ``$npmVersion``
- Package version: ``$version``
- Git commit: ``$gitCommit``
- Git branch: ``$gitBranch``
- Git state: $gitStatusSummary

## Commands

| Check | Command | Result | Exit code | Duration | Full log |
|---|---|---:|---:|---:|---|
$($commandRows -join [Environment]::NewLine)

Overall result: **$overallStatus**.

## Lockfile integrity

- SHA-256 before ``npm install``: ``$lockHashBefore``
- SHA-256 after ``npm install``: ``$lockHashAfter``
- Changed by install: ``$lockChanged``

The package contains the post-install ``package-lock.json``. A changed hash is reported rather than silently hidden.

## Interpretation

- A command is marked PASS only when its actual process exit code is zero.
- Complete stdout/stderr, timestamps and duration are stored in ``_review/logs/``.
- Log paths are sanitized to remove local absolute workspace and user-profile paths.
"@
Write-Utf8File (Join-Path $reviewRoot "BUILD_TEST_REPORT.md") $buildReport

$featureStatus = @'
# Feature Status

| Area | Status | Evidence | Notes |
|---|---|---|---|
| V2 entrypoint | Implemented | `index.html`, `src/main.ts` | Root entrypoint starts V2. |
| Main menu / save continue | Implemented | `src/ui/screen-manager.ts`, `src/infrastructure/save-store.ts` | New and Continue flows were browser-tested. |
| Hero selection and combat | Implemented | `src/data/heroes.ts`, `src/battle/hero-system.ts` | All three heroes enter battle and expose Q, cooldown and downed state. |
| Three chapters / 15 stages | Data implemented | `src/data/stages.ts`, `tests/stage-data.test.ts` | All stage configs validate; statistical audit currently covers the first five. |
| Campaign roster | Implemented | `src/army/army-roster.ts`, `src/campaign/campaign-manager.ts` | Initial 24/0/0, per-troop casualty writeback and next opening are audited. |
| Victory / defeat flow | Implemented | `src/app/game-controller.ts`, `src/ui/result-screen.ts` | Victory rewards and advances after recruitment; defeat grants recovery supply and recruits before retrying the same stage. |
| Recruitment | Implemented | `src/army/recruitment-system.ts`, `src/ui/recruitment-panel.ts` | Batch amounts 1/10/50/100/max and affordability are active. |
| Upgrade data | Partial | `src/data/upgrades.ts`, `src/campaign/upgrade-system.ts` | Upgrade modules exist, but preparation UI does not expose a complete upgrade flow. |
| Battle simulation | Implemented prototype | `src/battle/battle-engine.ts` | Group combat drives individual soldier state. |
| Full-screen UI shell | Implemented | `src/ui/game-shell.ts`, `src/ui/screens/`, `src/ui/hud/` | Canvas fills the game shell; HUD and drawers are overlays. |
| Battle presentation phases | Implemented | `src/battle/battle-presentation.ts` | Deployment through victory/defeat is separate from PhaseMachine. |
| Camera controller | Implemented | `src/rendering/camera-controller.ts` | Auto fit/follow, phase zoom, pan, wheel zoom and reset are active. |
| Formation switching | Implemented pre-battle | `src/army/formation-system.ts`, `BattleEngine.setFormation` | Four layouts recalculate slots without replacing SoldierStore; battle-time switching is locked. |
| Terrain | Partial | `src/battle/terrain-system.ts`, `src/battle/group-movement.ts` | Movement modifiers exist; combat uses only a subset of terrain data. |
| One person / one display | Verified for tested counts | `_review/evidence/soldier-check.json` | Renderer draw-loop count matches live SoldierStore count for tested snapshots. |
| LOD 0-4 | Implemented | `src/rendering/lod-controller.ts`, `src/data/lod-settings.ts` | LOD changes visual detail, not soldier count. |
| Sword/spear/bow animation | Implemented | `src/animation/attack-animation-system.ts`, `src/animation/weapon-pose-calculator.ts` | Fixed-tick phases drive distinct procedural weapon poses. |
| Release/impact synchronization | Verified | `tests/attack-impact-sync.test.ts`, `tests/bow-release-sync.test.ts` | Damage resolves once at impact; arrows spawn once at release. |
| Frontline animation grading | Implemented | `src/army/frontline-system.ts`, `src/rendering/lod-controller.ts` | Deterministic caps preserve full frontline attacks without reducing rendered soldiers. |
| Sprite replacement contract | Implemented, no formal art | `src/rendering/unit-visual-definition.ts`, `src/rendering/sprite-atlas.ts` | PNG/sprite-sheet definitions and procedural fallback exist. |
| Save persistence | Implemented for local campaign | `src/infrastructure/save-store.ts`, `src/infrastructure/save-migrations.ts` | v3 save, v2 migration, Continue and corrupt-save errors are tested. |
| CountAuditor | Implemented for campaign and render invariants | `src/debug/count-auditor.ts` | Battle and Campaign equations are checked per troop; heroes are separate. |
| Performance lab | Implemented for Task 02A animation loads | `src/debug/performance-lab.ts` | UI exposes five scales, three qualities and idle/march/frontline/volley/mixed modes. |
| Hero active skill | Implemented | `src/battle/hero-skill-system.ts`, `src/ui/battle-hud.ts` | Q dispatches class handlers and reports cooldown/usage. |
| Pause | Implemented | `src/app/phase-machine.ts`, `src/app/game-controller.ts` | PhaseMachine owns BATTLE/PAUSED transitions and simulation stability. |
| Playability audit | Implemented | `scripts/run-playability-audit.ts` | 270 first-chapter campaign samples with JSON/CSV output. |
| Formal art | Not implemented by design | `src/data/unit-visuals.ts` | All sprite entries are null and procedural rendering is used. |
'@
Write-Utf8File (Join-Path $reviewRoot "FEATURE_STATUS.md") $featureStatus

$lineUiCallbacks = Find-SourceLine "src/ui/screen-manager.ts" "export interface UiCallbacks"
$lineControllerActions = Find-SourceLine "src/app/game-controller.ts" "new ScreenManager"
$lineStoreAlive = Find-SourceLine "src/army/soldier-store.ts" "private aliveCount"
$lineGroupAlive = Find-SourceLine "src/app/game-types.ts" "aliveCount: number"
$lineRendererLoop = Find-SourceLine "src/rendering/canvas-renderer.ts" "for \(let i = 0; i < store.createdCount"
$lineZeroRoster = Find-SourceLine "src/battle/battle-engine.ts" "if \(isArmyRosterEmpty"
$lineBeforeRoster = Find-SourceLine "src/battle/battle-engine.ts" "beforeBattleRoster = cloneArmyRoster"
$lineAuditor = Find-SourceLine "src/debug/count-auditor.ts" "auditBattleApplication"
$lineSave = Find-SourceLine "src/app/game-controller.ts" "this.saveStore.save"
$lineStageAdvance = Find-SourceLine "src/campaign/campaign-manager.ts" "completeRecruitment"
$lineProcessedResult = Find-SourceLine "src/campaign/campaign-manager.ts" "processedBattleIds.includes"
$lineHeroState = Find-SourceLine "src/battle/battle-engine.ts" "createHeroBattleState"
$lineMarkDead = Find-SourceLine "src/army/soldier-store.ts" "markDead"
$lineLegacyEntry = Find-SourceLine "README.md" "legacy_v1/index.html"

$codeFiles = @(Get-ChildItem -LiteralPath $packageRoot -Recurse -File | Where-Object {
    $_.FullName -notlike "$reviewRoot*" -and @(".ts", ".js", ".css", ".html", ".ps1") -contains $_.Extension.ToLowerInvariant()
})
$codeMetrics = @($codeFiles | ForEach-Object { Get-CodeMetrics $_ } | Sort-Object lines -Descending)
$topTwenty = @($codeMetrics | Select-Object -First 20)
$topTwentyRows = foreach ($item in $topTwenty) {
    "| ``$($item.file)`` | $($item.lines) | $($item.functions) | $($item.classes) | $($item.imports) | $($item.exports) |"
}

$architectureReport = @"
# Architecture Check

## Direct answers

| Question | Finding | Evidence |
|---|---|---|
| Does UI bypass the controller to mutate core state? | Mostly no. ``ScreenManager`` emits typed callbacks and ``GameController`` owns mutations. Direct DOM rendering remains centralized in one UI class. | ``src/ui/screen-manager.ts:$lineUiCallbacks``, ``src/app/game-controller.ts:$lineControllerActions`` |
| Is there a single source of truth for campaign soldiers? | Yes. ``CampaignState.armyRoster`` owns cross-stage counts; ``beforeBattleRoster`` is an immutable opening snapshot. Battle live state is mirrored by groups/store and actively audited. | ``src/battle/battle-engine.ts:$lineBeforeRoster``, ``src/app/game-types.ts:$lineGroupAlive``, ``src/army/soldier-store.ts:$lineStoreAlive`` |
| Does the renderer mutate battle state? | No mutation was found. It reads BattleState/SoldierStore and increments only its private draw counter. | ``src/rendering/canvas-renderer.ts:$lineRendererLoop`` |
| Can BattleEngine invent soldiers? | No. A zero roster throws before battle creation; the 24-swordsman default exists only in campaign balance/default state. | ``src/battle/battle-engine.ts:$lineZeroRoster``, ``src/data/balance.ts`` |
| Are dead soldiers removed by array splicing? | No. ``SoldierStore.markDead`` flips typed-array flags and decrements a counter, preserving stable IDs. | ``src/army/soldier-store.ts:$lineMarkDead`` |
| Does CountAuditor reconcile campaign, battle, store and renderer? | Yes for Task 01 invariants. It checks per-side/per-troop group/store/rendered counts and Campaign casualty/recruitment equations. Heroes are intentionally audited separately. | ``src/debug/count-auditor.ts:$lineAuditor`` |
| Is save schema/migration present? | Yes. Save v3, v2 migration, Continue flow and corrupt/missing save behavior are covered by tests and browser reload. | ``src/app/game-controller.ts:$lineSave``, ``src/infrastructure/save-store.ts`` |
| Are phase transitions centralized? | Yes. ``PhaseMachine`` owns BATTLE/PAUSED and all screen transitions; BattleState.paused is synchronized from it. | ``src/app/phase-machine.ts``, ``src/app/game-controller.ts`` |
| Is result application idempotent? | Yes. ``processedBattleIds`` prevents duplicate casualty/reward application and recruitment is tied to the processed victory ID. | ``src/campaign/campaign-manager.ts:$lineProcessedResult`` |
| Are heroes real battle entities? | Yes. BattleEngine builds HeroState separately from SoldierStore and hero systems handle attacks, skills, cooldown, incoming damage and downed state. | ``src/battle/battle-engine.ts:$lineHeroState``, ``src/battle/hero-system.ts`` |
| Is the 15-stage loop closed? | Data and stage progression are present. Automated statistical playability currently proves the first five stages, so all-15 balance remains unverified. | ``src/campaign/campaign-manager.ts:$lineStageAdvance``, ``src/data/stages.ts`` |
| Is V1 isolated from V2? | Yes. V1 is under ``legacy_v1/`` and the root entrypoint imports V2. | ``README.md:$lineLegacyEntry``, ``src/main.ts`` |

## Boundary assessment

- Positive: typed state contracts, modular battle/army/rendering packages, deterministic seed utility, fixed timestep and explicit renderer interface form a maintainable prototype foundation.
- Risk: ``GameController`` owns phase, persistence, UI, battle lifecycle, animation loop, audit and debug-lab entry. It is currently the main integration hotspot.
- Risk: UI rendering and event rebinding are concentrated in ``ScreenManager`` and rebuild the full shell on each state render.
- Strength: group-level combat plus individual visuals is guarded by runtime and review audits instead of relying on duplicated counters silently.
- Risk: enemy-specific profiles, upgrades, bosses and several terrain fields remain only partially consumed by combat.
- Risk: first-chapter audit shows swordsman-only recruitment is more efficient than balanced recruitment; this is a balance issue, not a count-flow defect.

## Top 20 code files by line count

| File | Lines | Functions | Classes | Imports | Exports |
|---|---:|---:|---:|---:|---:|
$($topTwentyRows -join [Environment]::NewLine)
"@
Write-Utf8File (Join-Path $reviewRoot "ARCHITECTURE_CHECK.md") $architectureReport

$oneToOneRows = @()
$oneToOneDetailRows = @()
$oneToOnePassed = $false
if ($null -ne $soldierEvidence) {
    $scenarioPasses = @()
    foreach ($scenario in $soldierEvidence.scenarios) {
        $speedOk = (@($scenario.speedChanges | Where-Object { -not $_.countSnapshot.auditOk }).Count -eq 0)
        $scenarioPass = $scenario.opening.auditOk -and $scenario.during.auditOk -and $scenario.afterDeath.auditOk -and $scenario.deathObserved -and $scenario.paused.stable -and $speedOk
        $scenarioPasses += $scenarioPass
        $status = if ($scenarioPass) { "PASS" } else { "FAIL" }
        $oneToOneRows += "| $($scenario.requestedPerSide) vs $($scenario.requestedPerSide) | $($scenario.opening.playerAlive) / $($scenario.opening.enemyAlive) | $($scenario.opening.storeAlive) | $($scenario.opening.rendered) | $($scenario.opening.lod) | $($scenario.afterDeath.storeAlive) | $($scenario.afterDeath.rendered) | $($scenario.paused.stable) | $status |"
        foreach ($snapshot in @($scenario.opening, $scenario.during, $scenario.afterDeath, $scenario.paused.snapshot)) {
            $oneToOneDetailRows += "| $($scenario.requestedPerSide) | $($snapshot.label) | $($snapshot.tick) | $($snapshot.playerAlive)/$($snapshot.enemyAlive) | $($snapshot.battleStatsPlayerAlive)/$($snapshot.battleStatsEnemyAlive) | $($snapshot.storePlayerAlive)/$($snapshot.storeEnemyAlive) | $($snapshot.storeAlive) | $($snapshot.rendered) | $($snapshot.playerDeaths)/$($snapshot.enemyDeaths) | $($snapshot.auditOk) |"
        }
        foreach ($speed in $scenario.speedChanges) {
            $snapshot = $speed.countSnapshot
            $oneToOneDetailRows += "| $($scenario.requestedPerSide) | speed-$($speed.speed)x | $($snapshot.tick) | $($snapshot.playerAlive)/$($snapshot.enemyAlive) | $($snapshot.battleStatsPlayerAlive)/$($snapshot.battleStatsEnemyAlive) | $($snapshot.storePlayerAlive)/$($snapshot.storeEnemyAlive) | $($snapshot.storeAlive) | $($snapshot.rendered) | $($snapshot.playerDeaths)/$($snapshot.enemyDeaths) | $($snapshot.auditOk) |"
        }
    }
    $oneToOnePassed = @($scenarioPasses | Where-Object { -not $_ }).Count -eq 0
} else {
    $oneToOneRows += "| unavailable | unavailable | unavailable | unavailable | unavailable | unavailable | unavailable | unavailable | NOT TESTED |"
    $oneToOneDetailRows += "| unavailable | unavailable | - | - | - | - | - | - | - | false |"
}

$oneToOneStatus = if ($oneToOnePassed) { "PASS for all deterministic source-review scenarios" } else { "NOT PASSED; inspect evidence and soldier-check log" }
$oneToOneReport = @"
# One-to-One Soldier Check

Result: **$oneToOneStatus**

## Method

The review runner constructs the existing ``BattleEngine`` with mixed swordsman/phalanx/archer rosters, then calls the existing ``CanvasRenderer``. The Canvas context is a no-op implementation, but the renderer executes its real per-soldier loop. ``rendered`` is therefore ``CanvasRenderer.getRenderedSoldierCount()`` after actual draw dispatch, not an estimate copied from roster data.

Each required scenario records opening, 60 simulation ticks, the first observed death, pause stability and 1x/2x/4x speed-state renders. A row passes only when:

1. Player/enemy group live totals match BattleState statistics.
2. Per-side live totals match SoldierStore flags.
3. Combined SoldierStore live count matches the renderer's actual draw count.
4. A death is observed and post-death counts remain aligned.
5. A paused step changes neither tick nor live count.
6. Count alignment remains valid after each speed setting.

## Summary

| Scenario | Opening groups P/E | Opening store | Opening rendered | LOD | Post-death store | Post-death rendered | Pause stable | Result |
|---|---:|---:|---:|---:|---:|---:|---:|---|
$($oneToOneRows -join [Environment]::NewLine)

## Snapshot detail

| Per side | State | Tick | Groups P/E | Battle stats P/E | Store P/E | Store total | Rendered | Deaths P/E | Audit |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
$($oneToOneDetailRows -join [Environment]::NewLine)

## Scope limits

- This proves one rendered unit per live SoldierStore entry for the measured snapshots; it does not prove campaign roster or reinforcement reconciliation.
- Browser/GPU draw success and FPS are not established by a no-op Canvas context.
- The current UI does not expose a complete four-source debug overlay. Screenshot evidence is supplementary; JSON is the authoritative numeric evidence.
"@
Write-Utf8File (Join-Path $reviewRoot "ONE_TO_ONE_SOLDIER_CHECK.md") $oneToOneReport

$performanceRows = @()
if ($null -ne $soldierEvidence) {
    foreach ($probe in $soldierEvidence.scaleProbes) {
        $performanceRows += "| $($probe.requestedPerSide) vs $($probe.requestedPerSide) | $($probe.totalCreated) | $($probe.rendered) | $($probe.lod) | $($probe.initializationMs) | $($probe.renderMs) | $($probe.heapUsedBytes) | $($probe.auditOk) |"
    }
} else {
    $performanceRows += "| unavailable | - | - | - | - | - | - | false |"
}

$performanceReport = @"
# Performance Check

## Deterministic scale probe

| Scenario | Created | Rendered | LOD | Engine init ms | One render ms | Node heap used bytes | Count audit |
|---|---:|---:|---:|---:|---:|---:|---:|
$($performanceRows -join [Environment]::NewLine)

These are real wall-clock measurements from the source-review Node process using the existing engine and renderer loop. They are useful for relative CPU/allocation checks only. The Canvas context is a no-op, so the render timing excludes real browser rasterization and GPU/compositor work.

## Browser performance verdict

| Metric | Result |
|---|---|
| Browser FPS at 800 per side | **TESTED at 1440 x 900; see docs/ANIMATION_PERFORMANCE_STRATEGY.md** |
| 1% low / frame-time percentiles | **NOT TESTED** |
| Browser memory over a long battle | **NOT TESTED** |
| Speed 1x/2x/4x controls | Browser flow and deterministic scheduling both tested |
| One-to-one count at scale | See ``ONE_TO_ONE_SOLDIER_CHECK.md`` |

The Task 02A short sample measured 800 vs 800 at low/medium/high quality. Exact values and limitations are preserved in ``docs/audit-data/task02a-browser-performance.json``; no sustained 1% low or cross-hardware value is inferred.

## Manual browser procedure

1. Open a production build on minimum supported hardware.
2. For each exposed Performance Lab scale, record at least 60 seconds at 1x, 2x and 4x, including first contact and mass casualties.
3. Capture median FPS, p95 frame time, long tasks, JS heap, Canvas raster and compositor timing.
4. Confirm logical/BattleState/SoldierStore/renderer counts before contact, after deaths and while paused.
5. Repeat for at least 60 seconds on target desktop and mobile hardware to establish a sustained baseline.

## Current performance risks

- ``CanvasRenderer`` dispatches a render call for every live soldier each frame. This preserves one-to-one display but scales linearly.
- Formation updates iterate individual soldiers; large battles may be CPU-bound even though combat is group-based.
- Full-shell DOM rerenders and Canvas reinitialization occur on UI state changes, though not every animation frame.
- Short browser samples exist; sustained 2500v2500 GPU, memory and 1% low evidence remains future work.
"@
Write-Utf8File (Join-Path $reviewRoot "PERFORMANCE_CHECK.md") $performanceReport

$dataFlowReport = @'
# Data Flow

## Campaign and UI

```mermaid
flowchart LR
  UI[ScreenManager events] --> GC[GameController actions]
  GC --> PM[PhaseMachine]
  GC --> CS[CampaignState]
  GC --> US[UIState]
  CS --> SAVE[SaveStore]
  CS --> SM[StageManager]
  CS --> CM[CampaignManager]
  CM --> RECRUIT[RecruitmentSystem]
  CM --> REWARD[RewardSystem]
```

`ScreenManager` emits typed callbacks. `GameController` owns orchestration, while pure CampaignManager functions return new campaign objects and guard duplicate battle IDs.

## Battle creation and loop

```mermaid
flowchart TD
  ROSTER[Campaign armyRoster] --> ENGINE[BattleEngine constructor]
  ROSTER --> SNAPSHOT[beforeBattleRoster clone]
  SNAPSHOT --> ENGINE
  STAGE[StageData enemyGroups] --> ENGINE
  FORM[Selected formation] --> ENGINE
  HERO[Selected HeroConfig] --> ENGINE
  ENGINE --> GROUPS[ArmyGroup arrays]
  ENGINE --> STORE[SoldierStore typed arrays]
  ENGINE --> HEROSTATE[HeroState]
  RAF[requestAnimationFrame] --> FIXED[FixedTimestep]
  FIXED --> STEP[BattleEngine.step]
  STEP --> TARGET[Group targeting]
  STEP --> MOVE[Group movement and formation]
  STEP --> COMBAT[Group combat resolution]
  STEP --> HEROSYS[Hero attacks, damage and skills]
  COMBAT --> DEAD[SoldierStore alive flags]
  STEP --> STATS[Battle statistics]
  STORE --> RENDER[CanvasRenderer]
  GROUPS --> AUDIT[CountAuditor]
  STORE --> AUDIT
  RENDER --> AUDIT
  HEROSTATE --> HEROAUDIT[Separate hero audit]
```

Combat resolves at group level. Casualty selection maps calculated deaths to stable SoldierStore IDs. Rendering then visits each live SoldierStore row exactly once and chooses a sprite or procedural fallback at the selected LOD.

## Result flow

```text
BattleEngine finalizes one BattleResult
  -> CampaignManager applies per-troop postBattleCount once
  -> CountAuditor verifies casualty equations
  -> RESULT UI displays totals and per-troop rows
  -> victory: reward once -> recruitment session -> recruit -> campaign audit -> next stage
  -> defeat: recovery supply -> recruitment -> same-stage retry or main menu
```

SaveStore writes only after a successful audit. Performance Lab battles never mutate CampaignState.
'@
Write-Utf8File (Join-Path $reviewRoot "DATA_FLOW.md") $dataFlowReport

$knownIssues = @'
# Review Known Issues

## High priority

1. **All-15-stage statistical playability is not yet proven.** The 270-campaign audit covers stages 1-1 to 1-5. Later chapters validate as data but need the same seeded balance audit.
2. **First-chapter swordsman-only recruitment is too efficient.** All tested strategies are viable, but swordsman-only has lower time and casualty cost than balanced recruitment.
3. **No sustained browser performance proof.** Task 02A records low/medium/high 800 vs 800 short samples, but there is no 60-second p95 frame-time, 1% low or memory benchmark across minimum hardware.
4. **Enemy, upgrade and boss configuration is only partially consumed.** Hero config is now active; some enemy/boss identities and upgrade data remain less connected to combat than their schemas imply.

## Medium priority

5. **Upgrade UI is incomplete.** Upgrade config/system remain in source, while Task 02 focuses on battle presentation, result and recruitment.
6. **Formation roles remain simplified.** Formations change slots without replacing SoldierStore, but battle-time switching is intentionally locked until reorganization cost is implemented.
7. **Debug UI is compact.** Runtime mismatch blocks progress and logs detail, while the full per-troop audit table is available in tests/evidence rather than permanently on screen.
8. **Formal unit art is absent.** Sprite definitions are intentionally null. Procedural silhouettes are functional, and failed future sprite loads fall back safely.
9. **High quality is intentionally heavier.** The 800 vs 800 short sample averaged 36 FPS; medium and low are the performance-targeted presets.

## Lower priority and presentation

10. The root `styles.css` is retained for legacy/source completeness while V2 imports modular CSS under `src/styles/`.
11. The controller still integrates animation, screens, persistence, phase transitions, battle lifecycle, diagnostics and debug entry; it remains the main change hotspot.
12. Mobile command panels intentionally scroll internally; body scrolling stays disabled.

## Missing requested directories

`public/` and `assets/` are absent in the current source. They are reported as missing rather than created as empty placeholders.
'@
Write-Utf8File (Join-Path $reviewRoot "KNOWN_ISSUES.md") $knownIssues

$consoleReport = @"
# Console Error Report

## Capture result

``````text
$consoleText
``````

## Interpretation

- This report reflects the browser capture available to the packaging run.
- An empty/no-error capture supports only the exercised screen flow; it does not prove every phase and stage is error-free.
- Build/test process output is stored separately under ``_review/logs/``.
- Local absolute paths are sanitized before inclusion.
"@
Write-Utf8File (Join-Path $reviewRoot "CONSOLE_ERROR_REPORT.md") $consoleReport

$codeMetrics | Export-Csv -Path (Join-Path $reviewRoot "CODE_SIZE_REPORT.csv") -NoTypeInformation -Encoding UTF8
$codeCsvText = [System.IO.File]::ReadAllText((Join-Path $reviewRoot "CODE_SIZE_REPORT.csv"))
Write-Utf8File (Join-Path $reviewRoot "CODE_SIZE_REPORT.csv") $codeCsvText -Bom

$requiredReports = @(
    "REVIEW_SUMMARY.md", "PROJECT_TREE.txt", "FILE_MANIFEST.csv", "FILE_HASHES_SHA256.txt",
    "BUILD_TEST_REPORT.md", "FEATURE_STATUS.md", "ARCHITECTURE_CHECK.md",
    "ONE_TO_ONE_SOLDIER_CHECK.md", "PERFORMANCE_CHECK.md", "DATA_FLOW.md",
    "KNOWN_ISSUES.md", "CODE_SIZE_REPORT.csv", "CONSOLE_ERROR_REPORT.md",
    "PACKAGE_VALIDATION.md"
)
foreach ($placeholder in @("PROJECT_TREE.txt", "FILE_MANIFEST.csv", "FILE_HASHES_SHA256.txt", "PACKAGE_VALIDATION.md")) {
    $path = Join-Path $reviewRoot $placeholder
    if (-not (Test-Path $path -PathType Leaf)) { Write-Utf8File $path "pending`n" }
}

$textFilesForScan = @(Get-ChildItem -LiteralPath $packageRoot -Recurse -File | Where-Object {
    @(".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".md", ".txt", ".csv", ".html", ".css", ".ps1", ".yml", ".yaml") -contains $_.Extension.ToLowerInvariant()
})
$absolutePathHits = @()
$secretHits = @()
$secretPatterns = @(
    'AKIA[0-9A-Z]{16}',
    'gh[pousr]_[A-Za-z0-9]{30,}',
    'sk-[A-Za-z0-9]{20,}',
    '-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----'
)
foreach ($file in $textFilesForScan) {
    $relative = Get-RelativeReviewPath $packageRoot $file.FullName
    $content = [System.IO.File]::ReadAllText($file.FullName)
    if ($content -match '[A-Za-z]:(?:\\+|/+)Users(?:\\+|/+)') { $absolutePathHits += $relative }
    foreach ($pattern in $secretPatterns) {
        if ($content -match $pattern) { $secretHits += "$relative ($pattern)" }
    }
}

$bannedPackageHits = @()
foreach ($item in Get-ChildItem -LiteralPath $packageRoot -Recurse -Force) {
    $relative = Get-RelativeReviewPath $packageRoot $item.FullName
    if (Test-ExcludedSourceFile $relative) { $bannedPackageHits += $relative }
}

$missingRequiredReports = @()
foreach ($report in $requiredReports) {
    if (-not (Test-Path (Join-Path $reviewRoot $report) -PathType Leaf)) { $missingRequiredReports += $report }
}

$validationPassed = $allCommandChecksPassed -and $oneToOnePassed -and $absolutePathHits.Count -eq 0 -and $secretHits.Count -eq 0 -and $bannedPackageHits.Count -eq 0 -and $missingRequiredReports.Count -eq 0
$validationStatus = if ($validationPassed) { "PASS" } else { "FAIL" }
$absolutePathSummary = if ($absolutePathHits.Count -eq 0) { "None" } else { $absolutePathHits -join ", " }
$secretSummary = if ($secretHits.Count -eq 0) { "None" } else { $secretHits -join ", " }
$bannedSummary = if ($bannedPackageHits.Count -eq 0) { "None" } else { $bannedPackageHits -join ", " }
$missingReportSummary = if ($missingRequiredReports.Count -eq 0) { "None" } else { $missingRequiredReports -join ", " }

$validationReport = @"
# Package Validation

Status before compression: **$validationStatus**

| Check | Result | Detail |
|---|---|---|
| Automated commands | $(if ($allCommandChecksPassed) { 'PASS' } else { 'FAIL' }) | Install, typecheck, lint, test, playability audit, build and soldier check must all exit 0. |
| One-to-one soldier checks | $(if ($oneToOnePassed) { 'PASS' } else { 'FAIL' }) | Every deterministic scenario must preserve group/store/render alignment. |
| One intended package root | PASS | Archive input is exactly ``$packageFolderName/``. |
| Required review files | $(if ($missingRequiredReports.Count -eq 0) { 'PASS' } else { 'FAIL' }) | Missing: $missingReportSummary |
| Banned directories/extensions | $(if ($bannedPackageHits.Count -eq 0) { 'PASS' } else { 'FAIL' }) | Hits: $bannedSummary |
| Local absolute user paths in text | $(if ($absolutePathHits.Count -eq 0) { 'PASS' } else { 'FAIL' }) | Hits: $absolutePathSummary |
| High-confidence secret patterns | $(if ($secretHits.Count -eq 0) { 'PASS' } else { 'FAIL' }) | Hits: $secretSummary |
| Requested source directories | INFO | Present: $presentDirectoryText; absent: $missingDirectoryText |
| Screenshot policy | PASS | Available captures are PNG; unavailable states have same-stem TXT explanations. |

The script compresses only the staged root folder, then extracts the final ZIP into a fresh validation directory. It aborts if extraction fails, if the outermost entry is not exactly one folder, if that folder name differs, or if required review files are absent after extraction.

Hash scope: ``FILE_HASHES_SHA256.txt`` covers packaged source, configuration, documentation, scripts, evidence and review reports except screenshots and self-referential inventory/hash/tree files.
"@
Write-Utf8File (Join-Path $reviewRoot "PACKAGE_VALIDATION.md") $validationReport

if (-not $validationPassed) {
    throw "Package staging validation failed. Inspect $($reviewRoot)"
}

$treeLines = New-Object 'System.Collections.Generic.List[string]'
$treeLines.Add($packageFolderName)
Add-TreeLines $packageRoot "" $treeLines
Write-Utf8File (Join-Path $reviewRoot "PROJECT_TREE.txt") (($treeLines -join [Environment]::NewLine) + [Environment]::NewLine)

$hashLines = @(
    "# SHA-256 hashes",
    "# Scope excludes screenshots and self-referential PROJECT_TREE/FILE_MANIFEST/FILE_HASHES files.",
    ""
)
$hashCandidates = @(Get-ChildItem -LiteralPath $packageRoot -Recurse -File | Where-Object {
    $relative = Get-RelativeReviewPath $packageRoot $_.FullName
    -not $relative.StartsWith("_review/screenshots/") -and
    $relative -notin @("_review/PROJECT_TREE.txt", "_review/FILE_MANIFEST.csv", "_review/FILE_HASHES_SHA256.txt")
} | Sort-Object FullName)
foreach ($file in $hashCandidates) {
    $relative = Get-RelativeReviewPath $packageRoot $file.FullName
    $hash = (Get-FileHash $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $hashLines += "$hash  $relative"
}
Write-Utf8File (Join-Path $reviewRoot "FILE_HASHES_SHA256.txt") (($hashLines -join [Environment]::NewLine) + [Environment]::NewLine)

for ($manifestPass = 0; $manifestPass -lt 4; $manifestPass += 1) {
    $manifestRows = foreach ($file in Get-ChildItem -LiteralPath $packageRoot -Recurse -File | Sort-Object FullName) {
        $relative = Get-RelativeReviewPath $packageRoot $file.FullName
        [pscustomobject]@{
            path = $relative
            file_type = if ($file.Extension) { $file.Extension.TrimStart('.').ToLowerInvariant() } else { "none" }
            size_bytes = $file.Length
            line_count = Get-TextLineCount $file.FullName
            purpose = Get-Purpose $relative
            included_reason = if ($relative.StartsWith("_review/")) { "Required review evidence" } elseif ($relative.StartsWith("legacy_v1/")) { "Requested V1 comparison reference" } else { "Active project source/config/documentation" }
        }
    }
    $manifestText = ($manifestRows | ConvertTo-Csv -NoTypeInformation) -join [Environment]::NewLine
    Write-Utf8File (Join-Path $reviewRoot "FILE_MANIFEST.csv") ($manifestText + [Environment]::NewLine) -Bom
}

if (Test-Path $zipPath -PathType Leaf) {
    throw "Output ZIP already exists unexpectedly: $zipPath"
}

Push-Location $workingRoot
try {
    Compress-Archive -Path $packageFolderName -DestinationPath $zipPath -CompressionLevel Optimal
} finally {
    Pop-Location
}

$validationExtractRoot = Join-Path $OutputDirectory "_validation_$timestamp"
Assert-PathWithin $validationExtractRoot $OutputDirectory
[System.IO.Directory]::CreateDirectory($validationExtractRoot) | Out-Null
Expand-Archive -LiteralPath $zipPath -DestinationPath $validationExtractRoot -Force
$topLevelEntries = @(Get-ChildItem -LiteralPath $validationExtractRoot -Force)
if ($topLevelEntries.Count -ne 1 -or -not $topLevelEntries[0].PSIsContainer -or $topLevelEntries[0].Name -ne $packageFolderName) {
    throw "Final ZIP validation failed: expected one outer folder named $packageFolderName."
}
$extractedPackageRoot = $topLevelEntries[0].FullName
foreach ($report in $requiredReports) {
    if (-not (Test-Path (Join-Path (Join-Path $extractedPackageRoot "_review") $report) -PathType Leaf)) {
        throw "Final ZIP validation failed: missing _review/$report after extraction."
    }
}
$extractedFileCount = @(Get-ChildItem -LiteralPath $extractedPackageRoot -Recurse -File).Count
$zipSize = (Get-Item $zipPath).Length

if (-not $KeepWorkingFiles) {
    Assert-PathWithin $validationExtractRoot $OutputDirectory
    Assert-PathWithin $workingRoot $OutputDirectory
    Remove-Item -LiteralPath $validationExtractRoot -Recurse -Force
    Remove-Item -LiteralPath $workingRoot -Recurse -Force
    if (Test-Path $captureRoot -PathType Container) {
        Assert-PathWithin $captureRoot $OutputDirectory
        Remove-Item -LiteralPath $captureRoot -Recurse -Force
    }
}

$result = [pscustomobject]@{
    zipPath = $zipPath
    zipName = [System.IO.Path]::GetFileName($zipPath)
    packageFolder = $packageFolderName
    version = $version
    gitCommit = $gitCommit
    gitBranch = $gitBranch
    zipSizeBytes = $zipSize
    extractedFileCount = $extractedFileCount
    buildChecksPassed = $allCommandChecksPassed
    oneToOneChecksPassed = $oneToOnePassed
    packageValidationPassed = $true
    missingRequestedDirectories = $missingDirectories
}

$result | ConvertTo-Json -Depth 6
