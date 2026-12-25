import { parseReminder, switchPeriod } from "@/lib/reminder-parser";
import { nextOccurrence, type RepeatRule } from "@/lib/recurrence";
import { timeWords } from "@/lib/when";

declare const VERSION: string;
const HOUR = 3600000;
const $ = <T extends Element = HTMLElement>(q: string, root: ParentNode = document) => root.querySelector(q) as T;
const all = (q: string) => [...document.querySelectorAll<HTMLElement>(q)];

/* ---------- language ---------- */
type Lang = "en" | "tr";
let lang: Lang = new URLSearchParams(location.search).get("lang") === "tr" ? "tr"
  : new URLSearchParams(location.search).get("lang") === "en" ? "en" : navigator.language.startsWith("tr") ? "tr" : "en";
const t = (en: string, tr: string) => lang === "tr" ? tr : en;
const locale = () => t("en-GB", "tr-TR");
const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const date = (at: number, now = Date.now(), size: "long" | "short" = "long") => new Date(at).toLocaleDateString(locale(), { weekday: size, day: "numeric", month: size,
  ...(new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
function wait(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 1) return t("now", "şimdi");
  if (m < 60) return t(`in ${m} min`, `${m} dakika sonra`);
  const h = Math.round(m / 60);
  if (h < 48) return t(`in ${h} ${h === 1 ? "hour" : "hours"}`, `${h} saat sonra`);
  return t(`in ${Math.round(h / 24)} days`, `${Math.round(h / 24)} gün sonra`);
}

/* ---------- the note ---------- */
type Saved = { text: string; at: number; from: number; repeat?: RepeatRule; own: boolean };
const sample = () => t("Call mom tomorrow at 8pm", "yarın akşam 8'de annemi ara");
const samples = () => lang === "tr"
  ? ["40 dakika sonra ekmeği fırından al", "Cuma 15.00'te faturayı gönder", "her pazartesi 9'da çöpü çıkar"]
  : ["take the bread out in 40 minutes", "send the invoice on Friday at 3pm", "every Monday at 9am put the bins out"];
function example(): Saved {
  const from = Date.now(), text = sample();
  return { text, at: parseReminder(text, from)?.at ?? from + 20 * HOUR, from, own: false };
}
let saved = example();
let answer: "" | "done" | "later" = "";
let flipped = false, typedAt = 0;
const box = $<HTMLTextAreaElement>("#note");

function draft() {
  const text = box.value.trim();
  if (!text) return null;
  const first = parseReminder(text, typedAt), other = first && switchPeriod(first, typedAt);
  return { text, first: flipped && other ? other : first, other: flipped ? first : other };
}
function drawDraft() {
  const d = draft(), raw = box.value, echo = $("#echo");
  echo.textContent = "";
  let end = 0;
  for (const [a, b] of d?.first ? timeWords(raw, typedAt) : []) {
    const mark = document.createElement("mark");
    mark.textContent = raw.slice(a, b);
    echo.append(raw.slice(end, a), mark);
    end = b;
  }
  echo.append((raw ? raw.slice(end) : sample()) + "\u200b");
  echo.classList.toggle("hint", !raw);
  $("#found").textContent = !d ? "" : d.first ? `${date(d.first.at)}, ${clock(d.first.at)}` + (d.first.repeat ? t(", repeats", ", tekrarlar") : "")
    : t("No time in it yet. Add one, such as “at 6”.", "Henüz saat yok. “6'da” gibi bir şey ekle.");
  const flip = $("#flip");
  flip.hidden = !d?.other;
  if (d?.other) flip.textContent = t("Make it ", "Şuna çevir: ") + clock(d.other.at);
  $<HTMLButtonElement>("#save").disabled = !!d && !d.first;
}
function write(text: string) {
  box.value = text; typedAt = Date.now(); flipped = false;
  drawDraft();
}
box.addEventListener("input", () => { typedAt = Date.now(); flipped = false; drawDraft(); });
box.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); $<HTMLFormElement>("#panel").requestSubmit(); } });
$("#flip").addEventListener("click", () => { flipped = !flipped; drawDraft(); });
$("#panel").addEventListener("submit", e => {
  e.preventDefault();
  // Saving an empty box saves the example that is showing in it.
  if (!box.value.trim()) write(sample());
  const d = draft();
  if (!d?.first) return;
  saved = { text: d.text, at: d.first.at, repeat: d.first.repeat, from: Date.now(), own: true };
  answer = "";
  write("");
  box.blur();
  drawSaved(); measure();
  // A small nudge, so it is clear that the page goes on.
  if (scrollY < 200) scrollTo({ top: Math.min(260, $("#ahead").offsetTop) });
});

