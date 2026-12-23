# ZeroNote — Catch every thought

A minimalist, zero-friction AI note-taking and research PWA. Capture hasty single-word notes (`"Semrush"`, `"Obsidian"`), half-baked tasks (`"budget presentation tomorrow"`), or **45-second voice memos** — a background AI agent classifies, researches, and structures them automatically.

## Features

* **Zero-Friction Capture:** Quick capture (`/` or `Ctrl/Cmd + K` shortcut), 45s mobile/desktop voice recorder, and a **Raw Only** mode when you want to skip AI.
* **Projects & Spaces:** Organize notes per project with dedicated AI project context, grouped under core spaces (**Tasks**, **Tools & Resources**, **Ideas**) plus custom spaces.
* **Nested Comments & Promotion:** Add threaded comments under any note (recursively) without cluttering your main list, then click **Promote to note** whenever a comment deserves its own spot.
* **Flexible Views:** Switch globally between **Summary**, **Titles**, and **Raw Inputs**, or toggle **Show Raw Input** on any individual note.
* **Security & Cost Guardrails (Anti-Abuse + BYOK):**
  * **Strict Structured Output:** Enforced Zod JSON schema prevents prompt-injection chatbot abuse.
  * **BYOK + Budget Circuit Breaker:** Connect your own Gemini or OpenAI API key (encrypted with **AES-256-GCM**) for unlimited usage, with a hard monthly USD cap on system keys.
  * **Entity Research Cache (`entity_cache`):** Caches researched tools/concepts to eliminate repeat search costs.

## Quick Start (Local)

Install Node.js 22+ with npm. From the project folder, run **npm run setup**. On macOS you can launch ZeroNote.command, or ZeroNote.cmd on Windows. The first run installs dependencies, builds the app and starts a loopback-only server. Open http://localhost:3000 and keep the terminal open. Later runs reuse the build. Run npm run build after updating the source. For development use npm run dev in a separate checkout. Both npm run dev and npm start listen only on this computer.

- **npm run doctor** checks dependencies, build, local API, installed assistants and Linux desktop support without changing configuration.
- **npm run setup -- --mcp** registers ZeroNote with installed Claude Code, Codex and Antigravity clients. Existing registrations are skipped. Review project access in Settings → Integrations first. Restart clients after setup. See the MCP section for password-protected servers and read-only access.
- **npm run setup -- --desktop** on Linux installs user services for web and reminders and a ZeroNote Capture application entry. Requires a systemd desktop session, /usr/bin/python3, PyGObject and GTK 3. Stop any foreground server first. Existing units are left intact. Assign the printed command to Alt+N in Keyboard Settings if desired. Keep the project in place.
- **npm run setup -- --all** combines desktop and MCP installation. Windows and macOS use the browser app for capture. Native GTK shortcuts and notifications require Linux.

The local database (data/local.db) and default project initialize automatically. AI is optional. Saved API keys are encrypted with ENCRYPTION_SECRET or, when it is empty, a random private data/encryption.key file. Keep a copy of that file separate from database copies. Without it the notes stay readable, but saved API keys must be entered again. Remote databases require ENCRYPTION_SECRET.

## Cloud Sync (Phone + Desktop PWA)

1. Create a free **Turso** (LibSQL) database and copy `DATABASE_URL` and `DATABASE_AUTH_TOKEN`.
2. Deploy to **Vercel** from your GitHub repo and configure the environment variables in `.env.example`.
3. Open on your phone and tap **Add to Home Screen** to install as a standalone PWA.

## Workspace

**Inbox** shows your latest notes first. **Complete** (F2) searches open tasks across projects. Use **Reminders** to see upcoming reminders, including those on archived notes. On mobile, the center + button opens capture. Search is scoped to the current view.

**Settings → Integrations** controls which projects are visible through the ZeroNote MCP adapter. New projects start enabled. Individual notes can be excluded in the detail view. Auto notes that skip enrichment are still available to MCP by default. **Raw Only** always excludes the note from MCP and requires explicit approval for one-off AI analysis. These settings apply to future requests. Previously shared content cannot be recalled.

## Reviewing a backlog

Choose a project and open **Review**. The default scope is **Ideas**. Use the space menu to switch to all notes or another space. Search narrows the review and includes matching comments. Review shows the newest notes first, up to 40 per page. Use **Older** and **Newer** to change pages. **Related notes** on a detail page uses the same matching rules.

