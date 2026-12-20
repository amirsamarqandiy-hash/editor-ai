# EDITOR AI ni terminalsiz ishlatish uchun o'rnatadi:
#  1) Ish stolida "EDITOR AI" yorlig'i - bosilsa server (kerak bo'lsa) yashirin ishga tushadi va brauzer ochiladi.
#  2) Ish stolida "EDITOR AI - to'xtatish" yorlig'i.
#  3) Windows'ga kirganda server o'zi yashirin ishga tushadi (Vazifalar rejalashtiruvchisi: "EDITOR AI").
# Olib tashlash: tools\launcher\uninstall.ps1
$ErrorActionPreference = "Stop"
$launcher = $PSScriptRoot
$start = Join-Path $launcher "start.vbs"
$stop = Join-Path $launcher "stop.ps1"
$wscript = Join-Path $env:WINDIR "System32\wscript.exe"
$powershell = Join-Path $env:WINDIR "System32\WindowsPowerShell\v1.0\powershell.exe"
$desktop = [Environment]::GetFolderPath("Desktop")
$shell = New-Object -ComObject WScript.Shell

$link = $shell.CreateShortcut((Join-Path $desktop "EDITOR AI.lnk"))
$link.TargetPath = $wscript
$link.Arguments = "`"$start`""
$link.WorkingDirectory = $launcher
$link.Description = "EDITOR AI - video muharrir"
$link.IconLocation = "$env:WINDIR\System32\imageres.dll,18"
try { $link.Save() } catch { Write-Output "Yorliqni saqlab bo'lmadi: $($_.Exception.Message)" }

$link = $shell.CreateShortcut((Join-Path $desktop "EDITOR AI - to'xtatish.lnk"))
$link.TargetPath = $powershell
$link.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$stop`""
$link.WorkingDirectory = $launcher
$link.Description = "EDITOR AI serverini to'xtatish"
$link.IconLocation = "$env:WINDIR\System32\imageres.dll,93"
try { $link.Save() } catch { Write-Output "Yorliqni saqlab bo'lmadi: $($_.Exception.Message)" }

# Kirishda ishga tushish: faqat shu foydalanuvchi uchun, administrator huquqisiz
$action = New-ScheduledTaskAction -Execute $wscript -Argument "`"$start`" /noopen" -WorkingDirectory $launcher
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
# Kirgandan 30 soniya keyin: kompyuter yuklanayotganda unga og'irlik qilmaydi
$trigger.Delay = "PT30S"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
Register-ScheduledTask -TaskName "EDITOR AI" -Action $action -Trigger $trigger -Settings $settings -Description "EDITOR AI serverini Windows'ga kirganda yashirin ishga tushiradi" -Force | Out-Null

Write-Output "Tayyor: Windows'ga kirganda EDITOR AI serveri o'zi ishga tushadi (manzil: http://localhost:5173)."
# Yorliqlar haqiqatan yaratilganini tekshirish (ba'zi muhitlarda ish stoliga yozish taqiqlangan bo'ladi)
if (Test-Path -LiteralPath (Join-Path $desktop "EDITOR AI.lnk")) {
  Write-Output "Ish stolida 'EDITOR AI' yorlig'i yaratildi."
} else {
  Write-Output "Ish stoliga yorliq yozib bo'lmadi: ilovani brauzerda http://localhost:5173 manzilidan oching."
}