/* ---------- the page's own time ---------- */
let backY = 1, endY = 2, shift = 0;
const top = (el: Element) => el.getBoundingClientRect().top + scrollY;
const again = () => answer === "later" || !saved.repeat ? saved.at + HOUR : Math.min(nextOccurrence(saved.repeat, saved.at), saved.at + 400 * 24 * HOUR);
function timeAt(y: number) {
  const start = Math.min(Date.now(), saved.at);
  if (y <= 0) return start;
  if (Math.abs(y - backY) <= 1) return saved.at;
  if (y < backY) return start + (saved.at - start) * (y / backY);
  return saved.at + (again() - saved.at) * Math.min(1, (y - backY) / (endY - backY));
}
function measure() {
  shift = Math.round(innerHeight * (innerWidth < 700 ? .3 : .34));
  const max = document.documentElement.scrollHeight - innerHeight;
  endY = Math.max(2, max);
  backY = Math.max(1, Math.min(endY - 1, top($("#slip")) - shift));
  $<HTMLElement>("footer .at").hidden = $<HTMLElement>("#again").hidden;
  for (const mark of all(".at")) mark.textContent = clock(mark.closest("footer") ? again() : mark.closest("#back") ? saved.at : timeAt(top(mark) - shift));
  draw();
}
let shown = -1, rang = false;
function draw() {
  const y = scrollY, at = timeAt(y), d = new Date(at), m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  if (Math.abs(at - shown) > 900) {
    shown = at;
    $("#hh").setAttribute("transform", `rotate(${m / 2})`);
    $("#mh").setAttribute("transform", `rotate(${m * 6})`);
    $("#read").textContent = clock(at);
    $("#day").textContent = date(at, Date.now(), innerWidth < 700 ? "short" : "long");
    $("#gap").textContent = y <= 0 ? t("your time", "senin saatin") : wait(at - Date.now());
    // Weeks would flash past as day and night, so only short waits get dark.
    const night = again() - Date.now() < 60 * HOUR && (d.getHours() >= 20 || d.getHours() < 6);
    if (document.documentElement.classList.toggle("night", night) !== wasNight) {
      wasNight = night;
      $("meta[name=theme-color]").setAttribute("content", night ? "#131b45" : "#ffffff");
    }
  }
  const due = y >= backY - 1 || Date.now() >= saved.at;
  if (due !== rang) { rang = due; ring($("#slip"), due); drawSaved(); }
  const second = !$("#again").hidden && y >= endY - 3;
  if (second !== $("#again").classList.contains("rung")) { ring($("#again"), second); drawSaved(); }
}
let wasNight = false;
function ring(slip: Element, on: boolean) {
  slip.classList.toggle("rung", on);
  const now = $(".now");
  now.classList.remove("ring");
  if (on) { void now.getBoundingClientRect(); now.classList.add("ring"); }
}
function drawSaved() {
  const when = `${date(saved.at)}, ${clock(saved.at)}`;
  $("#ahead").textContent = saved.own
    ? t(`Saved for ${when}. Now scroll: time on this page runs ahead of you, and your note comes back when it gets there.`, `${when} için kaydedildi. Şimdi aşağı kaydır: bu sayfada zaman önden gider, oraya varınca notun geri gelir.`)
    : t("Write one and scroll. Time on this page runs ahead as you go down, and your note comes back when its hour does.", "Bir tane yaz ve aşağı kaydır. İndikçe bu sayfada zaman ilerler, saati gelince notun geri gelir.");
  const slip = $("#slip"), acts = $(".acts", slip);
  $("blockquote", slip).textContent = saved.text;
  $(".state", slip).textContent = !rang ? t(`Waiting for ${clock(saved.at)}`, `${clock(saved.at)} bekleniyor`)
    : answer === "done" ? t("Done. It will not bother you again.", "Tamam. Bir daha rahatsız etmez.")
    : answer === "later" ? t(`Back at ${clock(again())}. Keep scrolling.`, `Yine gelecek: ${clock(again())}. Kaydırmaya devam et.`)
    : saved.own ? t(`It is ${clock(saved.at)}. You asked for this:`, `Saat ${clock(saved.at)}. Bunu sen istemiştin:`)
    : t(`It is ${clock(saved.at)}. This is my example, you did not write one:`, `Saat ${clock(saved.at)}. Sen yazmadığın için bu benim örneğim:`);
  acts.toggleAttribute("inert", !rang || !!answer);
  acts.style.opacity = answer ? ".45" : "";
  $("#after").textContent = t("On your computer this is a normal notification, over whatever you are doing. Windows and Mac show a plain one, Linux adds the Done and snooze buttons.",
    "Bilgisayarında bu, ne yapıyorsan onun üstünde çıkan normal bir bildirim. Windows ve Mac’te sade görünür, Linux’ta tamamla ve ertele düğmeleri de var.");
  const second = $("#again");
  second.hidden = !(answer === "later" || saved.repeat);
  $("blockquote", second).textContent = saved.text;
  $(".state", second).textContent = answer === "later" ? t("An hour later, as you asked:", "Bir saat sonra, istediğin gibi:") : t("It repeats, so here it is again:", "Tekrarladığı için yine geldi:");
}
$("#slip .done").addEventListener("click", () => { answer = "done"; drawSaved(); measure(); });
$("#slip .later").addEventListener("click", () => { answer = "later"; drawSaved(); measure(); });
$("#again .done").addEventListener("click", e => { (e.currentTarget as HTMLButtonElement).textContent = t("Done", "Tamam") + " ✓"; });

