const ext = typeof browser !== "undefined" ? browser : chrome;
const DEFAULT_SERVER_URL = "http://localhost:3000";

const mode = document.getElementById("mode");
mode.addEventListener("change", () => {
  void storageSet({ mode: mode.value });
  noteInput.focus();
});
const noteInput = document.getElementById("noteInput");
const projectSelect = document.getElementById("projectSelect");
const replyRow = document.getElementById("replyRow");
const parentSelect = document.getElementById("parentSelect");
const replyLastBtn = document.getElementById("replyLastBtn");
const remindSelect = document.getElementById("remindSelect");
const customRemindPanel = document.getElementById("customRemindPanel");
const customRemindInput = document.getElementById("customRemindInput");
const charCount = document.getElementById("charCount");
const sendBtn = document.getElementById("sendBtn");
const statusLine = document.getElementById("statusLine");

const newProjectBtn = document.getElementById("newProjectBtn");
const newProjectPanel = document.getElementById("newProjectPanel");
const newProjectInput = document.getElementById("newProjectInput");
const createProjectBtn = document.getElementById("createProjectBtn");

const settingsBtn = document.getElementById("settingsBtn");
const settingsPanel = document.getElementById("settingsPanel");
const serverUrlInput = document.getElementById("serverUrlInput");
const passwordInput = document.getElementById("passwordInput");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");

let serverUrl = DEFAULT_SERVER_URL;
let appPassword = "";
let sending = false;
let allProjects = [];
let allNotes = [];

function storageGet(keys) {
  return new Promise((resolve) => {
    try {
      const maybePromise = ext.storage.local.get(keys, (res) => resolve(res || {}));
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then((res) => resolve(res || {})).catch(() => resolve({}));
      }
    } catch {
      resolve({});
    }
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    try {
      const maybePromise = ext.storage.local.set(obj, () => resolve());
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(() => resolve()).catch(() => resolve());
      }
    } catch {
      resolve();
    }
  });
}

function showStatus(msg, type) {
  statusLine.textContent = msg;
  statusLine.className = `status ${type}`;
}

function clearStatus() {
  statusLine.textContent = "";
  statusLine.className = "status hidden";
}

function normalizeUrl(raw) {
  return (raw || DEFAULT_SERVER_URL).trim().replace(/\/+$/, "");
}

function buildHeaders() {
  const headers = { "Content-Type": "application/json" };
  if (appPassword) {
    headers["x-zeronote-password"] = appPassword;
  }
  return headers;
}

function shortLabel(str, max = 34) {
  const clean = (str || "").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function getRecentNotesForProject(projectId) {
  return allNotes
    .filter((n) => (n.projectId || "default") === (projectId || "default"))
    .slice(0, 15);
}

function syncReplyUi() {
  const pid = parentSelect.value;
  const projectNotes = getRecentNotesForProject(projectSelect.value);
  const latestNote = projectNotes[0] || null;

  if (pid) {
    parentSelect.classList.add("replying");
    const target = projectNotes.find((n) => n.id === pid);
    const label = target ? shortLabel(target.title || target.rawText, 28) : "note";
    noteInput.placeholder = `Comment on "${label}"... (Enter to save)`;
  } else {
    parentSelect.classList.remove("replying");
    noteInput.placeholder = "Quick note... (Enter to save)";
  }

  if (latestNote && pid === latestNote.id) {
    replyLastBtn.classList.add("active");
    replyLastBtn.textContent = "× Clear";
  } else {
    replyLastBtn.classList.remove("active");
    replyLastBtn.textContent = "↳ Last";
  }
}

function populateParentNotes(projectId, preserveParentId = "") {
  const projectNotes = getRecentNotesForProject(projectId);
  parentSelect.innerHTML = "";

  const noneOpt = document.createElement("option");
  noneOpt.value = "";
  noneOpt.textContent = "New standalone note";
  parentSelect.appendChild(noneOpt);

  if (projectNotes.length === 0) {
    replyRow.classList.add("hidden");
    parentSelect.value = "";
    syncReplyUi();
    return;
  }

  replyRow.classList.remove("hidden");
  projectNotes.forEach((n, idx) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    const title = shortLabel(n.title || n.rawText);
    opt.textContent = idx === 0 ? `↳ Last: ${title}` : `↳ ${title}`;
    parentSelect.appendChild(opt);
  });

  if (preserveParentId && projectNotes.some((n) => n.id === preserveParentId)) {
    parentSelect.value = preserveParentId;
  } else {
    parentSelect.value = "";
  }
  syncReplyUi();
}

