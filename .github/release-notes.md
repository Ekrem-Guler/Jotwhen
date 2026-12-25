The first release of Jotwhen, an open source app for quick notes and reminders that runs on your own computer.

You need [Node.js 22 or newer](https://nodejs.org). With Claude Code on Linux or macOS, paste this line and start a new session:

```sh
claude mcp add --scope user jotwhen -- npx -y --prefer-offline --package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.0.0/jotwhen-1.0.0.tgz jotwhen mcp
```

Without an assistant:

```sh
npx --package=https://github.com/Ekrem-Guler/Jotwhen/releases/download/v1.0.0/jotwhen-1.0.0.tgz jotwhen
```

Notes are at http://localhost:5689. To stop Jotwhen, add `stop` to the end of the second line. [Windows, Codex, Claude Desktop and Cursor](https://github.com/Ekrem-Guler/Jotwhen/blob/main/docs/guide.md#connect-an-assistant) need a slightly different line.

Good to know:

- Jotwhen is not on npm yet, so the `npx jotwhen@latest` commands it mentions in its messages do not work for now. Use the lines above.
- After you restart the computer, run the line again or open your assistant.
- The Alt+N window works only on Linux, installed from source.