/* ---------- the three ways ---------- */
function drawWays() {
  const now = Date.now();
  const lines = lang === "tr" ? ["Perşembe 14.30'da diş hekimi", "Cuma 10'da Ali'ye faturayı göndermemi hatırlat", "15 dakika sonra çamaşırı as"]
    : ["Dentist on Thursday at 2:30pm", "Remind me to send Ali the invoice on Friday at 10am", "Hang the washing in 15 minutes"];
  lines.forEach((line, i) => {
    const at = parseReminder(line, now)?.at;
    $(`#s${i + 1}`).textContent = line;
    if (at) $(`#w${i + 1}`).textContent = (i === 1 ? t("Saved. It will remind you on ", "Kaydettim. Hatırlatma: ") : "") + `${date(at)}, ${clock(at)}`;
  });
}

/* ---------- installing ---------- */
const file = `https://github.com/Ekrem-Guler/Jotwhen/releases/download/v${VERSION}/jotwhen-${VERSION}.tgz`;
const names = { claude: "Claude Code", codex: "Codex", agy: "Antigravity (agy)", desktop: "Claude Desktop", cursor: "Cursor", other: "", none: "" };
type Tool = keyof typeof names;
const phone = /Android|iPhone|iPad/i.test(navigator.userAgent);
const guess = phone ? "windows" : /Mac/i.test(navigator.userAgent) ? "mac" : /Win/i.test(navigator.userAgent) ? "windows" : "linux";
let tool: Tool = "claude", system: "windows" | "mac" | "linux" = guess;
const folders = { windows: "%LOCALAPPDATA%\\Jotwhen", mac: "~/Library/Application Support/Jotwhen", linux: "~/.local/share/jotwhen" };

