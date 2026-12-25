# Jotwhen guide

Everything beyond the [quick start](../README.md): reviewing, reminders, offline capture, assistants and Notion.

## Workspace

**Inbox** shows your latest notes first. **Complete** (F2) searches open tasks across projects. Use **Reminders** to see upcoming reminders, including those on archived notes. On mobile, the center + button opens capture. Search is scoped to the current view.

**Settings → Integrations** controls which projects are visible through the Jotwhen MCP adapter. New projects start enabled. Individual notes can be excluded in the detail view. Auto notes that skip enrichment are still available to MCP by default. **Raw Only** always excludes the note from MCP and requires explicit approval for one-off AI analysis. These settings apply to future requests. Previously shared content cannot be recalled.

## Reviewing a backlog

Choose a project and open **Review**. The default scope is **Ideas**. Use the space menu to switch to all notes or another space. Search narrows the review and includes matching comments. Review shows the newest notes first, up to 40 per page. Use **Older** and **Newer** to change pages. **Related notes** on a detail page uses the same matching rules.

Review starts on **New**. Select individual notes or the current page. Mark them **Reviewed**, **Later**, or **Archive**. Choose tomorrow, three days or a week for **Later**. Notes return to New on schedule, without a notification. **Back to New** returns them immediately. Archiving hides a note from the main list and keeps its reminders active. **All** includes archived notes. **7 days** shows unarchived notes captured within the last seven days in the selected space. Select notes to request a weekly review or use **Find overlaps with AI** for optional suggestions. Each request covers only the selected notes on this page. No AI runs on opening Review.

Select ideas to move them into Tasks or merge them locally. A merge creates an editable draft, archives the originals on confirmation and links back to them. Original reminders remain active. A Raw Only or MCP-hidden source carries its restriction into the new idea.

**Saved** keeps project summaries and answers with numbered links. Opening or deleting a response does not modify the source notes. Deleting a source note does not erase previously saved responses. Identical requests with matching inputs reuse the saved answer.

For questions and digests, select a subscription or use your own provider key in **Settings → Context & AI**. **Ask** and **Summarize** send the selected titles and up to 600 characters per note (excluding Raw Only notes unless explicitly included) to that provider. These on-demand requests may incur provider charges and are excluded from per-note cost estimates. Numbered references open the source notes.

## Where notes are kept

| Linux | macOS | Windows |
| --- | --- | --- |
| ~/.local/share/jotwhen | ~/Library/Application Support/Jotwhen | %LOCALAPPDATA%\Jotwhen |

A project folder that already contains data/local.db or data/encryption.key keeps using it. To move those notes out, stop Jotwhen, move everything in data to the folder above and start it again. Set JOTWHEN_DATA to choose another folder, or DATABASE_URL for a remote database.

## Backups and offline capture

Open **Backup & restore** in the sidebar. Under **Every day**, choose a folder and Jotwhen puts a copy of your notes there once a day, when something changed. It keeps the last 14. A folder that Dropbox, OneDrive, Google Drive or iCloud also keeps online protects you from a broken disk. On a new computer, install Jotwhen and restore the newest file from that folder. The copies are not encrypted, so anyone who can open the folder can read them.

To make a copy by hand, download a private JSON copy of projects, spaces, notes, comments, reviews, legacy sprints and AI usage. Settings, keys, Trash and unsynced captures are excluded. Choose a version 1 or 2 file and confirm **Restore missing records**. Existing IDs are skipped. Imported reminders can fire immediately. Interrupted analyses require manual retry.

While the server is unreachable, the web composer stores text and voice locally in IndexedDB. After one connected visit on localhost or HTTPS with service workers enabled, reopening the app offline offers text capture to General in Raw Only mode. Reopen the same browser and origin while connected and signed in to sync. Avoid clearing site data before sync. Alt+N queues text in ~/.local/share/jotwhen/outbox for the desktop notifier. If the server refuses a queued note, the notifier shows a warning, keeps the text there as a .rejected file and continues with the next one. These queues are local and unencrypted. The extension needs a connection. Reminders are relative to capture time and can only fire after sync. Missing projects fall back to General.

