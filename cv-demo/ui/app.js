import {landscape} from "./scene.js";
import {examples,samples,tr} from "./copy.js";
import {parseReminder,switchPeriod} from "../../src/lib/reminder-parser";
import {advance} from "../../src/lib/recurrence";

const by=id=>document.getElementById(id);
const el=(tag,text,cls)=>{
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  if(cls) node.className=cls;
  return node;
};
function btn(label,fn,cls){const button=el("button",label,cls);button.onclick=fn;return button}
const output=by("output"),draft=by("draft"),clock=by("clock");
let lang="tr",page="write",preset=true;
const t=k=>tr(k,lang);
const stage=by("stage"),drawer=by("drawer"),write=by("write");
for(let i=0;i<18;i++)document.querySelector(".binding").append(el("i"));
const motion=landscape();
function animate(node,frames,ms=380){
  if(!document.body.classList.contains("still"))node.animate(frames,{duration:ms,easing:"cubic-bezier(.18,.77,.25,1)"});
}
function turn(next){
  if(drawer.open)drawer.close();
  const change=page!==next;
  page=next;
  stage.dataset.page=page;
  write.hidden=page!=="write";
  output.hidden=!write.hidden;
  by("headline").hidden=by("privacy").hidden=write.hidden;
  if(change){
    animate(by("book"),[{opacity:.35,transform:"perspective(1100px) rotateX(-9deg) translateY(18px)"},{opacity:1,transform:"none"}],500);
    window.scrollTo(0,0)
  }
  controls();
}
function error(msg){by("message").textContent=msg}
function sampleText(){preset=true;draft.value=examples[lang][example];preview()}
function language(code){
  lang=code;document.documentElement.lang=lang;document.title=t("title");
  for(const item of document.querySelectorAll("[data-t]"))item.textContent=t(item.dataset.t);
  for(const b of document.querySelectorAll(".close"))b.setAttribute("aria-label",t("close"));
  for(const code of ["tr","en"])by(code).setAttribute("aria-pressed",String(code===lang));
  by("headline").replaceChildren(t("heading"),el("em",t("accent")));
  draft.placeholder=t("placeholder");draft.setAttribute("aria-label",t("placeholder"));
  by("guide").replaceChildren(...[1,2,3,4].map(i=>el("p",t("help"+i))));
  for (const note of notes) if(note.seed!==undefined)[note.title,note.text]=samples[lang][note.seed];
  by("quickDraft").placeholder=t("quickHint");by("quickDraft").setAttribute("aria-label",t("quick"));by("watch").setAttribute("aria-label",t("watch"));
  by("inbox").setAttribute("aria-label",t("inbox"));
  by("motion").setAttribute("aria-label",lang==="tr"?"Hareketi aç veya kapat":"Toggle motion");
  by("run").title=t("run")+" (Ctrl / ⌘ + Enter)";
  if(preset) draft.value=examples[lang][example];
  error("");showClock();
  if(selected)detail(selected);
  setFilter(filter);motion();
}
let notes=[],filter=0,example=0,selected=null,active=null,connection=false,reference,detected,other,suppressed=false;
const fmt=at=>new Date(at).toLocaleString(lang==="tr"?"tr-TR":"en-GB",{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const schedule=r=>r?fmt(r.at)+(r.repeat?" · "+(lang==="tr"?"Tekrarlı":r.repeat.label):""):"";
function controls(){
  const locked=!!active||!!selected?.proposal;
  by("inbox").disabled=by("quickOpen").disabled=locked;
  by("tr").disabled=by("en").disabled=!!active;
  by("clear").disabled=locked||!draft.value;
  by("connection").textContent=connection?t("live"):t("offline");
  draft.disabled=locked;
  by("sample").disabled=locked;
  by("raw").disabled=locked||!draft.value.trim();
  by("run").disabled=locked||!draft.value.trim()||!connection;
  for(const b of clock.querySelectorAll("button")) b.disabled=locked;
}
function renderClock(clock,detected,other,suppressed,change){
  clock.replaceChildren();
  if(detected){
    if(!suppressed) {
      clock.append(el("span",schedule(detected),"date"));
      if(other) clock.append(btn(lang==="tr"?new Date(other.at).toTimeString().slice(0,5)+" yap":"Switch to "+new Date(other.at).toTimeString().slice(0,5),()=>{
        change(other,detected,suppressed);
        animate(clock.firstChild,[{transform:"rotateX(85deg)",opacity:0},{transform:"none",opacity:1}]);
      }));
    }
    const remove=btn(suppressed?t("restore"):"×",()=>change(detected,other,!suppressed),"remove");
    if(!suppressed){remove.title=t("remove");remove.setAttribute("aria-label",t("remove"))}
    clock.append(remove);
  }
}
function showClock(){
  renderClock(clock,detected,other,suppressed,(value,alt,off)=>{detected=value;other=alt;suppressed=off;showClock()});
  controls();
}
function preview(){
  error("");reference=Date.now();
  suppressed=false;
  detected=parseReminder(draft.value,reference);
  other=detected&&switchPeriod(detected,reference);
  showClock();
}
function step(icon,name,value){
  const line=el("div",null,"step"),copy=el("div");
  copy.append(el("strong",name),el("p",value));
  line.append(el("i",icon),copy);return line;
}
function intro(){turn("write");output.replaceChildren()}
function reset(){
  if(active) active.abort();
  active=null;selected=null;example=0;by("quickDraft").value="";
  notes=samples[lang].map(([title,text],seed)=>({title,text,seed,category:"Sample",tasks:[],done:false}));
  sampleText();intro();setFilter(0);
}
function setFilter(value){
  filter=value;
  Array.from(by("filters").children).forEach((b,i)=>b.setAttribute("aria-pressed",String(i===value)));
  list();
}
function check(value,label,change){
  const c=el("input");c.type="checkbox";c.checked=value;c.setAttribute("aria-label",label);
  c.onchange=()=>change(c.checked);return c;
}
function complete(n,state){
  n.done=state;
  for(const t of n.tasks)t.done=state;
  if(state&&n.when?.repeat){
    const next=advance(n.when.repeat,Math.max(Date.now(),n.when.at));
    if(next){
      n.done=false;n.when.at=next;
      for(const t of n.tasks)t.done=false;
    }
  }
  list();
  if(selected===n) detail(n);
}
function list(){
  by("count").textContent=notes.length;
  const target=by("list");target.replaceChildren();
  const locked=!!active||!!selected?.proposal;
  for(const n of notes){
    if(filter!==0&&(filter===2)!==n.done)continue;
    const row=el("div",null,"note"+(n.done?" done":""));
    const button=btn("",()=>{selected=n;detail(n)});
    const count=n.tasks.length?n.tasks.filter(t=>t.done).length+"/"+n.tasks.length+" "+t("done"):"";
    button.append(el("span",n.title),el("small",[t(n.category),schedule(n.when),count].filter(Boolean).join(" · ")));
    const box=check(n.done,t("finished")+" "+n.title,v=>complete(n,v));
    button.disabled=box.disabled=locked;
    row.append(box,button);target.append(row);
  }
  if(!target.children.length)target.append(el("p",t("empty"),"muted"));
}

function trace(n){
  const d=el("details");d.open=false;
  const a=n.report;
  d.append(el("summary",t("tools")+" · "+a.tokens+" token · "+(a.elapsed/1000).toFixed(1)+(lang==="tr"?" sn":" s")),
    step("✓","search_notes",a.keys.join(", ")+" · "+a.matches.length+" "+t("matched")),
    step("✓","propose_plan",a.tasks.length+" "+t("suggested")+" · "+a.model));
  for(const match of a.matches)d.append(el("p",match,"muted"));
  return d;
}
function detail(n){
  turn(n.proposal?"plan":"detail");
  output.replaceChildren(el("div",n.proposal?t("plan"):t(n.category)+(n.done?" · "+t("completed"):""),"tag"),el("h3",n.title));
  if(n.when)output.append(el("p",schedule(n.when),"meta"));
  if(n.report||n.seed!==undefined)output.append(el("p",n.report?.summary||n.text));
  if(n.report){
    output.append(trace(n));
    const original=el("details");original.append(el("summary",t("original")),el("p",n.text));output.append(original);
  }
  const actions=el("div",null,"row actions");
  if(n.proposal){

    const accept=btn(t("save"),()=>{
      n.tasks=n.tasks.filter(t=>t.text.trim());n.proposal=false;
      notes.unshift(n);preset=false;draft.value="";preview();setFilter(0);detail(n);
    },"primary");
    function validate(){accept.disabled=!n.tasks.some(t=>t.text.trim())}
    for(const item of n.tasks){
      const row=el("div",null,"task"),field=el("textarea");
      field.value=item.text;field.rows=2;field.maxLength=320;field.setAttribute("aria-label",t("task"));
      field.oninput=()=>{item.text=field.value;validate()};
      const remove=btn("×",()=>{n.tasks=n.tasks.filter(x=>x!==item);row.remove();validate()});
      remove.setAttribute("aria-label",t("removeTask"));
      row.append(field,remove);output.append(row);
    }
    validate();
    actions.append(accept,btn(t("discard"),()=>{selected=null;intro();controls();list();draft.focus()}));
  }else{

    for(const item of n.tasks){
      const row=el("label",null,"task");
      row.append(check(item.done,item.text,v=>{item.done=v;if(n.tasks.every(t=>t.done))complete(n,true);else{n.done=false;list();detail(n)}}),el("span",item.text));
      output.append(row);
    }
    actions.append(btn(t("next"),()=>{selected=null;intro();draft.focus()},"primary"),
      btn(n.done?t("reopen"):t("finished"),()=>complete(n,!n.done),"quiet"),
      btn(t("delete"),()=>{notes=notes.filter(other=>other!==n);selected=null;intro();list()}));
  }
  output.append(actions);controls();
  if(n.done)animate(output.firstChild,[{opacity:0,transform:"translateX(-6px)"},{opacity:1,transform:"none"}]);
}
async function capture(raw){
  if(active||selected?.proposal||!draft.value.trim())return;
  const text=draft.value.trim(),when=suppressed?null:detected;
  if(when&&when.at<=Date.now()){preview();error(t("expired"));return}
  const n={text,when,title:text,category:"Raw",raw,tasks:[],done:false};
  if(raw){
    selected=n;notes.unshift(n);preset=false;draft.value="";preview();setFilter(0);detail(n);return;
  }
  const controller=new AbortController();
  active=controller;selected=null;controls();list();
  const context=notes.filter(x=>!x.raw).slice(0,12).map(x=>(x.title+" · "+x.text).slice(0,500));
  error("");turn("thinking");
  output.replaceChildren(el("div","Groq · GPT-OSS 20B","tag"),el("h3",t("waiting")),
    el("div",null,"waves"),step("✓",t("time"),schedule(when)),step("…",t("search"),"search_notes"),
    btn(t("cancel"),()=>{controller.abort();active=null;intro();list()}));
  for(let i=0;i<21;i++)output.querySelector(".waves").append(el("i"));
  const timeout=setTimeout(()=>controller.abort(),48000);
  try{
    const res=await fetch("/agent",{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
      body:JSON.stringify({text,context,language:lang,schedule:schedule(when)})});
    const data=await res.json();
    if(controller!==active)return;
    if(!res.ok)throw Error(String(res.status));
    selected={...n,report:data,title:data.title,category:data.category,proposal:true,tasks:data.tasks.map(text=>({text,done:false}))};
    detail(selected);
  }catch(e){
    if(controller===active){intro();error(t(e.message==="429"?"limit":"fail"))}
  }finally{
    clearTimeout(timeout);
    if(active===controller){active=null;controls();list()}
  }
}
draft.oninput=()=>{preset=false;preview()};
draft.onkeydown=e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!by("run").disabled){e.preventDefault();capture(false)}};
by("raw").onclick=()=>capture(true);by("run").onclick=()=>capture(false);
by("sample").onclick=()=>{example=(example+1)%examples[lang].length;sampleText();animate(draft,[{opacity:0,transform:"translateY(6px)"},{opacity:1,transform:"none"}])};
by("clear").onclick=()=>{draft.value="";preset=false;preview();draft.focus()};
by("reset").onclick=()=>{if(confirm(t("resetConfirm")))reset()};
by("about").onclick=by("help").onclick=()=>by("info").showModal();
by("inbox").onclick=()=>drawer.showModal();
for(const dialog of document.querySelectorAll("dialog")){
  dialog.querySelector(".close").onclick=()=>dialog.close();
  dialog.onclick=e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()}};
}
Array.from(by("filters").children).forEach((b,i)=>b.onclick=()=>setFilter(i));
for(const code of ["tr","en"])by(code).onclick=()=>{if(lang!==code)language(code)};
reset();language("tr");
fetch("/status").then(r=>r.json()).then(data=>{connection=data.enabled}).catch(()=>{}).finally(()=>{
  if(!connection)error(t("offline"));controls();if(by("quick").open)renderQuick()
});

