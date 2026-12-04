# Run ONCE in an elevated (Administrator) PowerShell:
#   powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\scripts\defender-exclusions.ps1" [-CodeRoot <path>]
# Stops Defender real-time scanning from slowing npm install, git, node/tsserver and Claude hooks.
# -CodeRoot is the folder that holds your repositories (default: $env:USERPROFILE\code).
param([string]$CodeRoot = "$env:USERPROFILE\code")
$paths = @($CodeRoot, "$env:USERPROFILE\.claude", "$env:USERPROFILE\.vscode\extensions", "$env:APPDATA\npm-cache", "$env:LOCALAPPDATA\npm-cache")
$procs = @("node.exe","git.exe","Code.exe","claude.exe")
foreach($p in $paths){ if(Test-Path $p){ Add-MpPreference -ExclusionPath $p; "path excluded: $p" } }
foreach($x in $procs){ Add-MpPreference -ExclusionProcess $x; "process excluded: $x" }
(Get-MpPreference).ExclusionPath
