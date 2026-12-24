param([ValidateSet('help', 'setup', 'app', 'keyboard', 'check', 'package')][string]$Task = 'app')
. (Join-Path $PSScriptRoot 'toolchain.ps1')
if ($Task -eq 'help') {
    Write-Host 'moti.cmd setup | app | keyboard | check | package'
    exit 0
}
if ($Task -eq 'setup') { & (Join-Path $PSScriptRoot 'setup.ps1'); exit $LASTEXITCODE }
Assert-MotiToolchain

function Invoke-FrontNpm {
    param([string]$Script)
    Push-Location (Join-Path $MotiRoot 'front')
    try { Invoke-MotiCommand $MotiNode @($MotiNpm, 'run', $Script) }
    finally { Pop-Location }
}

switch ($Task) {
    'app' { Invoke-FrontNpm 'dev' }
    'package' { Invoke-FrontNpm 'package' }
    'check' {
        Invoke-FrontNpm 'check'
        Invoke-FrontNpm 'test'
        Push-Location (Join-Path $MotiRoot 'keyboard-detect')
        try {
            Invoke-MotiCommand $MotiUv @('run', '--locked', '--managed-python', '--extra', 'web', 'python', '-m', 'unittest', 'discover', '-s', 'tests')
            Invoke-MotiCommand $MotiUv @('run', '--locked', '--managed-python', '--extra', 'web', 'python', 'scripts/check_environment.py')
        }
        finally { Pop-Location }
    }
    'keyboard' {
        Push-Location (Join-Path $MotiRoot 'keyboard-detect')
        try {
            Invoke-MotiCommand $MotiUv @('run', '--locked', '--managed-python', '--extra', 'web', 'python', 'keylog/examples/live_console_test.py')
        } finally { Pop-Location }
    }
}