**Context & AI → AI usage history** lists successful analyses, transcriptions and reviews with estimated costs. Cached answers and local capture do not add events. Legacy records reflect surviving note totals. These estimates can differ from invoices, especially for retries or incomplete responses. Deleting a note keeps the usage ledger.

## Reliability and reminders

- Use **Trash** in the sidebar to recover notes or a deleted project within 30 days. Expired entries are purged when Trash is opened. Exports include live notes only.
- Moving a note also moves its descendants. Moving a comment to another project detaches it from its previous parent.
- The web workspace checks for changes on focus, reconnect and every 30 seconds while visible. Clients must share the same server or database.
- **Raw Only** for voice requires provider transcription. It skips classification. Failed uploads can be retried while the capture view stays open.
- Restart both Jotwhen and its desktop notifier after upgrading. The notifier acknowledges a reminder after notify-send succeeds. An optional XWayland/GTK 3 animation runs once per batch. Set JOTWHEN_WAVE=0 in the notifier environment to disable it. Run python3 tests/test_notifier.py to check retry behavior.

## Quick completion and capture

Press **F2** in the workspace, the Alt+N desktop window or the browser popup. Type to filter tasks and reminders across projects, use arrows to select, Enter to complete or Esc to cancel. GNOME reminders also have a **Tamamla** action.

Each client remembers its own mode. **Auto** skips enrichment for text of up to eight words, recognized tasks and reminders. **Always AI** requests enrichment. **Raw Only** skips enrichment and excludes the note from Review requests by default. Voice still needs transcription. Prefix text with `/task `, `/raw ` or `/ai ` for a one-off override. The task prefix saves directly to Tasks without AI.

## Local reminders

In **Auto**, scheduling a recognized reminder does not require a model or API key. Try **Check launch stats every weekday at 9am PT**. The web composer previews the next time in your local zone. Choose **No reminder** to opt out. A manually selected time overrides the text with a one-off reminder. Voice input still requires provider transcription.

| Example | Behavior |
| --- | --- |
| Follow up in half an hour | One alert in 30 minutes |
| Publish tomorrow at 12:01 AM PT | US Pacific time |
| Draft the update in 2 business days | Weekends excluded, holidays not considered |
| Check feedback every 30 minutes for 4 times | Four occurrences |
| Stretch every 2 hours between 9am and 5pm on weekdays | A daytime window on working days |
| Check in every Monday and Thursday at 10am | Two days per week |
| Review metrics every other Friday at noon | Two-week cadence |
| Inbox every day at 9am and 5pm | Two daily slots |
| Run payroll on the last Friday of every month at 3pm | Calendar-based recurrence |
| Pay rent every month on the 31st at 9am | Last available day in short months |
| Call every day at 9am until January 20 | Includes January 20 |
| Exam on Feb 24 and Feb 25 at 8am | One note, one reminder on each day |
| Take pills tomorrow at 9am and 5pm | Two reminders on the same day |

A note that asks for a reminder without a clear time, such as **remind me about the exam**, is saved first. Jotwhen then asks **When should I remind you?** in the language of the note. Pick a suggestion or type a time such as **tomorrow at 9** or **20 min**. If you close the question, the note keeps a button that asks it again.

A named weekday means the upcoming day. **Next Friday** means Friday of the next Monday-based week. Date-only reminders normally use 9am. Hours from 1 to 5 mean the afternoon unless the note mentions the morning, the night or waking up. Write 03:00 or 3am for the early hours. Prefer named months or YYYY-MM-DD to avoid ambiguous numeric dates. US time abbreviations such as PT and ET use regional daylight-saving rules. Calendar schedules follow the capture zone, while minute and hour intervals measure elapsed time. When a local hour is skipped by daylight saving, the reminder shifts forward through the gap.

