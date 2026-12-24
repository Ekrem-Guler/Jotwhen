import test from "node:test";
import assert from "node:assert/strict";
import { checkReminders, notification } from "../desktop/reminders.mjs";
import { launchAgent, startupCommand } from "../scripts/autostart.mjs";

test("a reminder is acknowledged after it was shown, and shown only once", async () => {
  const note = { id:"a", remindAt:7, title:"  Call mom ", summary:"**Tonight**", metadata:{repeat:{label:"Every day"}} };
  const shown: string[][] = [], acknowledged: string[] = [], pending = new Set<string>();
  let failSend = true, failAck = true;
  const run = (reminders: unknown[] = [note]) => checkReminders({
    server:"http://local", headers:{"x-zeronote-password":"p"}, pending,
    send: async (title: string, body: string) => { if (failSend) throw new Error("no display"); shown.push([title,body]); },
    request: (async (_url: string, options: RequestInit) => {
      assert.equal(new Headers(options.headers).get("x-zeronote-password"),"p");
      if (options.method !== "POST") return Response.json({reminders});
      if (failAck) return new Response(null,{status:500});
      acknowledged.push(String(options.body));
      return Response.json({ok:true});
    }) as typeof fetch,
  });
  await run(); assert.deepEqual([shown.length,pending.size],[0,0]);
  failSend = false;
  await run(); await run(); assert.deepEqual(shown,[["Call mom","Every day · Tonight"]]);
  assert.equal(pending.size,1);
  failAck = false;
  await run(); assert.deepEqual([shown.length,pending.size],[1,0]);
  assert.deepEqual(acknowledged.map(b => JSON.parse(b)),[{id:"a",remindAt:7}]);
  pending.add("old|1"); await run([]); assert.equal(pending.size,0);
});

test("note text cannot become part of a notification script", () => {
  const title = "-e 'x'; $(calc) \"&<b>", mac = notification("darwin",title,"body"), win = notification("win32",title,"body");
  assert.deepEqual(mac.args.slice(-3),["zeronote",title,"body"]);
  assert.ok(!win.args.join(" ").includes("calc"));
  assert.match(win.env.ZERONOTE_TOAST!,/<text>-e 'x'; \$\(calc\) &#34;&#38;&#60;b&#62;<\/text>/);
});

test("background start survives special characters and Homebrew upgrades", () => {
  const plist = launchAgent("/opt/homebrew/Cellar/node/25.1.0/bin/node","/Users/a/R&D notes/","/Users/a");
  assert.ok(plist.includes("<string>/opt/homebrew/opt/node/bin/node</string>"));
  assert.ok(plist.includes("R&#38;D notes"));
  assert.equal(startupCommand("C:\\Program Files\\nodejs\\node.exe","C:\\Users\\O'Neil\\ZeroNote\\"),
    `powershell.exe -NoProfile -WindowStyle Hidden -Command "& 'C:\\Program Files\\nodejs\\node.exe' 'C:\\Users\\O''Neil\\ZeroNote\\desktop\\background.mjs'"`);
  assert.throws(() => startupCommand("node.exe","C:\\"+"x".repeat(260)),/shorter/);
});
