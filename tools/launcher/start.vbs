' EDITOR AI ni terminal oynasisiz ishga tushiradi.
'
' - Server allaqachon ishlayotgan bo'lsa, faqat brauzerni ochadi.
' - Aks holda: kerak bo'lsa sahifani yig'adi (vite build), keyin yengil serverni (vite preview)
'   yashirin holda ishga tushiradi va tayyor bo'lishini kutadi.
' - /noopen - brauzer ochilmaydi (kompyuter yoqilganda avtomatik ishga tushish uchun).
' - /port=NNNN - boshqa port (sinov uchun; odatda 5173).
'
' Jurnallar: %USERPROFILE%\editora-data\logs\server.log va build.log
Option Explicit

Dim PORT
PORT = 5173
Dim sh, fso, root, url, logDir, noOpen, i, node, vite

Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

' tools\launcher\start.vbs -> loyiha papkasi
root = fso.GetParentFolderName(fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName)))
noOpen = False
For i = 0 To WScript.Arguments.Count - 1
  If LCase(WScript.Arguments(i)) = "/noopen" Then noOpen = True
  If LCase(Left(WScript.Arguments(i), 6)) = "/port=" Then PORT = CInt(Mid(WScript.Arguments(i), 7))
Next
url = "http://localhost:" & PORT & "/"
vite = root & "\node_modules\vite\bin\vite.js"

logDir = sh.ExpandEnvironmentStrings("%USERPROFILE%") & "\editora-data"
If Not fso.FolderExists(logDir) Then fso.CreateFolder logDir
logDir = logDir & "\logs"
If Not fso.FolderExists(logDir) Then fso.CreateFolder logDir

If Not IsUp() Then
  node = FindNode()
  If node = "" Then
    MsgBox "Node.js topilmadi. EDITOR AI ishga tushmadi.", vbExclamation, "EDITOR AI"
    WScript.Quit 1
  End If
  If Not fso.FileExists(vite) Then
    MsgBox "Loyiha kutubxonalari o'rnatilmagan (node_modules yo'q).", vbExclamation, "EDITOR AI"
    WScript.Quit 1
  End If

  If NeedsBuild() Then
    ' Sahifani yig'ish (bir martalik, kod o'zgarganda qaytariladi); oyna ko'rinmaydi
    sh.CurrentDirectory = root
    sh.Run "cmd /c """"" & node & """ """ & vite & """ build > """ & logDir & "\build.log"" 2>&1""", 0, True
    If Not fso.FileExists(root & "\dist\index.html") Then
      MsgBox "Sahifani yig'ishda xato. Jurnal: " & logDir & "\build.log", vbExclamation, "EDITOR AI"
      WScript.Quit 1
    End If
  End If

  sh.CurrentDirectory = root
  sh.Run "cmd /c """"" & node & """ """ & vite & """ preview --port " & PORT & " --strictPort > """ & logDir & "\server.log"" 2>&1""", 0, False

  ' Server tayyor bo'lishini kutish (90 soniyagacha: sekin kompyuterda ham yetadi)
  For i = 1 To 90
    WScript.Sleep 1000
    If IsUp() Then Exit For
  Next
  If Not IsUp() Then
    MsgBox "Server ishga tushmadi. Jurnal: " & logDir & "\server.log", vbExclamation, "EDITOR AI"
    WScript.Quit 1
  End If
End If

If Not noOpen Then sh.Run url

' ---------- Yordamchilar ----------

' Server javob beryaptimi?
' Diqqat: "On Error Resume Next" da If shartidagi xato Then qismini bajarib yuboradi -
' shuning uchun holat avval o'zgaruvchiga olinadi (xato bo'lsa 0 bo'lib qoladi).
Function IsUp()
  Dim http, status
  status = 0
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 1000, 1000, 2000, 2000
  http.open "GET", url, False
  http.send
  status = http.status
  If Err.Number <> 0 Then status = 0
  Err.Clear
  On Error GoTo 0
  IsUp = (status = 200)
End Function

' node.exe ning to'liq yo'li (PATH yoki odatiy o'rnatish joyi)
Function FindNode()
  Dim exec, line, candidate
  FindNode = ""
  On Error Resume Next
  Set exec = sh.Exec("cmd /c where node")
  If Err.Number = 0 Then
    Do While Not exec.StdOut.AtEndOfStream
      line = Trim(exec.StdOut.ReadLine())
      If FindNode = "" And LCase(Right(line, 8)) = "node.exe" And fso.FileExists(line) Then FindNode = line
    Loop
  End If
  Err.Clear
  On Error GoTo 0
  If FindNode <> "" Then Exit Function
  candidate = sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
  If fso.FileExists(candidate) Then FindNode = candidate
End Function

' Sahifa hali yig'ilmagan yoki src, index.html va boshqalar undan keyin o'zgargan bo'lsa - qayta yig'ish kerak
Function NeedsBuild()
  Dim built
  NeedsBuild = True
  If Not fso.FileExists(root & "\dist\index.html") Then Exit Function
  built = fso.GetFile(root & "\dist\index.html").DateLastModified
  If fso.GetFile(root & "\index.html").DateLastModified > built Then Exit Function
  If fso.GetFile(root & "\package.json").DateLastModified > built Then Exit Function
  If fso.GetFile(root & "\vite.config.ts").DateLastModified > built Then Exit Function
  If NewerIn(fso.GetFolder(root & "\src"), built) Then Exit Function
  If fso.FolderExists(root & "\public") Then
    If NewerIn(fso.GetFolder(root & "\public"), built) Then Exit Function
  End If
  NeedsBuild = False
End Function

Function NewerIn(folder, stamp)
  Dim f, child
  NewerIn = True
  For Each f In folder.Files
    If f.DateLastModified > stamp Then Exit Function
  Next
  For Each child In folder.SubFolders
    If NewerIn(child, stamp) Then Exit Function
  Next
  NewerIn = False
End Function
