# The Alt+N window on Windows. Started by background.mjs and ends with it.
# Uses only what Windows includes. Keep this file ASCII: Windows PowerShell
# reads other characters differently in each country.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms, System.Net.Http
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
public class JotwhenKey : NativeWindow {
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr window, int id);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
  public event EventHandler Pressed;
  public JotwhenKey() { CreateHandle(new CreateParams()); }
  public bool Use(uint modifiers, uint key) {
    UnregisterHotKey(Handle, 1);
    return key == 0 || RegisterHotKey(Handle, 1, modifiers | 0x4000, key);
  }
  protected override void WndProc(ref Message message) {
    if (message.Msg == 0x0312 && Pressed != null) Pressed(this, EventArgs.Empty);
    base.WndProc(ref message);
  }
}
'@

$window = [Windows.Markup.XamlReader]::Parse(@'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
  Title="Jotwhen Quick Capture" Width="600" SizeToContent="Height" WindowStyle="None" AllowsTransparency="True" Background="Transparent"
  Topmost="True" ShowInTaskbar="False" ResizeMode="NoResize" FontFamily="Segoe UI" FontSize="13" Foreground="#1a2456">
  <Window.Resources>
    <Style TargetType="Button">
      <Setter Property="FocusVisualStyle" Value="{x:Null}"/><Setter Property="Background" Value="#ffffff"/><Setter Property="Foreground" Value="#1a2456"/>
      <Setter Property="BorderBrush" Value="#d5daf0"/><Setter Property="Padding" Value="12,5"/><Setter Property="Margin" Value="0,0,8,0"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="Edge" CornerRadius="14" BorderThickness="1" BorderBrush="{TemplateBinding BorderBrush}" Background="{TemplateBinding Background}" Padding="{TemplateBinding Padding}">
          <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center" RecognizesAccessKey="False"/>
        </Border>
        <ControlTemplate.Triggers>
          <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="Edge" Property="BorderBrush" Value="#2743e3"/></Trigger>
          <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="Edge" Property="BorderBrush" Value="#2743e3"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter TargetName="Edge" Property="Opacity" Value="0.5"/></Trigger>
        </ControlTemplate.Triggers>
      </ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style TargetType="TextBox">
      <Setter Property="Background" Value="Transparent"/><Setter Property="Foreground" Value="#1a2456"/><Setter Property="CaretBrush" Value="#1a2456"/>
      <Setter Property="BorderThickness" Value="0"/><Setter Property="FontSize" Value="16"/><Setter Property="SelectionBrush" Value="#2743e3"/>
    </Style>
    <Style TargetType="ComboBoxItem"><Setter Property="Padding" Value="10,5"/></Style>
    <Style TargetType="ComboBox">
      <Setter Property="Foreground" Value="#1a2456"/><Setter Property="Height" Value="30"/><Setter Property="FocusVisualStyle" Value="{x:Null}"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ComboBox">
        <Grid>
          <ToggleButton Focusable="False" ClickMode="Press" IsChecked="{Binding IsDropDownOpen, Mode=TwoWay, RelativeSource={RelativeSource TemplatedParent}}">
            <ToggleButton.Template><ControlTemplate TargetType="ToggleButton"><Border Background="Transparent"/></ControlTemplate></ToggleButton.Template>
          </ToggleButton>
          <Border x:Name="Edge" IsHitTestVisible="False" CornerRadius="14" BorderThickness="1" BorderBrush="#d5daf0" Background="#ffffff" Padding="12,0,10,0">
            <DockPanel>
              <Path DockPanel.Dock="Right" Data="M0,0 L4,4 L8,0" Stroke="#5f6787" StrokeThickness="1.5" VerticalAlignment="Center" Margin="6,1,0,0"/>
              <ContentPresenter Content="{TemplateBinding SelectionBoxItem}" VerticalAlignment="Center" HorizontalAlignment="Left" RecognizesAccessKey="False"/>
            </DockPanel>
          </Border>
          <Popup x:Name="PART_Popup" IsOpen="{TemplateBinding IsDropDownOpen}" Placement="Bottom" AllowsTransparency="True" Focusable="False">
            <Border Background="#ffffff" BorderBrush="#d5daf0" BorderThickness="1" CornerRadius="8" Padding="3" Margin="0,3,0,0" MinWidth="{TemplateBinding ActualWidth}" MaxHeight="260">
              <ScrollViewer VerticalScrollBarVisibility="Auto"><ItemsPresenter KeyboardNavigation.DirectionalNavigation="Contained"/></ScrollViewer>
            </Border>
          </Popup>
        </Grid>
        <ControlTemplate.Triggers>
          <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="Edge" Property="BorderBrush" Value="#2743e3"/></Trigger>
          <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="Edge" Property="BorderBrush" Value="#2743e3"/></Trigger>
        </ControlTemplate.Triggers>
      </ControlTemplate></Setter.Value></Setter>
    </Style>
  </Window.Resources>
  <Border Margin="14" CornerRadius="14" Background="#ffffff" BorderBrush="#d5daf0" BorderThickness="1" Padding="14,10,14,12">
    <Border.Effect><DropShadowEffect BlurRadius="14" ShadowDepth="2" Opacity="0.22" Color="#1a2456"/></Border.Effect>
    <StackPanel>
      <DockPanel Margin="0,0,0,8">
        <Image x:Name="Logo" Width="18" Height="18" Margin="0,0,7,0"/>
        <Button x:Name="Close" TabIndex="7" DockPanel.Dock="Right" Content="&#215;" ToolTip="Close (Esc)" Padding="8,1" Margin="6,0,0,0" AutomationProperties.Name="Close"/>
        <Button x:Name="OpenPage" TabIndex="6" DockPanel.Dock="Right" Content="All notes" Padding="10,1" Margin="0"/>
        <TextBlock Text="Jotwhen" FontWeight="Bold" Foreground="#5f6787" VerticalAlignment="Center"/>
      </DockPanel>
      <StackPanel x:Name="Compose">
        <Border CornerRadius="12" BorderThickness="1" BorderBrush="#2743e3" Background="#f3f5fe" Padding="10,9">
          <Grid>
            <TextBlock x:Name="Hint" Text="Write a note, such as: call mom tomorrow at 8pm" FontSize="16" Foreground="#5f6787" Margin="3,0,0,0" IsHitTestVisible="False"/>
            <TextBox x:Name="Entry" TabIndex="1" MaxLength="500" AutomationProperties.Name="Note"/>
          </Grid>
        </Border>
        <Border x:Name="Preview" Visibility="Collapsed" CornerRadius="12" Background="#fff1c2" Padding="12,5" Margin="0,8,0,0">
          <DockPanel>
            <Button x:Name="Flip" TabIndex="2" DockPanel.Dock="Right" Padding="10,2" Margin="8,0,0,0"/>
            <TextBlock x:Name="PreviewText" Foreground="#6b4e00" FontWeight="SemiBold" VerticalAlignment="Center" TextTrimming="CharacterEllipsis"/>
          </DockPanel>
        </Border>
        <DockPanel Margin="0,10,0,0">
          <Button x:Name="Save" TabIndex="5" DockPanel.Dock="Right" Content="Save &#8629;" Background="#2743e3" Foreground="#ffffff" BorderBrush="#2743e3" FontWeight="SemiBold" Margin="0"/>
          <ComboBox x:Name="Projects" TabIndex="3" Width="150" Margin="0,0,8,0" VerticalContentAlignment="Center" AutomationProperties.Name="Project"/>
          <ComboBox x:Name="Remind" TabIndex="4" Width="185" HorizontalAlignment="Left" VerticalContentAlignment="Center" SelectedIndex="0" AutomationProperties.Name="Reminder">
            <ComboBoxItem Tag="">Reminder from the text</ComboBoxItem>
            <ComboBoxItem Tag="off">No reminder</ComboBoxItem>
            <ComboBoxItem Tag="15">In 15 minutes</ComboBoxItem>
            <ComboBoxItem Tag="60">In 1 hour</ComboBoxItem>
            <ComboBoxItem Tag="180">In 3 hours</ComboBoxItem>
            <ComboBoxItem Tag="tomorrow">Tomorrow 09:00</ComboBoxItem>
          </ComboBox>
        </DockPanel>
      </StackPanel>
      <StackPanel x:Name="Ask" Visibility="Collapsed">
        <TextBlock x:Name="Question" FontWeight="SemiBold" Margin="0,0,0,8" TextWrapping="Wrap"/>
        <Border CornerRadius="12" BorderThickness="1" BorderBrush="#2743e3" Background="#f3f5fe" Padding="10,9">
          <Grid>
            <TextBlock x:Name="AnswerHint" FontSize="16" Foreground="#5f6787" Margin="3,0,0,0" IsHitTestVisible="False"/>
            <TextBox x:Name="Answer" MaxLength="200" AutomationProperties.Name="Reminder time"/>
          </Grid>
        </Border>
        <WrapPanel x:Name="Choices" Margin="0,10,0,0"/>
      </StackPanel>
      <TextBlock x:Name="Message" Visibility="Collapsed" Margin="2,8,0,0" TextWrapping="Wrap" AutomationProperties.LiveSetting="Assertive"/>
    </StackPanel>
  </Border>
</Window>
'@)
$ui = @{}
foreach ($name in 'Logo', 'Close', 'OpenPage', 'Compose', 'Hint', 'Entry', 'Preview', 'Flip', 'PreviewText', 'Save', 'Projects', 'Remind', 'Ask', 'Question', 'AnswerHint', 'Answer', 'Choices', 'Message') { $ui[$name] = $window.FindName($name) }
try { $ui.Logo.Source = New-Object Windows.Media.Imaging.BitmapImage ([Uri]$env:JOTWHEN_ICON) } catch { }

$state = @{ preview = $null; serial = 0; asked = $null; saving = $false; changed = $null; previewDue = $null; hideDue = $null }
$waiting = New-Object Collections.ArrayList
$handler = New-Object Net.Http.HttpClientHandler
$handler.UseProxy = $false
$handler.AllowAutoRedirect = $false
$http = New-Object Net.Http.HttpClient $handler
$http.Timeout = [TimeSpan]::FromSeconds(8)
if ($env:JOTWHEN_PASSWORD) { [void]$http.DefaultRequestHeaders.TryAddWithoutValidation('x-jotwhen-password', $env:JOTWHEN_PASSWORD) }

# Runs $done with the HTTP status (0 when there was no answer), the data and $extra.
function Send([string]$method, [string]$path, $body, [scriptblock]$done, $extra) {
  $request = New-Object Net.Http.HttpRequestMessage (New-Object Net.Http.HttpMethod $method), "$env:JOTWHEN_URL/api/$path"
  if ($null -ne $body) { $request.Content = New-Object Net.Http.StringContent (ConvertTo-Json $body -Compress -Depth 5), ([Text.Encoding]::UTF8), 'application/json' }
  [void]$waiting.Add(@{ task = $http.SendAsync($request); done = $done; extra = $extra })
}
function Now { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
function When([long]$at) { [DateTimeOffset]::FromUnixTimeMilliseconds($at).LocalDateTime.ToString('ddd d MMM, HH:mm', [Globalization.CultureInfo]::InvariantCulture) }
function Tell([string]$text, [bool]$problem) {
  $ui.Message.Text = $text
  $ui.Message.Foreground = if ($problem) { '#be123c' } else { '#6b4e00' }
  $ui.Message.Visibility = if ($text) { 'Visible' } else { 'Collapsed' }
}
function Chosen($box) { if ($box.SelectedItem) { [string]$box.SelectedItem.Tag } else { '' } }

function Hide-Capture {
  $state.hideDue = $null
  $window.Hide()
  if ($state.asked) { # The note is saved already. Only its time was left open.
    $state.asked = $null
    $ui.Ask.Visibility = 'Collapsed'
    $ui.Compose.Visibility = 'Visible'
  }
}
function Show-Capture {
  if ($state.hideDue) { Hide-Capture }
  Tell '' $false
  $area = [Windows.SystemParameters]::WorkArea
  $window.Left = $area.Left + ($area.Width - $window.Width) / 2
  $window.Top = $area.Top + $area.Height * 0.22
  $window.Show()
  [void][JotwhenKey]::SetForegroundWindow((New-Object Windows.Interop.WindowInteropHelper $window).Handle)
  [void]$window.Activate()
  [void]$ui.Entry.Focus()
  $ui.Entry.SelectAll()
  $state.previewDue = Now
  Send GET 'bootstrap?capture=desktop' $null {
    param($code, $data)
    if ($code -ne 200) { return }
    $current = Chosen $ui.Projects
    $ui.Projects.Items.Clear()
    foreach ($project in $data.projects) {
      $item = New-Object Windows.Controls.ComboBoxItem
      $item.Content = [string]$project.name
      $item.Tag = [string]$project.id
      [void]$ui.Projects.Items.Add($item)
      if ($item.Tag -eq $current) { $ui.Projects.SelectedItem = $item }
    }
    if ($ui.Projects.SelectedIndex -lt 0) { $ui.Projects.SelectedIndex = 0 }
  }
}

function Update-Preview {
  $p = $state.preview
  $ui.Preview.Visibility = if ($p) { 'Visible' } else { 'Collapsed' }
  if (-not $p) { return }
  $ui.PreviewText.Text = (When $p.at) + $(if ($p.label) { ", $($p.label)" })
  $ui.Flip.Visibility = if ($p.alternate) { 'Visible' } else { 'Collapsed' }
  if ($p.alternate) { $ui.Flip.Content = 'Switch to ' + [DateTimeOffset]::FromUnixTimeMilliseconds($p.alternate).LocalDateTime.ToString('HH:mm') + ' (F4)' }
}
function Switch-Preview {
  $p = $state.preview
  if (-not $p -or -not $p.alternate) { return }
  $p.at, $p.alternate = $p.alternate, $p.at
  $p.flip = -not $p.flip
  Update-Preview
  [void]$ui.Entry.Focus()
}
function Read-Preview {
  $state.previewDue = $null
  $text = $ui.Entry.Text.Trim()
  if (-not $text -or (Chosen $ui.Remind)) { return }
  Send POST 'reminders/preview' @{ text = $text; timeZone = $env:JOTWHEN_ZONE } {
    param($code, $data, $serial)
    if ($code -ne 200 -or $serial -ne $state.serial -or -not $data.at) { return }
    $state.preview = @{ at = [long]$data.at; alternate = $data.alternate; label = $data.label; reference = $data.reference; flip = $false }
    Update-Preview
  } $state.serial
}
function Reset-Preview {
  $state.serial++
  $state.preview = $null
  $state.previewDue = (Now) + 180
  Update-Preview
}

function Finish([string]$text) {
  Tell $text $false
  $state.hideDue = (Now) + 1300
}
function Save-Note {
  $text = $ui.Entry.Text.Trim()
  if (-not $text -or $state.saving -or $state.hideDue) { return }
  $project = Chosen $ui.Projects
  $body = @{ id = [guid]::NewGuid().ToString(); capturedAt = Now; text = $text; mode = 'auto'; timeZone = $env:JOTWHEN_ZONE; projectId = $(if ($project) { $project } else { 'default' }) }
  $remind = Chosen $ui.Remind
  if ($state.preview -and -not $remind) {
    if ($state.preview.at -le $body.capturedAt) { Reset-Preview; Tell 'That time has passed. Check the new one.' $true; return }
    $body.previewTime = $state.preview.reference; $body.previewAt = $state.preview.at; $body.switchPeriod = $state.preview.flip
  }
  if ($remind -eq 'off') { $body.disableReminder = $true }
  elseif ($remind -eq 'tomorrow') { $body.remindAt = ([DateTimeOffset](Get-Date).Date.AddDays(1).AddHours(9)).ToUnixTimeMilliseconds() }
  elseif ($remind) { $body.remindInMinutes = [int]$remind }
  $state.saving = $true
  $ui.Save.IsEnabled = $false
  $ui.Entry.IsReadOnly = $true
  Send POST 'notes' $body {
    param($code, $data)
    $state.saving = $false
    $ui.Save.IsEnabled = $true
    $ui.Entry.IsReadOnly = $false
    if ($code -lt 200 -or $code -ge 300 -or -not $data.note) {
      Tell $(if ($data.error) { [string]$data.error } else { 'Not saved: Jotwhen did not answer. Your text is still here, try again.' }) $true
      return
    }
    $ui.Entry.Text = ''
    $ui.Remind.SelectedIndex = 0
    if ($data.ask) { Show-Ask $data.note $data.ask }
    elseif ($data.note.remindAt) { Finish ('Saved. Reminder: ' + (When $data.note.remindAt)) }
    else { Finish 'Saved.' }
  }
}

function Show-Ask($note, $ask) {
  $state.asked = @{ id = $note.id; ask = $ask }
  $ui.Compose.Visibility = 'Collapsed'
  $ui.Ask.Visibility = 'Visible'
  $ui.Question.Text = "$($ask.saved) $($ask.question)"
  $ui.AnswerHint.Text = [string]$ask.hint
  $ui.Answer.Text = ''
  $ui.Choices.Children.Clear()
  foreach ($choice in $ask.choices) {
    $button = New-Object Windows.Controls.Button
    $button.Content = [string]$choice.label
    $button.Tag = $choice.set
    $button.Add_Click({ param($source) Send-Answer $source.Tag })
    [void]$ui.Choices.Children.Add($button)
  }
  $window.UpdateLayout()
  [void]$ui.Answer.Focus()
}
function Send-Answer($change) {
  if (-not $state.asked -or $state.hideDue) { return }
  $ui.Ask.IsEnabled = $false
  Send PATCH "notes/$($state.asked.id)" $change {
    param($code, $data, $ask)
    $ui.Ask.IsEnabled = $true
    if ($code -eq 200) { if ($data.note.remindAt) { Finish (When $data.note.remindAt) } else { Hide-Capture } }
    else { Tell ([string]$(if ($code -eq 400) { $ask.retry } else { $ask.failed })) $true; [void]$ui.Answer.Focus() }
  } $state.asked.ask
}

$ui.Entry.Add_TextChanged({ $ui.Hint.Visibility = if ($ui.Entry.Text) { 'Collapsed' } else { 'Visible' }; if (-not $state.hideDue) { Tell '' $false }; Reset-Preview })
$ui.Answer.Add_TextChanged({ $ui.AnswerHint.Visibility = if ($ui.Answer.Text) { 'Collapsed' } else { 'Visible' }; Tell '' $false })
$ui.Remind.Add_SelectionChanged({ Reset-Preview })
$ui.Save.Add_Click({ Save-Note })
$ui.Flip.Add_Click({ Switch-Preview })
$ui.Close.Add_Click({ Hide-Capture })
$ui.OpenPage.Add_Click({ [void][Diagnostics.Process]::Start($env:JOTWHEN_PAGE); Hide-Capture })
$ui.Entry.Add_KeyDown({ param($source, $key) if ($key.Key -eq 'Return') { $key.Handled = $true; Save-Note } })
$ui.Answer.Add_KeyDown({ param($source, $key) if ($key.Key -eq 'Return' -and $ui.Answer.Text.Trim()) { $key.Handled = $true; Send-Answer @{ remindText = $ui.Answer.Text; timeZone = $env:JOTWHEN_ZONE } } })
$window.Add_PreviewKeyDown({ param($source, $key)
  if ($key.Key -eq 'Escape') { $key.Handled = $true; Hide-Capture } elseif ($key.Key -eq 'F4' -and -not $state.asked) { $key.Handled = $true; Switch-Preview }
})
$window.Add_Closing({ param($source, $closing) $closing.Cancel = $true; Hide-Capture }) # Alt+F4 only hides it.
$window.Add_MouseLeftButtonDown({ $window.DragMove() })

$key = New-Object JotwhenKey
$key.add_Pressed({ if ($window.IsVisible -and -not $state.hideDue) { Hide-Capture } else { Show-Capture } })
$choices = Join-Path $env:JOTWHEN_DATA 'desktop.json'
function Update-Shortcut {
  $value = 'Alt+N'
  try { $saved = (Get-Content -LiteralPath $choices -Raw | ConvertFrom-Json).shortcut; if ($saved) { $value = $saved } } catch { }
  $modifiers, $code = switch ($value) { 'Alt+N' { 1, 0x4E } 'Ctrl+Alt+N' { 3, 0x4E } 'Ctrl+Shift+Space' { 6, 0x20 } default { 0, 0 } }
  $result = if ($key.Use($modifiers, $code)) { 'ready' } else { 'busy' }
  [IO.File]::WriteAllText((Join-Path $env:JOTWHEN_DATA 'shortcut.txt'), "$result $value")
}

$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(40)
$state.checked = 0
$timer.Add_Tick({
  try {
    foreach ($item in @($waiting)) {
      if (-not $item.task.IsCompleted) { continue }
      $waiting.Remove($item)
      $code = 0; $data = $null
      if ($item.task.Status -eq 'RanToCompletion') {
        $code = [int]$item.task.Result.StatusCode
        try { $data = [Text.Encoding]::UTF8.GetString($item.task.Result.Content.ReadAsByteArrayAsync().Result) | ConvertFrom-Json } catch { }
      }
      & $item.done $code $data $item.extra
    }
    $time = Now
    if ($state.previewDue -and $time -ge $state.previewDue) { Read-Preview }
    if ($state.hideDue -and $time -ge $state.hideDue) { Hide-Capture }
    if ($time - $state.checked -gt 1000) {
      $state.checked = $time
      if (-not (Get-Process -Id $env:JOTWHEN_PARENT -ErrorAction SilentlyContinue)) { [Environment]::Exit(0) }
      $changed = [IO.File]::GetLastWriteTimeUtc($choices)
      if ($changed -ne $state.changed) { $state.changed = $changed; Update-Shortcut }
    }
  } catch { [Console]::Error.WriteLine("Alt+N window: line $($_.InvocationInfo.ScriptLineNumber): $($_.Exception.Message)") }
})

# One failed click must not take the shortcut away.
$window.Dispatcher.Add_UnhandledException({ param($source, $failure)
  $failure.Handled = $true
  [Console]::Error.WriteLine("Alt+N window: $($failure.Exception.Message)")
})

# Windows applies "start hidden" to the first window a program shows. Spend it
# out of sight, which also makes the first Alt+N quick.
$window.Left = -32000
$window.Top = -32000
$window.ShowActivated = $false
$window.Show()
$window.Hide()
$window.ShowActivated = $true
$timer.Start()
[Windows.Threading.Dispatcher]::Run()
