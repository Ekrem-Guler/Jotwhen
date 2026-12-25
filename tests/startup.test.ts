import test from "node:test";
import assert from "node:assert/strict";
import { runEntry, signIn } from "../desktop/startup.mjs";

test("starting at sign-in survives special characters in folder names", () => {
  const linux = signIn("linux","/opt/node","/home/a/100% $x \"q\" \\/bin/jotwhen.mjs",{JOTWHEN_DATA:"/n/ş b"});
  assert.ok(linux.includes('Exec=env "JOTWHEN_DATA=/n/ş b" "/opt/node" "/home/a/100%% \\\\$x \\\\"q\\\\" \\\\\\\\/bin/jotwhen.mjs" login\n'),linux);
  const mac = signIn("darwin","/opt/homebrew/Cellar/node/25.1.0/bin/node","/Users/a/R&D/jotwhen.mjs",{JOTWHEN_PORT:"5700"});
  assert.ok(mac.includes("<string>/opt/homebrew/opt/node/bin/node</string><string>/Users/a/R&#38;D/jotwhen.mjs</string><string>login</string>"));
  assert.ok(mac.includes("<key>JOTWHEN_PORT</key><string>5700</string>"));
  assert.equal(signIn("win32","C:\\node.exe","C:\\Users\\O'Neil ş\\jotwhen.mjs",{JOTWHEN_PORT:"5700"}),
    "\ufeff$env:JOTWHEN_PORT = '5700'\r\n& 'C:\\node.exe' 'C:\\Users\\O''Neil ş\\jotwhen.mjs' login\r\n");
  assert.match(runEntry("C:\\Users\\O'Neil\\start.ps1"),/-File "C:\\Users\\O'Neil\\start.ps1"$/);
  assert.throws(() => runEntry("C:\\"+"x".repeat(260)),/too long/);
});
