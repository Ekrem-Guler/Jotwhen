<img src="public/icon-192.png" width="72" alt="">

# Jotwhen

**Catch every thought.** Type a few words, press Enter, and get back to what you were doing. Your notes stay in a database on your own computer, and reminders in plain English or Turkish work without AI.

[Try the demo](https://zeronote-demo.leapingmelon64.chatgpt.site) · [Quick start](#quick-start) · [Guide](docs/guide.md)

The demo is a simplified version with sample data. Notes stay in your browser tab unless you run the agent, which sends them to Groq.

![The Jotwhen inbox, with a recurring reminder recognized while typing](docs/images/capture.png)

## What it does

- **Captures fast.** Press Ctrl/Cmd + K in the app, use the browser extension, or press Alt+N from anywhere on a Linux desktop. Voice memos can be up to 45 seconds.
- **Understands dates.** “Check launch stats every weekday at 9am” or “yarın akşam 8'de annemi ara” becomes a reminder, and you see the time before you save.
- **Works offline.** Notes typed while the server is unreachable wait on the device and sync later.
- **Uses AI only where you want it.** It can title, summarize and sort a note, or answer questions about notes you select. **Raw Only** notes skip all of that.
- **Lets you choose the AI.** Use your own Gemini, OpenAI, Groq or Hugging Face key (DeepSeek works through Hugging Face), or a Claude Code or Codex subscription.
- **Connects to your tools.** Assistants can read and add notes through a local MCP server, and you can send notes to Notion.

<img src="docs/images/mobile.png" width="280" alt="The inbox on a phone">

## Quick start

You need [Node.js 22 or newer](https://nodejs.org).

**With Claude Code**, paste this line and start a new session:

```sh
claude mcp add --scope user jotwhen -- npx -y --prefer-offline --package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.2.0/jotwhen-1.2.0.tgz jotwhen mcp
```

Then say “remind me to call mom tomorrow at 8pm”. Jotwhen starts by itself, and your notes are at http://localhost:5689. [Codex, Claude Desktop, Cursor and Windows](docs/guide.md#connect-an-assistant) need a slightly different line.

**Without an assistant:**

```sh
npx --package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.2.0/jotwhen-1.2.0.tgz jotwhen
```

Jotwhen keeps running in the background so reminders reach you. The page asks once whether Jotwhen should also start with your computer. If you say no, run the line again or open your assistant after a restart. To stop it, add `stop` to the end of the same line. Jotwhen never updates by itself: a new version gets a new line here. The server listens only on this computer.

### From source

Use this for the Alt+N window on Linux, or to change the code.

```sh
git clone https://github.com/Ekrem-Guler/jotwhen.git
cd jotwhen
npm run setup
```

The first run installs dependencies, builds the app and starts it. Open http://localhost:3000 and keep the terminal open. On macOS you can start it with Jotwhen.command, and on Windows with Jotwhen.cmd. If your system blocks these files, use the commands above. The server listens only on this computer.

After downloading an update, run `npm ci` and `npm run build`, then start it again.

- **npm run doctor** checks dependencies, build, local API, installed assistants and background start without changing configuration.
- **npm run setup -- --mcp** registers Jotwhen with installed Claude Code, Codex and Antigravity clients. Existing registrations are skipped. Review project access in Settings → Integrations first. Restart clients after setup. See [Subscription mode and local MCP](docs/guide.md#subscription-mode-and-local-mcp) for password-protected servers and read-only access.
- **npm run setup -- --desktop** starts Jotwhen when you sign in and shows reminder notifications. Stop any foreground server first and keep the project in place. See [Background start](docs/guide.md#background-start) for how it works on each system and how to remove it. On Linux it installs user services for web and reminders and a Jotwhen Capture application entry. Requires a systemd desktop session, /usr/bin/python3, PyGObject and GTK 3. Existing units are left intact. Assign the printed command to Alt+N in Keyboard Settings if desired.
- **npm run setup -- --all** combines desktop and MCP installation.

### Browser extension

It is not in the extension stores yet, so load it from the project folder. The app must be running.

- **Chrome, Brave or Edge:** open chrome://extensions, turn on Developer mode, choose **Load unpacked** and select the extension folder.
- **Firefox:** open about:debugging#/runtime/this-firefox, choose **Load Temporary Add-on** and select extension/manifest.json. Firefox removes it when it closes.

If you started Jotwhen with npx, set the server address to http://localhost:5689 in the extension.

## What works where

| | Linux | Windows and macOS | Phone |
| --- | --- | --- | --- |
| Web app, offline capture, reminder list | Yes | Yes | With your own online server |
| Browser extension | Yes | Yes | No |
| Reminder notifications | Yes, with Complete and snooze buttons | Yes | No |
| Alt+N window from any app | Yes, installed from source with GTK 3 and systemd | Windows only | No |

## Your data

Notes are in one file, local.db, in [a folder of your own](docs/guide.md#where-notes-are-kept) outside the program, so updating or deleting Jotwhen does not touch them. AI is optional. Saved API keys are encrypted with ENCRYPTION_SECRET or, when it is empty, a random private encryption.key file in the same folder. Keep a copy of that file separate from database copies. Without it the notes stay readable, but saved API keys must be entered again. Remote databases require ENCRYPTION_SECRET.

Jotwhen is made for one person. It has no user accounts and no telemetry of its own.

Until you set up an AI provider, no note text is sent to one. After that, the mode next to the capture box decides:

- **Auto** sends notes longer than eight words for analysis. Tasks and reminders it recognizes are not sent.
- **Always AI** sends every note.
- **Raw Only** sends no note text. Voice recordings still go to the provider for transcription.

When a note is analyzed and contains a link, Jotwhen also opens that link to read the page's title and description.

## Use it on your phone

1. Create a [Turso](https://turso.tech) database and copy `DATABASE_URL` and `DATABASE_AUTH_TOKEN`.
2. Deploy the project to a host such as Vercel with the variables from [.env.example](.env.example).
3. Set a strong `APP_PASSWORD` and a random `ENCRYPTION_SECRET` before the first deployment. **Without a password, anyone with the address can read and change your notes.**
4. Open the address on your phone and choose **Add to Home Screen**.

## Development

Run `npm run dev` in a separate checkout from the one you use every day.

```sh
npm test
npm run lint
npx tsc --noEmit
python3 tests/test_outbox.py
python3 tests/test_notifier.py
```

Tests use temporary databases and simulated model responses, so they never touch your notes or call a provider.

## Support

Jotwhen is free. If it helps you, you can [buy me a coffee](https://github.com/sponsors/Ekrem-Guler).

## License

[MIT](LICENSE)
