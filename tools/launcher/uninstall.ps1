# install.ps1 qilgan ishlarni bekor qiladi: avtostart vazifasi va ish stolidagi yorliqlar o'chiriladi, server to'xtatiladi.
$ErrorActionPreference = "SilentlyContinue"
Unregister-ScheduledTask -TaskName "EDITOR AI" -Confirm:$false
$desktop = [Environment]::GetFolderPath("Desktop")
Remove-Item -LiteralPath (Join-Path $desktop "EDITOR AI.lnk")
Remove-Item -LiteralPath (Join-Path $desktop "EDITOR AI - to'xtatish.lnk")
& (Join-Path $PSScriptRoot "stop.ps1")
Write-Output "EDITOR AI avtostarti va yorliqlari olib tashlandi."