Review starts on **New**. Select individual notes or the current page. Mark them **Reviewed**, **Later**, or **Archive**. Choose tomorrow, three days or a week for **Later**. Notes return to New on schedule, without a notification. **Back to New** returns them immediately. Archiving hides a note from the main list and keeps its reminders active. **All** includes archived notes. **7 days** shows unarchived notes captured within the last seven days in the selected space. Select notes to request a weekly review or use **Find overlaps with AI** for optional suggestions. Each request covers only the selected notes on this page. No AI runs on opening Review.

Select ideas to move them into Tasks or merge them locally. A merge creates an editable draft, archives the originals on confirmation and links back to them. Original reminders remain active. A Raw Only or MCP-hidden source carries its restriction into the new idea.

**Saved** keeps project summaries and answers with numbered links. Opening or deleting a response does not modify the source notes. Deleting a source note does not erase previously saved responses. Identical requests with matching inputs reuse the saved answer.

For questions and digests, select a subscription or use your own provider key in **Settings → Context & AI**. **Ask** and **Summarize** send the selected titles and up to 600 characters per note (excluding Raw Only notes unless explicitly included) to that provider. These on-demand requests may incur provider charges and are excluded from per-note cost estimates. Numbered references open the source notes.

## Backups and offline capture

Open **Backup & restore** in the sidebar. Download a private JSON copy of projects, spaces, notes, comments, reviews, legacy sprints and AI usage. Settings, keys, Trash and unsynced captures are excluded. Choose a version 1 or 2 file and confirm **Restore missing records**. Existing IDs are skipped. Imported reminders can fire immediately. Interrupted analyses require manual retry.

While the server is unreachable, the web composer stores text and voice locally in IndexedDB. After one connected visit on localhost or HTTPS with service workers enabled, reopening the app offline offers text capture to General in Raw Only mode. Reopen the same browser and origin while connected and signed in to sync. Avoid clearing site data before sync. Alt+N queues text in ~/.local/share/zeronote/outbox for the desktop notifier. If the server refuses a queued note, the notifier shows a warning, keeps the text there as a .rejected file and continues with the next one. These queues are local and unencrypted. The extension needs a connection. Reminders are relative to capture time and can only fire after sync. Missing projects fall back to General.

**Context & AI → AI usage history** lists successful analyses, transcriptions and reviews with estimated costs. Cached answers and local capture do not add events. Legacy records reflect surviving note totals. These estimates can differ from invoices, especially for retries or incomplete responses. Deleting a note keeps the usage ledger.

## Checks

Run `npm test`, `npm run lint` and `npx tsc --noEmit`. The archive integration test uses a temporary SQLite database and a simulated model response.

## Reliability and reminders

- Use **Trash** in the sidebar to recover notes or a deleted project within 30 days. Expired entries are purged when Trash is opened. Exports include live notes only.
- Moving a note also moves its descendants. Moving a comment to another project detaches it from its previous parent.
- The web workspace checks for changes on focus, reconnect and every 30 seconds while visible. Clients must share the same server or database.
- **Raw Only** for voice requires provider transcription. It skips classification. Failed uploads can be retried while the capture view stays open.
- Restart both ZeroNote and its desktop notifier after upgrading. The notifier acknowledges a reminder after notify-send succeeds. An optional XWayland/GTK 3 animation runs once per batch. Set ZERONOTE_WAVE=0 in the notifier environment to disable it. Run python3 tests/test_notifier.py to check retry behavior.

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

A named weekday means the upcoming day. **Next Friday** means Friday of the next Monday-based week. Date-only reminders normally use 9am. Prefer named months or YYYY-MM-DD to avoid ambiguous numeric dates. US time abbreviations such as PT and ET use regional daylight-saving rules. Calendar schedules follow the capture zone, while minute and hour intervals measure elapsed time. When a local hour is skipped by daylight saving, the reminder shifts forward through the gap.

The desktop notifier must be running and connected to the same server. It checks every 15 seconds. After downtime it sends one overdue alert and advances to the next future occurrence. **Complete** applies to one occurrence. Use **Stop repeating** in the note menu to clear the schedule. A new manual reminder also replaces the series.