function radios(id: string, options: [string, string][], chosen: string, pick: (value: string) => void) {
  $(id).replaceChildren(...options.map(([value, name]) => {
    const label = document.createElement("label"), input = document.createElement("input"), span = document.createElement("span");
    Object.assign(input, { type: "radio", name: id.slice(1), value, checked: value === chosen });
    input.addEventListener("change", () => pick(value));
    span.textContent = name;
    label.append(input, span);
    return label;
  }));
}
function step(title: string, html: string, code?: string) {
  const li = document.createElement("li"), h = document.createElement("h3");
  h.textContent = title;
  li.append(h);
  if (html) { const p = document.createElement("p"); p.innerHTML = html; li.append(p); }
  if (code) {
    const div = document.createElement("div"), pre = document.createElement("pre"), copy = document.createElement("button");
    div.className = "code"; pre.textContent = code; pre.tabIndex = 0; copy.type = "button"; copy.textContent = t("Copy", "Kopyala");
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(code); copy.textContent = t("Copied", "Kopyalandı"); }
      catch { getSelection()?.selectAllChildren(pre); copy.textContent = t("Selected, now copy it", "Seçildi, şimdi kopyala"); }
      setTimeout(() => { copy.textContent = t("Copy", "Kopyala"); }, 2500);
    });
    div.append(pre, copy); li.append(div);
  }
  return li;
}
function drawInstall() {
  radios("#tools", (Object.keys(names) as Tool[]).map(k => [k, k === "other" ? t("Another AI program", "Başka bir yapay zekâ programı") : names[k] || t("Just the browser", "Sadece tarayıcı")]), tool, v => { tool = v as Tool; drawSteps(); });
  radios("#systems", [["windows", "Windows"], ["mac", "Mac"], ["linux", "Linux"]], system, v => { system = v as typeof system; drawSteps(); });
  drawSteps();
}
function drawSteps() {
  const win = system === "windows", args = ["-y", "--prefer-offline", `--package=${file}`, "jotwhen", "mcp"];
  const run = (win ? "cmd /c " : "") + "npx " + args.join(" ");
  const terminal = win ? t("Open Command Prompt and paste this", "Komut İstemi’ni aç ve bunu yapıştır") : t("Open a terminal and paste this", "Terminali aç ve bunu yapıştır");
  const json = JSON.stringify({ mcpServers: { jotwhen: win ? { command: "cmd", args: ["/c", "npx", ...args] } : { command: "npx", args } } }, null, 2);
  const merge = t(" If the file already has other servers, add only the <code>jotwhen</code> part.", " Dosyada başka sunucular varsa yalnızca <code>jotwhen</code> bölümünü ekle.");
  const list = [step(t("Have Node.js 22 or newer", "Node.js 22 veya üstü olsun"), t("It is what Jotwhen runs on. If you are not sure you have it, <a href='https://nodejs.org'>install it from nodejs.org</a>.", "Jotwhen onunla çalışır. Kurulu mu bilmiyorsan <a href='https://nodejs.org'>nodejs.org’dan kur</a>."))];
  const say = t("“Remind me to call mom tomorrow at 8pm.” The first start takes a little longer, because it downloads Jotwhen.", "“Yarın akşam 8’de annemi aramamı hatırlat.” İlk açılış Jotwhen’i indirdiği için biraz uzun sürer.");
  if (tool === "none") list.push(
    step(terminal, "", `npx --package=${file} jotwhen`),
    step(t("Write a note in the page that opens", "Açılan sayfaya bir not yaz"), t("The page asks once if Jotwhen should start with your computer. Say yes if you want reminders after a restart.", "Sayfa bir kez, Jotwhen bilgisayarla birlikte başlasın mı diye sorar. Yeniden başlattıktan sonra da hatırlatma istiyorsan evet de.")));
  else if (tool === "claude" || tool === "codex" || tool === "agy") list.push(
    step(terminal, "", (tool === "claude" ? "claude mcp add --scope user jotwhen -- " : `${tool} mcp add jotwhen -- `) + run),
    step(t(`Start a new ${names[tool]} session and say`, `Yeni bir ${names[tool]} oturumu aç ve söyle`), say));
  else if (tool === "other") list.push(
    step(t("Add this to its MCP settings", "Bunu MCP ayarlarına ekle"), t("Any program on your computer that can use MCP servers will do. The model inside does not matter, so DeepSeek works too. A chat you only open in a web page cannot connect. Some programs name the settings differently, so check their guide.", "Bilgisayarında çalışan ve MCP sunucusu ekleyebildiğin her program olur. İçindeki modelin ne olduğu fark etmez, DeepSeek de olur. Yalnızca web sayfasında açılan bir sohbet bağlanamaz. Bazı programlarda ayarın adı farklıdır, o programın rehberine bak."), json),
    step(t("Restart that program and say", "O programı yeniden başlat ve söyle"), say));
  else list.push(
    tool === "desktop" ? step(t("Open its settings file", "Ayar dosyasını aç"), t("In Claude Desktop: Settings, Developer, Edit Config. Paste this into the file and save.", "Claude Desktop’ta: Settings, Developer, Edit Config. Bunu dosyaya yapıştırıp kaydet.") + merge, json)
      : step(t("Open its settings file", "Ayar dosyasını aç"), t("It is <code>.cursor/mcp.json</code> in your home folder. Create it if it is not there. Paste this and save.", "Kullanıcı klasöründeki <code>.cursor/mcp.json</code>. Yoksa oluştur. Bunu yapıştırıp kaydet.") + merge, json),
    step(t(`Close ${names[tool]} completely, open it again and say`, `${names[tool]}’${tool === "cursor" ? "ı" : "u"} tamamen kapat, yeniden aç ve söyle`), say));
  $("#steps").replaceChildren(...list);
  $("#where").innerHTML = t(`In one file on your computer, in <code>${folders[system]}</code>. Deleting the program does not delete them.`, `Bilgisayarında tek bir dosyada, <code>${folders[system]}</code> klasöründe. Programı silmek notları silmez.`);
  const remove = tool === "claude" ? "claude mcp remove jotwhen" : tool === "codex" || tool === "agy" ? `${tool} mcp remove jotwhen` : "";
  $("#leave").innerHTML = t(`Stop it with <code>npx --package=${file} jotwhen stop</code>.`, `<code>npx --package=${file} jotwhen stop</code> ile durdur.`)
    + (remove ? t(` Disconnect it with <code>${remove}</code>.`, ` <code>${remove}</code> ile bağlantısını kaldır.`) : tool === "none" ? "" : t(" Remove the <code>jotwhen</code> part from the settings file.", " Ayar dosyasından <code>jotwhen</code> bölümünü sil."))
    + t(" If you turned on starting with the computer, turn it off in Jotwhen’s settings first. To delete your notes too, delete the folder above.", " Bilgisayarla başlamayı açtıysan önce Jotwhen’in ayarlarından kapat. Notları da silmek istersen yukarıdaki klasörü sil.");
  measure();
}