function populateProjects(projects, selectedId) {
  if (!Array.isArray(projects) || projects.length === 0) return;
  allProjects = projects;
  projectSelect.innerHTML = "";
  for (const p of projects) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    projectSelect.appendChild(opt);
  }
  if (selectedId && projects.some((p) => p.id === selectedId)) {
    projectSelect.value = selectedId;
  }
  populateParentNotes(projectSelect.value, parentSelect.value);
}

async function refreshBootstrap(selectedProjectId) {
  try {
    const res = await fetch(`${serverUrl}/api/bootstrap?capture=extension`, {
      method: "GET",
      headers: buildHeaders(),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.notes)) {
      allNotes = data.notes.slice(0, 60).map((n) => ({
        id: n.id,
        projectId: n.projectId || "default",
        title: n.title || "",
        rawText: n.rawText || "",
      }));
      await storageSet({ cachedNotes: allNotes });
    }
    if (Array.isArray(data.projects) && data.projects.length > 0) {
      populateProjects(data.projects, selectedProjectId);
      await storageSet({ cachedProjects: data.projects });
    }
  } catch {
    // Keep cached data silently if offline
  }
}

async function init() {
  const saved = await storageGet([
    "serverUrl",
    "appPassword",
    "lastProjectId",
    "mode",
    "cachedProjects",
    "cachedNotes",
  ]);
  mode.value = saved.mode || "auto";
  serverUrl = normalizeUrl(saved.serverUrl);
  appPassword = saved.appPassword || "";
  serverUrlInput.value = serverUrl;
  passwordInput.value = appPassword;

  if (Array.isArray(saved.cachedNotes)) {
    allNotes = saved.cachedNotes;
  }
  if (Array.isArray(saved.cachedProjects)) {
    populateProjects(saved.cachedProjects, saved.lastProjectId);
  } else {
    populateParentNotes("default");
  }

  noteInput.focus();
  void refreshBootstrap(saved.lastProjectId);
}

