# Installs the finished .exe, opens and attacks the app, then uninstalls it. Only on a throwaway PC.
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This test installs software, so it runs only on GitHub.' }
$ErrorActionPreference = 'Stop'; $name = 'BookMeleon'
$setup = @(Get-ChildItem dist\*.exe)[0]; "Installer: $($setup.Name) $([Math]::Round($setup.Length / 1MB, 1)) MB"
Start-Process $setup.FullName '/S' -Wait
$u = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName -like "$name*"
if (-not $u) { throw 'It is not in the installed apps list.' }; "Installed: $($u.DisplayName) by $($u.Publisher)"
$exe = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Filter "$name.exe" | Select-Object -First 1; $res = Join-Path (Split-Path $exe.FullName) 'resources'; $asar = Join-Path $res 'app.asar'; $data = "$env:APPDATA\$name"
foreach ($f in 'bridge\bookmeleon-bridge.exe', 'connector\manifest.json') { if (-not (Test-Path (Join-Path $res $f))) { throw "Missing: $f" } }
function Close-App { Get-Process $name -ErrorAction Ignore | Stop-Process -Force; Start-Sleep 2 }
$p = Start-Process $exe.FullName -PassThru; Start-Sleep 10
if ($p.HasExited) { throw 'The installed app closed by itself.' }; if (-not (Test-Path "$data\library.db")) { throw 'The installed app made no library.' }; 'The installed app opens, stays open and makes its library'
if (Get-NetTCPConnection -State Established -ErrorAction Ignore | Where-Object { $_.OwningProcess -in (Get-Process $name).Id -and $_.RemoteAddress -notin '127.0.0.1', '::1' }) { throw 'The app contacted the internet before the user allowed it.' }; 'No internet connection before the user allows it'
Close-App
# Attacks. Each one has to fail.
$p = Start-Process $exe.FullName '--remote-debugging-port=9333' -PassThru; Start-Sleep 6
if (Get-NetTCPConnection -LocalPort 9333 -State Listen -ErrorAction Ignore) { throw 'The app can be remote controlled.' }; if (-not $p.HasExited) { throw 'The app stayed open with a remote control door.' }; 'Refuses to be remote controlled'; Close-App
$mark = "$env:TEMP\bs-planted.txt"; $env:ELECTRON_RUN_AS_NODE = '1'; $p = Start-Process $exe.FullName @('-e', "`"require('fs').writeFileSync(process.env.TEMP+'/bs-planted.txt','x')`"") -PassThru; Start-Sleep 5; Remove-Item Env:ELECTRON_RUN_AS_NODE
if (Test-Path $mark) { throw 'The app runs any code it is given.' }; 'Cannot be used to run other code'; Close-App
$was = [IO.File]::ReadAllBytes($asar); $bytes = [byte[]]$was.Clone(); $i = [Text.Encoding]::ASCII.GetString($bytes).IndexOf('requestSingleInstanceLock'); if ($i -lt 0) { throw 'The place to change was not found.' }; $bytes[$i] = 82; [IO.File]::WriteAllBytes($asar, $bytes)
$p = Start-Process $exe.FullName -PassThru; Start-Sleep 8; if (-not $p.HasExited) { throw 'A changed app still opens.' }; 'A changed app does not open'; Close-App; [IO.File]::WriteAllBytes($asar, $was)
$p = Start-Process $exe.FullName -PassThru; Start-Sleep 8; if ($p.HasExited) { throw 'The restored app does not open.' }; 'Opens again once it is whole'; Close-App
# An update from inside the app: the same installer, without questions, while the app is open. The library, the choices and the startup entry have to stay.
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; if (-not (Test-Path $run)) { New-Item $run -Force | Out-Null }; Set-ItemProperty $run $name 'kept'
$p = Start-Process $exe.FullName -PassThru; Start-Sleep 6; $old = (Get-Item $exe.FullName).CreationTimeUtc; $born = (Get-Item "$data\library.db").CreationTimeUtc; $time = [Diagnostics.Stopwatch]::StartNew()
$i = Start-Process $setup.FullName '--updated', '/S', '--force-run' -PassThru; if (-not $i.WaitForExit(120000)) { throw 'The update did not finish.' }; if ($i.ExitCode) { throw "The update ended with $($i.ExitCode)." }
for ($k = 0; $k -lt 20 -and -not (Get-Process $name -ErrorAction Ignore | Where-Object StartTime -gt $p.StartTime.AddSeconds(5)); $k++) { Start-Sleep 1 }
if (-not $p.HasExited) { throw 'The old version is still running.' }; if (-not (Get-Process $name -ErrorAction Ignore)) { throw 'The app did not open again after the update.' }
if ((Get-Item $exe.FullName).CreationTimeUtc -eq $old) { throw 'The update replaced nothing.' }; if ((Get-Item "$data\library.db").CreationTimeUtc -ne $born) { throw 'The update made a new library.' }; if ((Get-Item $run).GetValue($name) -ne 'kept') { throw 'The update removed the startup entry.' }
"Updated by itself in $([int]$time.Elapsed.TotalSeconds) s and opened again, with the same library"; Close-App
# As if every option was used: uninstalling must take all of it away, but keep the library.
$left = @('HKCU:\Software\Classes\CLSID\{7B0F3E0B-5E0C-4C6B-9A53-1E7B5B0E6C41}') + ('Google\Chrome', 'Chromium', 'Microsoft\Edge', 'BraveSoftware\Brave-Browser', 'Vivaldi' | ForEach-Object { "HKCU:\Software\$_\NativeMessagingHosts\com.ftfxtechsolutions.bookmeleon" })
foreach ($k in $left) { New-Item $k -Force | Out-Null }
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; if (-not (Test-Path $run)) { New-Item $run -Force | Out-Null }; Set-ItemProperty $run $name "`"$($exe.FullName)`" --hidden"
$cmd = $u.UninstallString -replace '^"([^"]+)".*$', '$1'; Start-Process $cmd '/currentuser /S' -Wait
for ($i = 0; $i -lt 30 -and (Test-Path $exe.FullName); $i++) { Start-Sleep 1 }; Start-Sleep 2
if (Test-Path $exe.FullName) { throw 'The app is still there after uninstalling.' }
foreach ($k in $left) { if (Test-Path $k) { throw "Left behind: $k" } }; if ((Get-Item $run).GetValue($name)) { throw 'The startup entry was left behind.' }
if (-not (Test-Path "$data\library.db")) { throw 'A silent uninstall deleted the library.' }; 'Uninstalled cleanly, and the library was kept'
"SHA-256 $((Get-FileHash $setup).Hash.ToLower())"
