# Presses the real keys on Windows against a running Jotwhen, like a person would.
# try-package runs it with JOTWHEN_DATA and JOTWHEN_URL set.
param([string]$Pictures)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Runtime.InteropServices;
public static class Try {
  [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string kind, string title);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rectangle area);
}
'@
function Press([byte[]]$keys) {
  foreach ($k in $keys) { [Try]::keybd_event($k, 0, 0, [UIntPtr]::Zero) }
  [array]::Reverse($keys)
  foreach ($k in $keys) { [Try]::keybd_event($k, 0, 2, [UIntPtr]::Zero) }
}
function Until([string]$what, [scriptblock]$test) {
  for ($i = 0; $i -lt 100; $i++) { if (& $test) { return }; Start-Sleep -Milliseconds 150 }
  Picture 'failed'
  throw "Waited too long: $what (window $(& $handle), visible $(& $visible), in front $([Try]::GetForegroundWindow()))"
}
$handle = { [Try]::FindWindow([NullString]::Value, 'Jotwhen Quick Capture') }
$visible = { [Try]::IsWindowVisible((& $handle)) }
$front = { (& $visible) -and [Try]::GetForegroundWindow() -eq (& $handle) }
function Picture([string]$name) {
  if (-not $Pictures) { return }
  $area = New-Object Drawing.Rectangle
  if (-not [Try]::GetWindowRect((& $handle), [ref]$area)) { return }
  # GetWindowRect fills right and bottom where a Rectangle keeps width and height.
  $width = $area.Width - $area.X; $height = $area.Height - $area.Y
  if ($width -lt 1) { return }
  $image = New-Object Drawing.Bitmap $width, $height
  $draw = [Drawing.Graphics]::FromImage($image)
  $draw.CopyFromScreen($area.X, $area.Y, 0, 0, $image.Size)
  $image.Save((Join-Path $Pictures "$name.jpg"), [Drawing.Imaging.ImageFormat]::Jpeg)
}
# Windows PowerShell reads JSON as Latin-1 unless told otherwise.
function Notes {
  $web = New-Object Net.WebClient
  $web.Encoding = [Text.Encoding]::UTF8
  ($web.DownloadString("$env:JOTWHEN_URL/api/bootstrap") | ConvertFrom-Json).notes
}
function Paste([string]$text) { [Windows.Forms.Clipboard]::SetText($text); Press 0x11, 0x56; Start-Sleep -Milliseconds 900 }
$status = { try { [IO.File]::ReadAllText((Join-Path $env:JOTWHEN_DATA 'shortcut.txt')) } catch { '' } }

Until 'the shortcut is ready' { (& $status) -eq 'ready Alt+N' }
$before = @(Notes).Count
Press 0x12, 0x4E
Until 'Alt+N opens the window in front' $front
Start-Sleep -Milliseconds 700
Picture 'empty'
# "yarin aksam 8de babami ara" with its Turkish letters. This file stays ASCII.
$turkish = "yar$([char]0x131)n ak$([char]0x15F)am 8de babam$([char]0x131) ara"
Paste $turkish
Picture 'preview'
Press 0x0D
Until 'the window closes after saving' { -not (& $visible) }
$note = @(Notes) | Where-Object { $_.rawText -eq $turkish }
if (-not $note) { throw 'The Turkish note is not there.' }
$at = [DateTimeOffset]::FromUnixTimeMilliseconds($note.remindAt).LocalDateTime
if ($at -ne (Get-Date).Date.AddDays(1).AddHours(20)) { throw "Wrong reminder time: $at" }

# A draft survives closing the window.
Press 0x12, 0x4E
Until 'the window opens again' $front
Paste 'remind me to call Ali'
Press 0x1B
Until 'Esc closes it' { -not (& $visible) }
Press 0x12, 0x4E
Until 'the window opens a third time' $front
Start-Sleep -Milliseconds 500
Press 0x0D
Start-Sleep -Milliseconds 1500
Picture 'question'
Paste 'tomorrow at 9am'
Press 0x0D
Until 'the window closes after the answer' { -not (& $visible) }
$note = @(Notes) | Where-Object { $_.rawText -eq 'remind me to call Ali' }
$at = [DateTimeOffset]::FromUnixTimeMilliseconds($note.remindAt).LocalDateTime
if ($at -ne (Get-Date).Date.AddDays(1).AddHours(9)) { throw "Wrong answered time: $at" }
if (@(Notes).Count -ne $before + 2) { throw 'A note was saved twice or lost.' }

# The reminder list opens and works with the keyboard.
Press 0x12, 0x4E
Until 'the window opens for the list' $front
Paste 'water the plants'
Press 0x09; Press 0x09
Press 0x73
Start-Sleep -Milliseconds 600
Press 0x28; Press 0x28; Press 0x28; Press 0x0D
Start-Sleep -Milliseconds 400
Picture 'list'
Press 0x10, 0x09; Press 0x10, 0x09
Press 0x0D
Until 'the window closes after the list' { -not (& $visible) }
$left = ((@(Notes) | Where-Object { $_.rawText -eq 'water the plants' }).remindAt - [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) / 60000
if ($left -lt 55 -or $left -gt 61) { throw "Wrong time from the list: $left minutes" }

# Another shortcut takes over without a restart.
[void](Invoke-RestMethod "$env:JOTWHEN_URL/api/desktop" -Method Post -ContentType 'application/json' -Body '{"shortcut":"Ctrl+Alt+N"}')
Until 'the new shortcut is ready' { (& $status) -eq 'ready Ctrl+Alt+N' }
Press 0x12, 0x4E
Start-Sleep -Milliseconds 800
if (& $visible) { throw 'The old shortcut still works.' }
Press 0x11, 0x12, 0x4E
Until 'the new shortcut opens the window' $front
Press 0x11, 0x12, 0x4E
Until 'the same shortcut closes it' { -not (& $visible) }
[void](Invoke-RestMethod "$env:JOTWHEN_URL/api/desktop" -Method Post -ContentType 'application/json' -Body '{"shortcut":"Alt+N"}')
Write-Host 'The Alt+N window works'