async function sendNote() {
  const text = noteInput.value.trim();
  if (!text || sending) return;

  sending = true;
  sendBtn.disabled = true;
  clearStatus();

  try {
    const projectId = projectSelect.value || "default";
    const parentId = parentSelect.value || undefined;
    const remindPreset = remindSelect.value;
    let remindAt;
    let remindInMinutes;
    if (remindPreset === "custom") {
      const parsed = customRemindInput.value
        ? Date.parse(customRemindInput.value)
        : NaN;
      if (!Number.isFinite(parsed) || parsed <= Date.now()) {
        showStatus("Pick a future custom reminder time", "err");
        sending = false;
        sendBtn.disabled = false;
        return;
      }
      remindAt = parsed;
    } else if (remindPreset === "tomorrow") {
      const t = new Date();
      t.setDate(t.getDate() + 1);
      t.setHours(9, 0, 0, 0);
      remindAt = t.getTime();
    } else if (remindPreset && remindPreset !== "off") {
      remindInMinutes = Number(remindPreset);
    }

    const res = await fetch(`${serverUrl}/api/notes`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({
        text,
        projectId,
        parentId,
        mode: mode.value,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(schedule?.at && !remindPreset ? {previewTime:schedule.reference,previewAt:schedule.at,switchPeriod:!!schedule.flip} : {}),
        disableReminder: remindPreset === "off",
        remindAt,
        remindInMinutes,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showStatus(data.error || `Error (${res.status})`, "err");
      sending = false;
      sendBtn.disabled = false;
      return;
    }

    if (data.note) {
      allNotes.unshift({
        id: data.note.id,
        projectId: data.note.projectId || projectId,
        title: data.note.title || text,
        rawText: data.note.rawText || text,
      });
      await storageSet({
        lastProjectId: projectId,
        cachedNotes: allNotes.slice(0, 60),
      });
    } else {
      await storageSet({ lastProjectId: projectId });
    }

    noteInput.value = "";
    queuePreview();
    charCount.textContent = "0/500";
    const at = data.note?.remindAt;
    const label = data.note?.metadata?.repeat?.label;
    showStatus(data.ask ? "Saved without a reminder: no time found in the note" : at ? (label || "Reminder") + " · " + new Date(at).toLocaleString() : parentId ? "Comment saved ✓" : "Saved ✓", "ok");
    setTimeout(() => window.close(), data.ask ? 2600 : at ? 1400 : 380);
  } catch {
    showStatus(`Cannot reach ${serverUrl}`, "err");
    sending = false;
    sendBtn.disabled = false;
  }
}

async function createProject() {
  const name = newProjectInput.value.trim();
  if (!name) return;

  createProjectBtn.disabled = true;
  clearStatus();
  try {
    const res = await fetch(`${serverUrl}/api/projects`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.project) {
      showStatus(data.error || "Could not create project", "err");
      return;
    }

    const updated = allProjects.some((p) => p.id === data.project.id)
      ? allProjects
      : [...allProjects, data.project];
    populateProjects(updated, data.project.id);
    await storageSet({
      cachedProjects: updated,
      lastProjectId: data.project.id,
    });

    newProjectInput.value = "";
    newProjectPanel.classList.add("hidden");
    showStatus(`Project "${data.project.name}" created`, "ok");
    setTimeout(clearStatus, 1400);
    noteInput.focus();
  } catch {
    showStatus(`Cannot reach ${serverUrl}`, "err");
  } finally {
    createProjectBtn.disabled = false;
  }
}

noteInput.addEventListener("input", () => {
  const len = noteInput.value.length;
  charCount.textContent = `${len}/500`;
  sendBtn.disabled = !noteInput.value.trim() || sending;
});

noteInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    void sendNote();
  } else if (e.key === "Escape") {
    window.close();
  }
});

projectSelect.addEventListener("change", () => {
  void storageSet({ lastProjectId: projectSelect.value });
  populateParentNotes(projectSelect.value);
  noteInput.focus();
});

parentSelect.addEventListener("change", () => {
  syncReplyUi();
  noteInput.focus();
});

replyLastBtn.addEventListener("click", () => {
  const projectNotes = getRecentNotesForProject(projectSelect.value);
  const latest = projectNotes[0];
  if (!latest) return;
  parentSelect.value = parentSelect.value === latest.id ? "" : latest.id;
  syncReplyUi();
  noteInput.focus();
});

remindSelect.addEventListener("change", () => {
  if (remindSelect.value === "custom") {
    customRemindPanel.classList.remove("hidden");
    customRemindInput.focus();
  } else {
    customRemindPanel.classList.add("hidden");
    noteInput.focus();
  }
});

sendBtn.addEventListener("click", () => {
  void sendNote();
});

newProjectBtn.addEventListener("click", () => {
  settingsPanel.classList.add("hidden");
  newProjectPanel.classList.toggle("hidden");
  if (!newProjectPanel.classList.contains("hidden")) {
    newProjectInput.focus();
  } else {
    noteInput.focus();
  }
});

newProjectInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    void createProject();
  } else if (e.key === "Escape") {
    newProjectPanel.classList.add("hidden");
    noteInput.focus();
  }
});

createProjectBtn.addEventListener("click", () => {
  void createProject();
});

settingsBtn.addEventListener("click", () => {
  newProjectPanel.classList.add("hidden");
  settingsPanel.classList.toggle("hidden");
  if (!settingsPanel.classList.contains("hidden")) {
    serverUrlInput.focus();
  } else {
    noteInput.focus();
  }
});

saveSettingsBtn.addEventListener("click", async () => {
  serverUrl = normalizeUrl(serverUrlInput.value);
  appPassword = passwordInput.value.trim();
  await storageSet({ serverUrl, appPassword });
  settingsPanel.classList.add("hidden");
  showStatus("Settings saved", "ok");
  setTimeout(clearStatus, 1500);
  void refreshBootstrap(projectSelect.value);
  noteInput.focus();
});

