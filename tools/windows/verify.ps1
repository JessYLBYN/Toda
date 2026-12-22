# Only run on a clean, disposable Windows runner, never over an existing user installation.
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'Toda Desktop'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'Toda.lnk'
$packages = @(Get-ChildItem 'output/Toda-*-Windows-x64.msi')
if ($packages.Count -ne 1 -or (Test-Path $dir) -or (Test-Path $shortcut) -or $env:GITHUB_ACTIONS -ne 'true') {
    throw 'A clean runner and exactly one MSI are required.'
}
$msi = $packages[0].FullName
$manifest = Get-Content 'release.json' -Raw | ConvertFrom-Json
$label = if ($null -eq $manifest.preview) {
    "v$($manifest.version)-unsigned-test"
} else {
    "v$($manifest.version)-preview.$($manifest.preview)"
}
if ($packages[0].Name -ne "Toda-$label-Windows-x64.msi") {throw 'Unexpected unsigned MSI filename'}
function Invoke-TodaInstaller([string]$operation) {
    $log = Join-Path $env:RUNNER_TEMP "toda-$operation.log"
    $run = Start-Process msiexec.exe -ArgumentList "/$operation `"$msi`" /qn /norestart /l*v `"$log`"" -Wait -PassThru
    if ($run.ExitCode -ne 0) {
        Select-String -Path $log -Pattern 'Return value 3|Error [0-9]{4}' -Context 4,0 | Select-Object -First 6
        throw "MSI $operation failed with code $($run.ExitCode)"
    }
}
Invoke-TodaInstaller i
try {
    if (!(Test-Path $shortcut)) {throw 'Missing Start menu shortcut'}
    $installed = Get-Content "$dir\app\release.json" -Raw | ConvertFrom-Json
    if ($installed.version -ne $manifest.version -or $installed.preview -ne $manifest.preview) {throw 'Wrong version'}
    $target = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath
    if ($target -ne "$dir\Toda.exe") {throw 'Incorrect shortcut target'}
    if ((Get-Item $target).VersionInfo.ProductVersion -ne $label) {throw 'Wrong executable build label'}
    if ((Get-FileHash "$dir\Toda.ico").Hash -ne (Get-FileHash 'assets/notch/icons/Toda.ico').Hash) {
        throw 'Installed Toda icon does not match the packaged artwork'
    }
    Write-Host 'PASS MSI installation, version and Start menu entry'
    $run = Start-Process $target -ArgumentList '--smoke-test' -PassThru -NoNewWindow
    if (!$run.WaitForExit(65000)) { $run.Kill(); throw 'Timed out starting Toda' }
    if ($run.ExitCode -ne 0) {throw "Toda smoke test failed with exit code $($run.ExitCode)"}
    Write-Host 'PASS packaged service, WebView2, onboarding, home and collapse'
} finally {
    Invoke-TodaInstaller x
}
if ((Test-Path "$dir\Toda.exe") -or (Test-Path $shortcut)) {throw 'Uninstall left an executable or shortcut'}
Write-Host 'PASS uninstall'
