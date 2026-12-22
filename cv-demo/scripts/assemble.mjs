import {build} from "esbuild";
import {readFileSync as read,writeFileSync as write} from "node:fs";
const bundled=await build({entryPoints:["ui/app.js"],bundle:true,minify:true,write:false,platform:"browser",target:"es2022",metafile:true});
for (const path of Object.keys(bundled.metafile.inputs))
  if (!/^(ui\/(app|scene|copy)\.js|\.\.\/src\/lib\/(reminder-parser|recurrence|capture-policy)\.ts|\.\.\/node_modules\/(@js-temporal\/polyfill|jsbi|chrono-node)\/.*)$/.test(path))
    throw Error("Unexpected demo dependency "+path);
const js=bundled.outputFiles[0].text;
const css=read("ui/style.css","utf8");
const page=read("ui/index.html","utf8").replace("<!--mark-->",read("../public/icon.svg","utf8"));
const licenses=["chrono-node/LICENSE.txt","jsbi/LICENSE","@js-temporal/polyfill/LICENSE"].map(path=>read("../node_modules/"+path,"utf8")).join("\n");
const assets=Object.fromEntries(Object.entries({"/":[page,"text/html"],"/demo.js":[js,"text/javascript"],"/style.css":[css,"text/css"],"/licenses":[licenses,"text/plain"]}));
const clips=Object.fromEntries(["tr","en"].map(lang=>["/walkthrough-"+lang+".mp4",read("media/stream-"+lang+".mp4").toString("base64")]));
write("worker/index.js","const clips="+JSON.stringify(clips)+";\nconst assets="+JSON.stringify(assets)+";\n"+read("ui/server.js","utf8"));

const targets=[];
if(process.argv.includes("--vercel"))targets.push("vercel/public/");
if(process.argv.includes("--netlify"))targets.push("netlify/public/");
if(process.argv.includes("--cloudflare"))targets.push("cloudflare/public/");
if(targets.length){
  const {mkdirSync,copyFileSync}=await import("node:fs");
  const client=js.replaceAll('"/agent"','"/api/agent"').replaceAll('"/status"','"/api/status"');
  if(!client.includes('"/api/agent"')||!client.includes('"/api/status"'))throw Error("Missing routes");
  for(const out of targets){
    mkdirSync(out,{recursive:true});
    write(out+"index.html",page.replace('href="/licenses"','href="/licenses.txt"'));
    write(out+"demo.js",client);write(out+"style.css",css);write(out+"licenses.txt",licenses);
    for(const lang of ["tr","en"])copyFileSync("media/walkthrough-"+lang+".mp4",out+"walkthrough-"+lang+".mp4");
  }
}
