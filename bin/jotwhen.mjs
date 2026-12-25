#!/usr/bin/env node
// The jotwhen command: npx jotwhen@latest
import { spawn } from "node:child_process";
import { find, folder, page, start, stop, version } from "../desktop/launch.mjs";

const help = `Jotwhen ${version}

  jotwhen          Start Jotwhen in the background and open it
  jotwhen mcp      Connect an assistant (used by Claude Code, Codex and others)
  jotwhen status   Show the address and where your notes are
  jotwhen stop     Stop Jotwhen. Reminders pause until you start it again

Connect Claude Code:
  claude mcp add --scope user jotwhen -- npx -y --prefer-offline jotwhen@latest mcp`;

function open(url) {
  const [file, ...args] = process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler", url]
    : process.platform === "darwin" ? ["open", url] : ["xdg-open", url];
  spawn(file, args, { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
}

async function main(command = "start") {
  if (command === "start") {
    const url = page(await start());
    console.log(`Jotwhen is running at ${url}\nYour notes are in ${folder}\nIt stays on in the background so reminders reach you. To stop it: npx jotwhen@latest stop`);
    if (process.stdout.isTTY) open(url);
  } else if (command === "mcp") await import("../mcp/server.mjs");
  else if (command === "status") {
    const port = await find();
    console.log((port ? "Running at " + page(port) : "Not running") + "\nNotes: " + folder);
  } else if (command === "stop") {
    if (await stop()) console.log("Jotwhen stopped.");
    else {
      const port = await find();
      console.log(port ? "Jotwhen at " + page(port) + " was started another way. Stop it there." : "Jotwhen was not running.");
    }
  } else if (["--version", "-v", "version"].includes(command)) console.log(version);
  else {
    console.log(help);
    if (!["--help", "-h", "help"].includes(command)) process.exitCode = 1;
  }
}

if (Number(process.versions.node.split(".")[0]) < 22) {
  console.error("Jotwhen needs Node.js 22 or newer: https://nodejs.org");
  process.exitCode = 1;
} else main(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