void init();

const picker = document.getElementById("taskPicker");
const query = document.getElementById("taskQuery");
const results = document.getElementById("taskResults");
let tasks = [], filtered = [], selected = 0, completing = false;

async function complete(task) {
  if (completing || !task) return;
  completing = true;
  try {
    const res = await fetch(serverUrl + "/api/tasks", {
      method: "POST", headers: buildHeaders(), body: JSON.stringify({ id: task.id, remindAt: task.occurrence }),
    });
    if (!res.ok) throw new Error();
    picker.close();
    showStatus("Task completed", "ok");
  } catch {
    results.textContent = "Could not complete task. Reopen to retry.";
  } finally { completing = false; }
}

function drawTasks() {
  results.replaceChildren();
  filtered.forEach((t, i) => {
    const button = document.createElement("button");
    button.textContent = t.project + " · " + t.title;
    button.classList.toggle("chosen", i === selected);
    button.onclick = () => complete(t);
    results.appendChild(button);
  });
  if (!filtered.length) results.textContent = "No matching tasks";
  results.children[selected]?.scrollIntoView({ block: "nearest" });
}

query.oninput = () => {
  selected = 0;
  filtered = tasks.filter(t => [t.title, t.raw, t.project].join(" ").toLowerCase().includes(query.value.trim().toLowerCase()));
  drawTasks();
};
query.onkeydown = e => {
  if (e.key === "Enter" && !e.repeat && !e.isComposing) void complete(filtered[selected]);
  if (["ArrowUp", "ArrowDown"].includes(e.key) && filtered.length) {
    e.preventDefault();
    selected = (selected + (e.key === "ArrowDown" ? 1 : -1) + filtered.length) % filtered.length;
    drawTasks();
  }
};

async function openTasks() {
  if (picker.open) return;
  query.value = "";
  tasks = filtered = [];
  results.textContent = "Loading…";
  picker.showModal();
  query.focus();
  try {
    const res = await fetch(serverUrl + "/api/tasks", { headers: buildHeaders(), cache: "no-store" });
    if (!res.ok) throw new Error();
    tasks = (await res.json()).tasks;
    query.oninput();
  } catch { results.textContent = "Unable to load tasks."; }
}
document.getElementById("tasksBtn").onclick = openTasks;
document.addEventListener("keydown", e => {
  if (e.key === "F2") { e.preventDefault(); void openTasks(); }
});

const previewRow = document.getElementById("previewRow");
const flipTime = document.getElementById("flipTime");
let schedule = null;
let serial = 0;
function showPreview() {
  previewRow.hidden = !schedule?.at;
  if (previewRow.hidden) return;
  document.getElementById("previewTime").textContent = new Date(schedule.at).toLocaleString(undefined,
    {weekday:"short", month:"short", day:"numeric", hour:"2-digit", minute:"2-digit", hourCycle:"h23"}) +
    (schedule.label ? " · ↻ "+schedule.label : "");
  flipTime.hidden = !schedule.alternate;
  if (!flipTime.hidden) flipTime.textContent = "Switch to "+new Date(schedule.alternate).toTimeString().slice(0,5);
}
function queuePreview() {
  const request = ++serial;
  schedule = null;
  showPreview();
  const text = noteInput.value.trim();
  if (!text || remindSelect.value || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(serverUrl)) return;
  setTimeout(async ()=>{
    if (request !== serial) return;
    try {
      const res = await fetch(serverUrl+"/api/reminders/preview", {method:"POST",headers:buildHeaders(),
        body:JSON.stringify({text,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone})});
      if (!res.ok) return;
      const data = await res.json();
      if (request === serial) { schedule = data; showPreview(); }
    } catch { /* capture still works without a preview */ }
  },180);
}
flipTime.addEventListener("click", ()=>{
  if (!schedule?.alternate) return;
  [schedule.at,schedule.alternate] = [schedule.alternate,schedule.at];
  schedule.flip = !schedule.flip;
  showPreview();
  noteInput.focus();
});
noteInput.addEventListener("input",queuePreview);
remindSelect.addEventListener("change",queuePreview);