/* ---------- start ---------- */
$<HTMLElement>("#phone").hidden = !phone;
const english = new Map(all("[data-tr]").map(el => [el, el.innerHTML]));
function speak() {
  document.documentElement.lang = lang;
  for (const [el, en] of english) el.innerHTML = lang === "tr" ? el.dataset.tr! : en;
  const other = $("#lang");
  other.textContent = t("Türkçe", "English"); other.lang = t("tr", "en");
  document.title = t("Jotwhen: jot it, say when", "Jotwhen: yaz geç, saatini söyle");
  box.placeholder = sample(); box.setAttribute("aria-label", t("Try a note", "Bir not dene"));
  $("#try").replaceChildren(...samples().map(text => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = text;
    b.addEventListener("click", () => { write(text); box.focus(); });
    return b;
  }));
  if (!saved.own) saved = example();
  shown = -1;
  drawDraft(); drawWays(); drawSaved(); drawInstall();
}
$("#lang").addEventListener("click", () => { lang = lang === "tr" ? "en" : "tr"; speak(); });
$("#ticks").innerHTML = Array.from({ length: 12 }, (_, i) => `<line y1="-43" y2="${i % 3 ? -41 : -38}" transform="rotate(${i * 30})" stroke="#1a2456" stroke-width="3" stroke-linecap="round" opacity="${i % 3 ? .35 : .8}"/>`).join("");
let queued = false;
addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } }, { passive: true });
new ResizeObserver(measure).observe(document.body);
addEventListener("resize", measure);
setInterval(draw, 1000);
speak();
void document.fonts?.ready.then(measure);
