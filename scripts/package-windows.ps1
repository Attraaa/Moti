. (Join-Path $PSScriptRoot 'toolchain.ps1')
Assert-MotiToolchain

$packageOutput = Join-Path $MotiRoot 'front/release'
$packageCacheRoot = [IO.Path]::GetFullPath((Join-Path $MotiRoot 'front/.moti-cache'))
$packageStage = Join-Path $packageCacheRoot ('package-' + [Guid]::NewGuid().ToString('N'))
$packageSucceeded = $false

Write-Host '[1/4] Building and checking the bundled keyboard analyzer...'
& (Join-Path $PSScriptRoot 'package-keyboard.ps1')

Push-Location (Join-Path $MotiRoot 'front')
try {
    Write-Host '[2/4] Building the app...'
    Invoke-MotiCommand $MotiNode @($MotiNpm, 'run', 'build')
    # build.beforeBuild leaves node_modules out of the package: main and preload may only import Electron and Node built-ins.
    $builtins = (& $MotiNode -p "require('node:module').builtinModules.join(',')") -split ','
    $runtimeImports = Get-ChildItem -Path 'dist-electron\*' -Include '*.js', '*.cjs', '*.mjs' -File |
        Select-String -AllMatches -Pattern '(?:(?<!["''])\bfrom\s*|\brequire\(\s*|\bimport\(\s*)["'']([^"''.][^"'']*)["'']' |
        ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value } |
        Where-Object { $_ -ne 'electron' -and -not $_.StartsWith('node:') -and $builtins -notcontains $_ } |
        Sort-Object -Unique
    if ($runtimeImports) {
        throw "dist-electron imports packages at run time, but the package carries no node_modules: $($runtimeImports -join ', ')"
    }
    Write-Host '[3/4] Putting the app folder together...'
    # A fresh stage avoids overwriting app.asar files held by an app or Windows scanner.
    # Reuse the locked, installed Electron distribution instead of zip extraction/rename.
    Invoke-MotiCommand $MotiNode @('node_modules/electron-builder/cli.js', '--win', '--x64',
        "--config.directories.output=$packageStage", '--config.electronDist=node_modules/electron/dist')
    Write-Host '[4/4] Compressing it into a zip...'
    # One top folder, so extracting anywhere leaves a single Moti folder that can be moved or deleted as a whole.
    Rename-Item -LiteralPath (Join-Path $packageStage 'win-unpacked') -NewName 'Moti'
    $archiveName = 'Moti-' + (Get-Content package.json -Raw -Encoding UTF8 | ConvertFrom-Json).version + '-windows-x64.zip'
    $archive = Join-Path $packageStage $archiveName
    Invoke-MotiCommand (Join-Path $env:SystemRoot 'System32/tar.exe') @('--format', 'zip', '--options', 'zip:hdrcharset=UTF-8',
        '-c', '-f', $archive, '-C', $packageStage, 'Moti')
    New-Item -ItemType Directory -Force -Path $packageOutput | Out-Null
    Move-Item -LiteralPath $archive -Destination (Join-Path $packageOutput $archiveName) -Force
    $packageSucceeded = $true
    Write-Host "Package complete: $(Join-Path $packageOutput $archiveName)"
}
finally {
    Pop-Location
    if ($packageSucceeded) {
        $resolvedPackageStage = [IO.Path]::GetFullPath($packageStage)
        if (-not $resolvedPackageStage.StartsWith($packageCacheRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Refusing to clean a package stage outside the project cache.'
        }
        try { Remove-Item -LiteralPath $resolvedPackageStage -Recurse -Force -ErrorAction Stop }
        catch { Write-Warning "The zip is complete; Windows still holds a temporary build file in $resolvedPackageStage" }
    }
}