The desktop notifier or [background start](#background-start) must be running and connected to the same server. It checks every 15 seconds. After downtime it sends one overdue alert and advances to the next future occurrence. **Complete** applies to one occurrence. Use **Stop repeating** in the note menu to clear the schedule. A new manual reminder also replaces the series.

The parser handles common expressions, not every possible sentence. Check the preview. A date range such as 24-26 February reminds you on its first day only. Turkish examples include **yarım saat sonra**, **on beş dakika sonra**, **akşam saat 8'de**, **25 aralık'ta**, **haftaya cuma**, **hafta sonu**, **ay sonunda**, **9'a çeyrek kala**, **24 ve 25 şubatta saat 8'de**, **her pazartesi saat 9**, and **iki haftada bir pazartesi**. The abbreviations **sat** and **sun** count as weekdays only next to other scheduling words, because they are also Turkish verbs.

## Background start

Run `npm run setup -- --desktop` once. After you download an update and run `npm run build`, restart Jotwhen as shown here.

| | Linux | macOS | Windows |
| --- | --- | --- | --- |
| Starts through | systemd user services | ~/Library/LaunchAgents/local.jotwhen.plist | A Jotwhen entry in Startup apps |
| Restart | `systemctl --user restart jotwhen jotwhen-notifier` | `launchctl kickstart -k gui/$(id -u)/local.jotwhen` | Sign out and in |
| Remove | `systemctl --user disable --now jotwhen jotwhen-notifier` | `launchctl bootout gui/$(id -u)/local.jotwhen`, then delete the file | `reg delete HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v Jotwhen` |

On Windows and macOS, run `node desktop/background.mjs --test` to see a test notification. macOS lists them under Script Editor in System Settings → Notifications, and Windows shows them as Windows PowerShell. If nothing appears, allow notifications there. Clicking a notification opens Jotwhen on Windows. On macOS, keep the project outside Desktop, Documents and Downloads, because the system can block background access to those folders. Errors are written to ~/Library/Logs/Jotwhen.log.

## Start with the computer and Alt+N on Windows

After you install Jotwhen with npx, the page asks once whether it should start when you sign in. You can change this later in **Settings → This computer**, with `jotwhen autostart on` or `jotwhen autostart off`, or by asking your assistant.

On Windows, press Alt+N in any program to open a small window, type a note and press Enter. It shows the reminder time before you save. Esc closes the window and keeps your text. If Alt+N is taken, choose Ctrl+Alt+N, Ctrl+Shift+Space or no shortcut in the same settings.

## Connect an assistant

These lines install Jotwhen from its GitHub release. The shorter `npx jotwhen@latest` that Jotwhen mentions in its own messages works only once it is on npm. The assistant starts it when needed. It stays on after the assistant closes, so reminders appear.

```sh
# Claude Code on Linux and macOS
claude mcp add --scope user jotwhen -- npx -y --prefer-offline --package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.2.0/jotwhen-1.2.0.tgz jotwhen mcp
# Claude Code on Windows
claude mcp add --scope user jotwhen -- cmd /c npx -y --prefer-offline --package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.2.0/jotwhen-1.2.0.tgz jotwhen mcp
# Codex
codex mcp add jotwhen -- npx -y --prefer-offline --package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.2.0/jotwhen-1.2.0.tgz jotwhen mcp
```

Claude Desktop, Cursor and most other clients read a JSON file:

```json
{ "mcpServers": { "jotwhen": { "command": "npx", "args": ["-y", "--prefer-offline", "--package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.2.0/jotwhen-1.2.0.tgz", "jotwhen", "mcp"] } } }
```

On Windows use `"command": "cmd"` and put `"/c", "npx"` first in args. Assistants that run only on a website cannot connect, because Jotwhen is not on the internet.

`npx --package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.2.0/jotwhen-1.2.0.tgz jotwhen status` shows the address and the notes folder. This version uses port 5689, or the next free one if another program is there. Set JOTWHEN_PORT to choose. If Jotwhen already runs from source on port 3000, assistants use that one. Settings that belong to other projects, such as DATABASE_URL or OPENAI_API_KEY, are ignored, so add AI keys in **Settings → Context & AI**.

## Subscription mode and local MCP

In **Context & AI → AI engine**, select **Claude Code** or **Codex**, then Save. The CLI must be installed for the account running Jotwhen and signed in with Claude or ChatGPT. Install detection checks ~/.local/bin, /usr/local/bin, /usr/bin and /bin, /opt/homebrew/bin on macOS, and the npm global folder on Windows. The initial API setting is preserved until you switch. The selected CLI processes summaries, reanalysis and Review using your subscription allowance. Text and context are sent to the provider. No automatic API fallback or voice transcription in subscription mode. Set JOTWHEN_CLI=off on shared deployments. Use a private, trusted local server.

When you run Jotwhen from source, register the stdio server from the repository root with your preferred clients. Restart existing sessions to refresh the tool list.

```sh
codex mcp add jotwhen -- "$(command -v node)" "$PWD/mcp/server.mjs"
claude mcp add --scope user jotwhen -- "$(command -v node)" "$PWD/mcp/server.mjs"
agy mcp add jotwhen "$(command -v node)" "$PWD/mcp/server.mjs"
```

From source the adapter connects to loopback port 3000 and does not start Jotwhen. Optional process environment variables are JOTWHEN_PORT, JOTWHEN_PASSWORD (when the app requires a password), JOTWHEN_PROJECTS (comma-separated project IDs) and JOTWHEN_READ_ONLY=1. The latter two restrict the adapter's tools, not access to the web app. By default clients can read all projects and write notes, reminders, task completions and saved reviews. Raw Only notes are excluded from the MCP view. No deletion tool is exposed. MCP capture uses local reminder parsing without another model request.

## Send to Notion

1. [Create an internal connection](https://www.notion.so/my-integrations) in your Notion workspace with Read content and Insert content. Use the ••• menu on the destination page or database to grant that connection access.
2. Open Settings → Integrations in Jotwhen. Paste the connection token and a page or database link, then choose **Verify and connect**. For databases with multiple sources, use a specific data source ID.
3. Open a note or select up to 40 notes in Review. Choose **Send to Notion**, check the destination, edit the page title and confirm. The new page contains original text and available summaries and details. Raw Only requires separate approval. Archiving is optional and happens after success.

Sending is one-way. Reopen Send to Notion to see existing links. Previously exported IDs are skipped even after changing destinations. After an uncertain delivery check Notion before unlocking the batch. Unlocking after a successful delivery can create duplicates. Disconnect removes the local credential and keeps pages and receipts. To revoke the credential, use Notion. Local connections use ENCRYPTION_SECRET or a private notion.key file next to the database. Remote databases require ENCRYPTION_SECRET. Keep this key separate from backups. JSON note backups exclude the connection and delivery history. After restoring on another machine, check for existing pages before resending.

**Copy for Notion** and **Download .md** work without a connection. An assistant can also use prepare_notion_export to prepare Markdown for review.

## Capture and keyboard controls

- Type “Call James tomorrow at 8” to see the local reminder before saving. Switch to 20:00 without changing the text. A single-clock recurring reminder keeps the corrected hour. Complex schedules retain their separate times. Editing the text recalculates the preview.
- In Alt+N, F4 switches the preview by 12 hours when available. F3 edits the latest saved note in the selected project, F2 opens tasks. Use YYYY-MM-DD HH:MM for a local time in F3. Clearing the field removes the reminder and any recurrence.
- The web preview runs in the browser. Desktop and Firefox previews require the local server and send drafts only to loopback. Offline captures without a preview are interpreted at sync using the capture timestamp. No AI is called for a preview.
- In the web list, use arrows or J/K to focus rows, Enter to open, E to edit, Ctrl/Cmd+Enter to save, Esc to cancel. Undo is available for 15 seconds after a web edit, task toggle or note deletion. A newer edit invalidates the previous undo token.
- On desktops supporting notification actions, choose Complete, +10 min, +1 hour or Tomorrow 09:00. A snooze that would overlap the next repeat is rejected.
- After editing an exported note, open Send to Notion and choose Append revision. This adds the current text to the original linked page, including when the original export grouped several notes. It does not replace old blocks. Use Settings → Integrations for optional Notion MCP setup with Claude Code or Codex.
- The English product demo is at /welcome. Its example never saves a note.
