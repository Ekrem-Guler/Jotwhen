Jotwhen is an open source app for quick notes and reminders that runs on your own computer.

You need [Node.js 22 or newer](https://nodejs.org). With Claude Code on Linux or macOS, paste this line and start a new session:

```sh
claude mcp add --scope user jotwhen -- npx -y --prefer-offline jotwhen@latest mcp
```

Without an assistant:

```sh
npx jotwhen@latest
```

Notes are at http://localhost:5689. To stop Jotwhen, add `stop` to the end of the second line. [Windows, Codex, Claude Desktop and Cursor](https://github.com/Ekrem-Guler/Jotwhen/blob/main/docs/guide.md#connect-an-assistant) need a slightly different line.

New in this version:

- The time you see while typing is no longer hidden under the hook of the j when the note is last in the list.

New in 1.2.0:

- A daily backup. Choose a folder once, and Jotwhen puts a copy of your notes there every day something changed. If Dropbox, OneDrive, Google Drive or iCloud also keeps that folder online, your notes survive a broken or new computer. The copies are not encrypted.
- DeepSeek is one click away in the Hugging Face settings.

If you already use Jotwhen, run `jotwhen stop` the way you started it, remove it from your assistant and add it again with the line above. Your notes stay where they are.

Good to know:

- The Alt+N window works on Windows, and on Linux when installed from source. Mac does not have it yet.