const quick=by("quick"),quickDraft=by("quickDraft");
let quickAt,quickOther,quickOff=false;
function quickPreview(){
  const ref=Date.now();
  quickAt=parseReminder(quickDraft.value,ref);
  quickOther=quickAt&&switchPeriod(quickAt,ref);
  quickOff=false;
  renderQuick();
}
function renderQuick(){
  renderClock(by("quickClock"),quickAt,quickOther,quickOff,(value,alt,off)=>{
    quickAt=value;quickOther=alt;quickOff=off;renderQuick();quickDraft.focus();
  });
  by("quickSave").disabled=!quickDraft.value.trim();
  by("quickRun").disabled=!connection||!quickDraft.value.trim();
}
function openQuick(){
  if(active||selected?.proposal||document.querySelector("dialog[open]"))return;
  if(!quickDraft.value || quickAt?.at<=Date.now())quickPreview();
  renderQuick();
  quick.showModal();quickDraft.focus();
}
function submitQuick(raw){
  if(!quickDraft.value.trim()||(!raw&&!connection))return;
  if(!raw&&!preset&&draft.value.trim()&&!confirm(t("overwrite")))return;
  const previous={text:draft.value,detected,other,suppressed,preset};
  selected=null;intro();preset=false;draft.value=quickDraft.value;
  detected=quickAt;other=quickOther;suppressed=quickOff;showClock();
  quick.close();quickDraft.value="";
  const expired=detected&&!suppressed&&detected.at<=Date.now();
  const result=capture(raw);
  if(raw&&!expired){
    draft.value=previous.text;detected=previous.detected;other=previous.other;suppressed=previous.suppressed;preset=previous.preset;showClock();
  }
  return result;
}
by("quickOpen").onclick=openQuick;
quickDraft.oninput=quickPreview;
quickDraft.onkeydown=e=>{
  if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();submitQuick(!(e.metaKey||e.ctrlKey))}
};
by("quickSave").onclick=()=>submitQuick(true);
by("quickRun").onclick=()=>submitQuick(false);
document.addEventListener("keydown",e=>{
  if(e.altKey&&e.code==="KeyN"&&!e.ctrlKey&&!e.metaKey&&!e.repeat){
    e.preventDefault();if(quick.open)quick.close();else openQuick();
  }
});
const movie=by("movie"),player=by("player");
function openMovie(videoLang){
  const code=videoLang==="en"?"en":"tr";
  by("movieTr").setAttribute("aria-pressed",String(code==="tr"));
  by("movieEn").setAttribute("aria-pressed",String(code==="en"));
  const nextSrc="/walkthrough-"+code+".mp4";
  if(player.getAttribute("src")!==nextSrc){
    player.pause();
    player.src=nextSrc;
    player.load();
  }
  if(!movie.open)movie.showModal();
  player.play().catch(()=>{});
}
by("watch").onclick=()=>openMovie(lang);
by("watchTr").onclick=()=>openMovie("tr");
by("watchEn").onclick=()=>openMovie("en");
by("movieTr").onclick=()=>openMovie("tr");
by("movieEn").onclick=()=>openMovie("en");
movie.onclose=()=>{player.pause();player.removeAttribute("src");player.load()};
