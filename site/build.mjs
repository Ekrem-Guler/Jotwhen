// Makes site/index.html, one file that can be hosted anywhere: node site/build.mjs
// The page reads times with the app's own code, so the two can never disagree.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const read = file => readFileSync("site/" + file, "utf8");
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const js = await build({ entryPoints: ["site/main.ts"], bundle: true, minify: true, format: "iife", target: "es2022", write: false, define: { VERSION: JSON.stringify(version) }, tsconfig: "tsconfig.json", legalComments: "none" });
const css = read("style.css").replace(/url\((fonts\/[^)]+)\)/g, (_, file) => `url(data:font/woff2;base64,${readFileSync("site/" + file, "base64")})`);
const small = await build({ stdin: { contents: css, loader: "css" }, minify: true, write: false });
const page = read("page.html").replace("/*css*/", () => small.outputFiles[0].text).replace("/*js*/", () => js.outputFiles[0].text.replaceAll("</script", "<\\/script")).replaceAll("{{version}}", version);
writeFileSync("site/index.html", page);
console.log("site/index.html", Math.round(page.length / 1024) + " KB");
