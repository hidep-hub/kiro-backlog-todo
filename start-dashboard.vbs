' start-dashboard.vbs
'
' Launches the backlog dashboard without showing a console window.
' It locates "backlog-dashboard" relative to its own location, so the file
' works from any clone path without editing.
'
' Manual  : wscript.exe start-dashboard.vbs
' Autostart: setup.ps1 -Autostart registers a shortcut to this file in the
'            Windows Startup folder.
'
' NOTE: keep this file ASCII-only. Windows Script Host reads .vbs using the
'       system ANSI codepage, so non-ASCII literals can be corrupted.

Option Explicit

Dim fso, sh, baseDir, dashboardDir

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")

baseDir      = fso.GetParentFolderName(WScript.ScriptFullName)
dashboardDir = fso.BuildPath(baseDir, "backlog-dashboard")

If Not fso.FolderExists(dashboardDir) Then
    MsgBox "backlog-dashboard folder not found: " & dashboardDir, 16, "kiro-backlog-todo"
    WScript.Quit 1
End If

sh.CurrentDirectory = dashboardDir

' 2nd arg 0 = hidden window / 3rd arg False = do not wait for exit
sh.Run "node server.js", 0, False