The parser handles common expressions, not every possible sentence. Check the preview, especially for date ranges and multiple time expressions. Turkish examples include **yarım saat sonra**, **on beş dakika sonra**, **akşam saat 8'de**, **25 aralık'ta**, **haftaya cuma**, **her pazartesi saat 9**, and **iki haftada bir pazartesi**. The abbreviations **sat** and **sun** count as weekdays only next to other scheduling words, because they are also Turkish verbs.

## Subscription mode and local MCP

In **Context & AI → AI engine**, select **Claude Code** or **Codex**, then Save. The CLI must be installed for the account running ZeroNote and signed in with Claude or ChatGPT. Install detection checks ~/.local/bin, /usr/local/bin, /usr/bin and /bin. The initial API setting is preserved until you switch. The selected CLI processes summaries, reanalysis and Review using your subscription allowance. Text and context are sent to the provider. No automatic API fallback or voice transcription in subscription mode. Set ZERONOTE_CLI=off on shared deployments. Use a private, trusted local server.

Register the stdio server from the repository root with your preferred clients. Restart existing sessions to refresh the tool list.

```sh
codex mcp add zeronote -- "$(command -v node)" "$PWD/mcp/server.mjs"
claude mcp add --scope user zeronote -- "$(command -v node)" "$PWD/mcp/server.mjs"
agy mcp add zeronote "$(command -v node)" "$PWD/mcp/server.mjs"
```

The adapter connects to loopback port 3000. Optional process environment variables are ZERONOTE_PORT, ZERONOTE_PASSWORD (when the app requires a password), ZERONOTE_PROJECTS (comma-separated project IDs) and ZERONOTE_READ_ONLY=1. The latter two restrict the adapter's tools, not access to the web app. By default clients can read all projects and write notes, reminders, task completions and saved reviews. Raw Only notes are excluded from the MCP view. No deletion tool is exposed. MCP capture uses local reminder parsing without another model request.

## Send to Notion

1. [Create an internal connection](https://www.notion.so/my-integrations) in your Notion workspace with Read content and Insert content. Use the ••• menu on the destination page or database to grant that connection access.
2. Open Settings → Integrations in ZeroNote. Paste the connection token and a page or database link, then choose **Verify and connect**. For databases with multiple sources, use a specific data source ID.
3. Open a note or select up to 40 notes in Review. Choose **Send to Notion**, check the destination, edit the page title and confirm. The new page contains original text and available summaries and details. Raw Only requires separate approval. Archiving is optional and happens after success.

Sending is one-way. Reopen Send to Notion to see existing links. Previously exported IDs are skipped even after changing destinations. After an uncertain delivery check Notion before unlocking the batch. Unlocking after a successful delivery can create duplicates. Disconnect removes the local credential and keeps pages and receipts. To revoke the credential, use Notion. Local connections use ENCRYPTION_SECRET or a private data/notion.key file. Remote databases require ENCRYPTION_SECRET. Keep this key separate from backups. JSON note backups exclude the connection and delivery history. After restoring on another machine, check for existing pages before resending.

**Copy for Notion** and **Download .md** work without a connection. An assistant can also use prepare_notion_export to prepare Markdown for review.

## Capture and keyboard controls

- Type “Call James tomorrow at 8” to see the local reminder before saving. Switch to 20:00 without changing the text. A single-clock recurring reminder keeps the corrected hour. Complex schedules retain their separate times. Editing the text recalculates the preview.
- In Alt+N, F4 switches the preview by 12 hours when available. F3 edits the latest saved note in the selected project, F2 opens tasks. Use YYYY-MM-DD HH:MM for a local time in F3. Clearing the field removes the reminder and any recurrence.
- The web preview runs in the browser. Desktop and Firefox previews require the local server and send drafts only to loopback. Offline captures without a preview are interpreted at sync using the capture timestamp. No AI is called for a preview.
- In the web list, use arrows or J/K to focus rows, Enter to open, E to edit, Ctrl/Cmd+Enter to save, Esc to cancel. Undo is available for 15 seconds after a web edit, task toggle or note deletion. A newer edit invalidates the previous undo token.
- On desktops supporting notification actions, choose Complete, +10 min, +1 hour or Tomorrow 09:00. A snooze that would overlap the next repeat is rejected.
- After editing an exported note, open Send to Notion and choose Append revision. This adds the current text to the original linked page, including when the original export grouped several notes. It does not replace old blocks. Use Settings → Integrations for optional Notion MCP setup with Claude Code or Codex.
- The English product demo is at /welcome. Its example never saves a note.
