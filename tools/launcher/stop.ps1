# EDITOR AI ning yashirin serverini to'xtatadi (faqat start.vbs ishga tushirgan "vite preview" ni).
# Terminalda ishlayotgan dasturchi serveri (npm run dev) tegilmaydi.
param([int]$Port = 5173)
$ErrorActionPreference = "SilentlyContinue"
$stopped = 0
$listeners = Get-NetTCPConnection -LocalPort $Port -State Listen | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($procId in $listeners) {
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$procId"
  if ($proc -and $proc.CommandLine -match "vite\.js`"?\s+preview") {
    # Ota cmd jarayoni bilan birga (oyna yo'q, u faqat jurnalni yozadi)
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)"
    if ($parent -and $parent.Name -eq "cmd.exe" -and $parent.CommandLine -match "vite\.js") { & taskkill.exe /PID $parent.ProcessId /T /F 2>$null | Out-Null }
    & taskkill.exe /PID $procId /T /F 2>$null | Out-Null
    $stopped++
  }
}
if ($stopped -gt 0) { Write-Output "EDITOR AI to'xtatildi." } else { Write-Output "EDITOR AI serveri ishlamayapti." }
