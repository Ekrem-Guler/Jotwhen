// What npm run setup -- --desktop registers on macOS and Windows.
import { join, win32 } from "node:path";

export const label = "local.zeronote";
export const runKey = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";

const xml = value => value.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`);

export function launchAgent(node, root, home) {
  // Homebrew deletes the versioned folder on upgrade. Its opt link stays valid.
  const stable = node.replace(/\/Cellar\/([^/]+)\/[^/]+\//, "/opt/$1/");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>${xml(stable)}</string><string>${xml(join(root, "desktop/background.mjs"))}</string></array>
  <key>WorkingDirectory</key><string>${xml(root)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/dev/null</string>
  <key>StandardErrorPath</key><string>${xml(join(home, "Library/Logs/ZeroNote.log"))}</string>
</dict></plist>
`;
}

export function startupCommand(node, root) {
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const command = `powershell.exe -NoProfile -WindowStyle Hidden -Command "& ${quote(node)} ${quote(win32.join(root, "desktop\\background.mjs"))}"`;
  // Windows ignores longer entries.
  if (command.length > 260) throw Error("Move the project to a shorter folder path, such as C:\\ZeroNote.");
  return command;
}
