import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { label, launchAgent, runKey, startupCommand } from "./autostart.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
process.chdir(root);
const args=new Set(process.argv.slice(2));
const check=args.has("--check");
const wants=flag=>args.has(flag)||args.has("--all");
const windows=process.platform==="win32";
const next=join(root,"node_modules/next/dist/bin/next");
const node=process.execPath;
const run=(cmd,argv,live=false)=>spawnSync(cmd,argv,live?{stdio:"inherit"}:{encoding:"utf8",timeout:15000});
function required(cmd,argv) {
  const result=run(cmd,argv,true);
  if (result.status!==0) throw Error(cmd+" failed. Check the output above.");
}
function create(file,text,mode=0o600) {
  if (existsSync(file)) return false;
  writeFileSync(file,text,{flag:"wx",mode});
  return true;
}
function mcp() {
  for (const cli of ["codex","claude","agy"]) {
    // Windows npm shims need cmd.exe. Only fixed command names reach the shell.
    const invoke=argv=>windows ? run("cmd.exe",["/d","/c",cli,...argv]) : run(cli,argv);
    if (invoke(["--version"]).status!==0) { console.log(cli+" unavailable, skipping"); continue; }
    if (check) { console.log(cli+" installed"); continue; }
    if (windows && /[%!&|<>^"()]/.test(node+root)) throw Error("Use the manual MCP instructions for this folder.");
    const list=invoke(["mcp","list"]);
    if (/\bzeronote\b/i.test(list.stdout || "")) { console.log(cli+" already configured, unchanged"); continue; }
    if (list.status!==0) { console.warn(cli+" could not list servers, skipped"); process.exitCode=1; continue; }
    const add=["mcp","add",...(cli==="claude"?["--scope","user"]:[]),"zeronote",...(cli==="agy"?[]:["--"]),node,join(root,"mcp/server.mjs")];
    const ok=invoke(add).status===0;
    console.log(cli+(ok?" registered. Restart the client.":" registration failed. See README."));
    if (!ok) process.exitCode=1;
  }
}
const local=()=>fetch("http://127.0.0.1:3000/api/notion",{signal:AbortSignal.timeout(2000),redirect:"error"}).catch(()=>null);
async function background() {
  const mac=process.platform==="darwin";
  if (!mac && !windows) return console.log("Background start is available on Linux, macOS and Windows.");
  const agents=join(homedir(),"Library/LaunchAgents");
  const file=join(agents,label+".plist");
  const installed=mac ? existsSync(file) : run("reg.exe",["query",runKey,"/v","ZeroNote"]).status===0;
  if (check || installed) return console.log("Background start "+(installed?"ready":"not installed")+(check?"":", unchanged"));
  if (await local()) throw Error("Stop the running ZeroNote server first, then run this again.");
  if (mac) {
    if (/\/(Desktop|Documents|Downloads)\//.test(root)) console.warn("macOS may block background access to this folder. If ZeroNote does not start, move it to your home folder and run setup again.");
    mkdirSync(agents,{recursive:true});
    create(file,launchAgent(node,root,homedir()),0o644);
    required("/bin/launchctl",["bootstrap","gui/"+process.getuid(),file]);
  } else {
    required("reg.exe",["add",runKey,"/v","ZeroNote","/t","REG_SZ","/d",startupCommand(node,root),"/f"]);
    spawn(node,[join(root,"desktop/background.mjs")],{cwd:root,detached:true,stdio:"ignore",windowsHide:true}).unref();
  }
  console.log("ZeroNote now starts when you sign in. Open http://localhost:3000\nTo see a test notification: node desktop/background.mjs --test");
}
async function desktop() {
  if (process.platform!=="linux") return background();
  const python="/usr/bin/python3";
  const gtk=run(python,["-c","import gi; gi.require_version('Gtk','3.0'); from gi.repository import Gtk, Gio"]).status===0;
  const systemd=run("systemctl",["--user","show-environment"]).status===0;
  console.log("Linux desktop · GTK "+(gtk?"ready":"missing")+" · systemd user session "+(systemd?"ready":"missing"));
  if (check) return;
  if (!gtk || !systemd) throw Error("Install Python 3, PyGObject and GTK 3 in a systemd desktop session.");
  if (/[\n\r"\\%$`]/.test(root+node)) throw Error("Use a simple project path for desktop services.");
  const config=process.env.XDG_CONFIG_HOME || join(homedir(),".config");
  const units=join(config,"systemd/user");
  const apps=join(process.env.XDG_DATA_HOME || join(homedir(),".local/share"),"applications");
  mkdirSync(units,{recursive:true});
  mkdirSync(apps,{recursive:true});
  const services=[];
  for (const [name,cmd] of [
    ["zeronote",'"'+node+'" "'+next+'" start -H 127.0.0.1 -p 3000'],
    ["zeronote-notifier",python+' "'+join(root,"desktop/zeronote-notifier.py")+'"']
  ]) {
    const file=name+".service";
    if (run("systemctl",["--user","cat",file]).status===0 || !create(join(units,file),
      "[Unit]\nDescription="+name+"\n[Service]\nWorkingDirectory="+root+"\nExecStart="+cmd+"\nRestart=on-failure\nRestartSec=5\n[Install]\nWantedBy=default.target\n")) {
      console.log(file+" exists, unchanged");
    } else services.push(file);
  }
  if (services.length) {
    required("systemctl",["--user","daemon-reload"]);
    required("systemctl",["--user","enable","--now",...services]);
  }
  const capture=python+' "'+join(root,"desktop/zeronote-capture.py")+'"';
  create(join(apps,"zeronote-capture.desktop"),"[Desktop Entry]\nType=Application\nName=ZeroNote Capture\nExec="+capture+"\nTerminal=false\nCategories=Office;\n",0o755);
  console.log("Open ZeroNote Capture in Applications. Optional keyboard shortcut (Alt+N) command:\n"+capture);
}
async function main() {
  if ([...args].some(a=>!["--check","--mcp","--desktop","--all"].includes(a))) throw Error("Options: --check, --mcp, --desktop, --all");
  if (Number(process.versions.node.split(".")[0])<22) throw Error("Install Node.js 22 or newer.");
  const web=!args.size || wants("--desktop");
  const built=existsSync(".next/BUILD_ID");
  const installed=existsSync(next)&&existsSync("node_modules/@modelcontextprotocol/sdk/package.json");
  if (check) {
    console.log("Node "+process.version+" · dependencies "+(installed?"ready":"missing")+" · build "+(built?"found":"missing"));
    const response=await local();
    console.log("Local API "+(response?"HTTP "+response.status:"offline"));
    await desktop();
    mcp();
    return;
  }
  if (!installed) required(node,[process.env.npm_execpath || "npm","ci"]);
  if (web && (!built || !installed)) required(node,[next,"build"]);
  if (wants("--mcp")) mcp();
  if (wants("--desktop")) await desktop();
  else if (web) {
    const response=await local();
    if (response) {
      if (![200,401].includes(response.status) || !response.headers.get("content-type")?.includes("application/json")) throw Error("Port 3000 is occupied.");
      console.log("Already running at http://localhost:3000");
    } else required(node,[next,"start","-H","127.0.0.1","-p","3000"]);
  }
}
main().catch(e=>{console.error(e.message); process.exitCode=1;});
