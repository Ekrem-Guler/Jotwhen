"use client";

import { hiddenFromMcp, isRawOnly, reviewState } from "@/lib/note-policy";
import { activeOccurrence } from "@/lib/recurrence";
import { useEffect, useState } from "react";
import {
  CheckSquare,
  Wrench,
  Lightbulb,
  Folder,
  FolderKanban,
  Plus,
  Settings,
  LogOut,
  Loader2,
  ExternalLink,
  RefreshCw,
  Trash2,
  Sparkles,
  Mic,
  Check,
  Calendar,
  Inbox, Archive, SlidersHorizontal,
  Search,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  ArrowLeft,
  SquarePen,
  MoreHorizontal,
  Layers,
  FileText,
  MessageSquare,
  CornerDownRight,
  ChevronRight,
  ArrowUpRight,
  Bell,

} from "lucide-react";
import type {
  ClientNote,
  ClientProject,
  ClientSpace,
} from "@/lib/serializers";
import { CaptureBar } from "./CaptureBar";
import { SettingsModal } from "./SettingsModal";
import { PinLockScreen } from "./PinLockScreen";
import { ConfirmDialog, type DeleteDialogState } from "./ConfirmDialog";
import { Review, Related } from "./Review";
import { TaskPicker } from "./TaskPicker";
import { OfflineQueue } from "./OfflineQueue";
import { NoteEditor } from "./NoteEditor";
import { reminderRequest } from "@/lib/reminder-parser";
import { askTime } from "@/lib/reminder-question";
import { NotionExport } from "./NotionExport";
import { BackupMenu } from "./BackupMenu";
import { TrashMenu } from "./TrashMenu";
import { useWorkspace } from "./useWorkspace";
import { useNoteIndex } from "./useNoteIndex";

interface NotesWorkspaceProps {
  initialAuthenticated: boolean;
}

const PROJECT_DOT_COLORS: Record<string, string> = {
  emerald: "bg-emerald-500",
  blue: "bg-blue-500",
  violet: "bg-violet-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
};

function formatReminderLabel(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return sameDay
    ? timeStr
    : `${d.toLocaleDateString([], { month: "short", day: "numeric" })} ${timeStr}`;
}

function needsTime(note: ClientNote) {
  return !!note.metadata.needsTime && !note.metadata.isCompleted && !note.remindAt;
}

function getTomorrowMorningTs(): number {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

function renderHighlightedText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function NotesWorkspace({ initialAuthenticated }: NotesWorkspaceProps) {
  const {
    authenticated, setAuthenticated, loading, setLoading, toastError, setToastError,
    projects, setProjects, spaces, setSpaces, notes, setNotes, settings, setSettings,
    usageStats, fetchBootstrap, hasProcessingNotes,
  } = useWorkspace(initialAuthenticated);
  const [activeProjectId, setActiveProjectId] = useState<string>("default");
  const [activeSpaceTab, setActiveSpaceTab] = useState<string>("all");
  const [focusedNoteId, setFocusedNoteId] = useState<string | null>(null);
  const [composeHeroMode, setComposeHeroMode] = useState<boolean>(false);
  const [layoutMode, setLayoutMode] = useState<"list" | "review" | "archive" | "reminders">("list");
  const [viewMode, setViewMode] = useState<"ai" | "titles" | "raw">("ai");
  const [openMenuNoteId, setOpenMenuNoteId] = useState<string | null>(null);
  const [askId, setAskId] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching,setSearching] = useState(false);
  const [clock,setClock] = useState(0);
  useEffect(()=>{
    const tick = () => setClock(Date.now());
    const start = setTimeout(tick,0);
    const timer = setInterval(tick,60000);
    return ()=>{ clearTimeout(start); clearInterval(timer); };
  },[]);
  const [integrations,setIntegrations] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<DeleteDialogState | null>(
    null
  );

  const [editId,setEditId]=useState<string|null>(null);
  if (editId && focusedNoteId!==editId) setEditId(null);
  const [undo,setUndo]=useState<{id:string;token?:string;label:string}|null>(null);
  useEffect(()=>{
    if (!undo) return;
    const timer=setTimeout(()=>setUndo(null),15000);
    return ()=>clearTimeout(timer);
  },[undo]);

  async function undoLast() {
    if (!undo) return;
    setUndo(null);
    try {
      const res=await fetch(undo.token ? "/api/notes/"+encodeURIComponent(undo.id) : "/api/trash",{
        method:undo.token?"PATCH":"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify(undo.token ? {action:"undo",token:undo.token} : {id:undo.id})
      });
      if (!res.ok) throw Error();
      await fetchBootstrap();
      setRepeatNotice("");
    } catch { setToastError("Could not undo. Refresh to check the latest version."); }
  }

  const [repeatNotice, setRepeatNotice] = useState("");
  useEffect(() => {
    if (!repeatNotice) return;
    const timer = setTimeout(() => setRepeatNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [repeatNotice]);

  const [addingProject, setAddingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");

  const [addingSpace, setAddingSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState("");
  const [newSpaceDesc, setNewSpaceDesc] = useState("");

  useEffect(() => {
    if (!toastError) return;
    const t = setTimeout(() => setToastError(null), 5000);
    return () => clearTimeout(t);
  }, [toastError, setToastError]);

  const {
    activeProject, spaceMap, countsByProject, projectNotes, visibleProjectNotes,
    countsBySpaceInProject, reviewNotes, filteredNotes, focusedNote, noteMap, childCountsByNoteId,
    focusedBreadcrumbs, focusedChildren,
  } = useNoteIndex(projects, spaces, notes, activeProjectId, activeSpaceTab, searchQuery, focusedNoteId);

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newProjectName.trim(),
          description: newProjectDesc.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        project?: ClientProject;
        error?: string;
      };
      if (!res.ok || !data.project) {
        setToastError(data.error || "Could not create project.");
        return;
      }
      setProjects((prev) =>
        prev.some((p) => p.id === data.project!.id)
          ? prev
          : [...prev, data.project!]
      );
      setActiveProjectId(data.project.id); navigate("list");
      setActiveSpaceTab("all");
      setFocusedNoteId(null);
      setComposeHeroMode(false);
      setNewProjectName("");
      setNewProjectDesc("");
      setAddingProject(false);
    } catch {
      setToastError("Error creating project.");
    }
  }

  async function handleDeleteProject(
    projectId: string,
    mode: "move" | "delete_all",
    targetProjectId?: string
  ) {
    try {
      const qs = new URLSearchParams({ mode });
      if (targetProjectId) qs.set("targetProjectId", targetProjectId);
      const res = await fetch(`/api/projects/${projectId}?${qs.toString()}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      if (activeProjectId === projectId) {
        setActiveProjectId(
          mode === "move" && targetProjectId ? targetProjectId : "default"
        );
        setFocusedNoteId(null);
      }
      await fetchBootstrap();
    } catch {
      setToastError("Could not delete project.");
    }
  }

  async function handleCreateSpace(e: React.FormEvent) {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    try {
      const res = await fetch("/api/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSpaceName.trim(),
          description: newSpaceDesc.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        space?: ClientSpace;
        error?: string;
      };
      if (!res.ok || !data.space) {
        setToastError(data.error || "Could not create space.");
        return;
      }
      setSpaces((prev) =>
        prev.some((s) => s.id === data.space!.id)
          ? prev
          : [...prev, data.space!]
      );
      navigate("list",data.space.id);
      setFocusedNoteId(null);
      setComposeHeroMode(false);
      setNewSpaceName("");
      setNewSpaceDesc("");
      setAddingSpace(false);
    } catch {
      setToastError("Error creating space.");
    }
  }

  async function handleDeleteCustomSpace(spaceId: string) {
    try {
      const res = await fetch(`/api/spaces/${spaceId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setActiveSpaceTab("all");
      await fetchBootstrap();
    } catch {
      setToastError("Could not delete space.");
    }
  }

  async function handleAcceptSuggestedSpace(
    noteId: string,
    suggestedName: string
  ) {
    try {
      const res = await fetch("/api/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: suggestedName,
          moveNoteId: noteId,
        }),
      });
      if (!res.ok) throw new Error();
      await fetchBootstrap();
    } catch {
      setToastError("Could not create suggested space.");
    }
  }

  async function handlePatchNote(
    noteId: string,
    payload: Record<string, unknown>
  ) {
    try {
      const res = await fetch(`/api/notes/${noteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        note?: ClientNote;
      };
      if (res.ok && "moved" in data) {
        setFocusedNoteId(null);
        await fetchBootstrap();
        return;
      }
      if (!res.ok || !data.note) throw new Error();
      const updated = data.note;
      if ("undo" in data && typeof data.undo==="string") setUndo({id:noteId,token:data.undo,label:"Note updated"});
      if (payload.occurrence) {
        setRepeatNotice(updated.metadata.repeat && updated.remindAt
          ? "Occurrence completed · Next " + formatReminderLabel(updated.remindAt)
          : "Series completed");
      }
      setNotes(prev => prev.map(n => n.id === noteId ? updated : n));
    } catch {
      setToastError("Could not update note.");
    }
  }

  function addNote(newNote: ClientNote) {
    setNotes((prev) => [newNote, ...prev.filter(n => n.id !== newNote.id)]);
    if (newNote.metadata.needsTime) setAskId(newNote.id);
  }
  const askNote = notes.find(n => n.id === askId && needsTime(n));
  const ask = askNote && {
    note: askNote,
    onAnswer: (payload: Record<string, unknown>) => void handlePatchNote(askNote.id, payload),
    onLater: () => setAskId(null),
  };

  async function handleDeleteNote(noteId: string) {
    try {
      const res = await fetch(`/api/notes/${noteId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setEditId(null);
      setUndo({id:noteId,label:"Note deleted"});
      setNotes(prev => prev.filter(n => n.id !== noteId)
        .map(n => n.parentId === noteId ? { ...n, parentId: null } : n));
      setFocusedNoteId(id => id === noteId ? null : id);
      setOpenMenuNoteId(null);
    } catch {
      setToastError("Could not delete note. Refresh and try again.");
    }
  }

  async function handleLogout() {
    await fetch("/api/auth", { method: "DELETE" });
    setAuthenticated(false);
  }

  useEffect(()=>{
    function shortcut(event:KeyboardEvent) {
      if (settingsOpen || document.querySelector("dialog[open]")) return;
      const target=event.target;
      const typing=target instanceof HTMLElement && (target.isContentEditable || target.matches("input,textarea,select"));
      if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && !deleteDialog && !openMenuNoteId) {
        if (focusedNoteId && event.key==="Escape") { setFocusedNoteId(null);setEditId(null);return; }
        if (focusedNoteId && event.key.toLowerCase()==="e") {
          event.preventDefault();
          document.querySelector<HTMLButtonElement>("[data-edit-note]")?.click();
          return;
        }
        if (!focusedNoteId && (layoutMode==="list" || layoutMode==="reminders") &&
            ["ArrowDown","ArrowUp","j","k"].includes(event.key)) {
          const rows=Array.from(document.querySelectorAll<HTMLElement>(".note-row[data-note]"));
          const index=rows.indexOf(document.activeElement as HTMLElement);
          const forward=event.key==="ArrowDown" || event.key==="j";
          if (rows.length) {
            event.preventDefault();
            rows[index<0 ? (forward?0:rows.length-1) : Math.min(rows.length-1,Math.max(0,index+(forward?1:-1)))].focus();
          }
          return;
        }
      }
      if (event.key==="Escape" && searching) {
        setSearchQuery(""); setSearching(false);
      }
      if (layoutMode==="list" || focusedNoteId || composeHeroMode) return;
      if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==="k") ||
          (event.key==="/" && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement))) {
        event.preventDefault();
        setComposeHeroMode(true);
      }
    }
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[settingsOpen,layoutMode,focusedNoteId,composeHeroMode,searching,deleteDialog,openMenuNoteId]);

  if (!authenticated) {
    return (
      <PinLockScreen
        onUnlocked={() => {
          setLoading(true);
          setAuthenticated(true);
        }}
      />
    );
  }

  const subscription = settings && settings.engine !== "api" ? settings.engine : null;
  const reviewing = layoutMode === "review" || layoutMode === "archive";
  const reminders = reviewNotes.filter(n=>n.remindAt && !n.metadata.isCompleted && !n.remindedAt)
    .sort((a,b)=>a.remindAt!-b.remindAt!);
  const showing = layoutMode === "reminders" ? reminders : filteredNotes;
  const inbox = layoutMode === "list" && activeSpaceTab === "all";
  const title = layoutMode==="review" ? "Review" : layoutMode==="archive" ? "Archive" :
    layoutMode==="reminders" ? "Reminders" : spaceMap.get(activeSpaceTab)?.name ?? "Inbox";
  const reviewCount = visibleProjectNotes.filter(n=>n.spaceId==="ideas" && reviewState(n,clock)==="new").length;
  function navigate(mode:typeof layoutMode, space="all") {
    setLayoutMode(mode); setActiveSpaceTab(space); setFocusedNoteId(null);
    setMobileDrawerOpen(false); setComposeHeroMode(false);
    setSearchQuery(""); setSearching(false);
  }
  function captureNow() {
    setMobileDrawerOpen(false);
    if (!focusedNote && !reviewing && layoutMode!=="reminders") {
      document.querySelector<HTMLTextAreaElement>(".capture textarea")?.focus();
      return;
    }
    setFocusedNoteId(null); setComposeHeroMode(true);
  }
  const showCenteredHero =
    !loading && ((projectNotes.length === 0 && inbox && !searching) || composeHeroMode) && !focusedNote;

  function renderSpaceIcon(kind: string) {
    if (kind === "tasks") return <CheckSquare className="h-3.5 w-3.5" />;
    if (kind === "resources") return <Wrench className="h-3.5 w-3.5" />;
    if (kind === "ideas") return <Lightbulb className="h-3.5 w-3.5" />;
    return <Folder className="h-3.5 w-3.5" />;
  }

  function renderNoteActionsMenu(note: ClientNote) {
    const isOpen = openMenuNoteId === note.id;
    return (
      <div className="relative">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpenMenuNoteId(isOpen ? null : note.id);
          }}
          title="Options"
          className="rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>

        {isOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-8 z-30 max-h-[45dvh] overflow-y-auto w-52 rounded-2xl border border-zinc-200 bg-white p-2 shadow-xl shadow-zinc-200/70"
          >
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Move to Space
            </div>
            <div className="mb-1.5 space-y-0.5">
              {spaces.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setOpenMenuNoteId(null);
                    void handlePatchNote(note.id, { spaceId: s.id });
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs ${
                    note.spaceId === s.id
                      ? "bg-blue-50 text-blue-700 font-medium"
                      : "text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  <span>{s.name}</span>
                  {note.spaceId === s.id && <Check className="h-3 w-3" />}
                </button>
              ))}
            </div>

            {projects.length > 1 && (
              <>
                <div className="border-t border-zinc-100 pt-1.5 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Move to Project
                </div>
                <div className="mb-1.5 space-y-0.5">
                  {projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setOpenMenuNoteId(null);
                        void handlePatchNote(note.id, { projectId: p.id });
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs ${
                        note.projectId === p.id
                          ? "bg-blue-50 text-blue-700 font-medium"
                          : "text-zinc-700 hover:bg-zinc-100"
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      {note.projectId === p.id && <Check className="h-3 w-3" />}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="border-t border-zinc-100 pt-1.5 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Remind Me
            </div>
            <div className="mb-1.5 flex flex-wrap gap-1 px-1.5">
              <button
                type="button"
                onClick={() => {
                  setOpenMenuNoteId(null);
                  void handlePatchNote(note.id, { remindInMinutes: 15 });
                }}
                className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
              >
                +15m
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuNoteId(null);
                  void handlePatchNote(note.id, { remindInMinutes: 60 });
                }}
                className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
              >
                +1h
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuNoteId(null);
                  void handlePatchNote(note.id, {
                    remindAt: getTomorrowMorningTs(),
                  });
                }}
                className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
              >
                Tomorrow
              </button>
              {note.remindAt && !note.remindedAt && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuNoteId(null);
                    void handlePatchNote(note.id, { remindAt: null });
                  }}
                  className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600 hover:bg-zinc-200"
                >
                  {note.metadata.repeat && !note.metadata.repeat.dates ? "Stop repeating" : "Clear"}
                </button>
              )}
            </div>

            <div className="border-t border-zinc-100 pt-1 space-y-0.5">
              {note.parentId && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuNoteId(null);
                    void handlePatchNote(note.id, {
                      togglePromotedToSpace: true,
                    });
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-blue-700 hover:bg-blue-50 font-medium"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  <span>
                    {note.metadata.promotedToSpace
                      ? "Keep as Comment Only"
                      : "Promote to Note"}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpenMenuNoteId(null);
                  void handlePatchNote(note.id, { toggleShowRaw: true });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-700 hover:bg-zinc-100"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>
                  {note.metadata.showRawOnly
                    ? "Show AI Summary"
                    : "Show Raw Input"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuNoteId(null);
                  const includeRaw = isRawOnly(note);
                  if (includeRaw && !confirm("Send this Raw Only note to your AI provider once? It will stay hidden from MCP.")) return;
                  void handlePatchNote(note.id, { action: "reprocess", includeRaw });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-700 hover:bg-zinc-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{isRawOnly(note)?"Analyze once…":"Re-analyze with AI"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuNoteId(null);
                  setDeleteDialog({
                    kind: "note",
                    noteId: note.id,
                    title: note.title || note.rawText,
                    childCount: childCountsByNoteId[note.id] || 0,
                  });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Note</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const destinations = [
    {label:"Inbox",Icon:Inbox,action:()=>navigate("list"),current:inbox,count:visibleProjectNotes.length},
    {label:"Review",Icon:Layers,action:()=>navigate("review","ideas"),current:layoutMode==="review",count:reviewCount},
    {label:"Tasks",Icon:CheckSquare,action:()=>navigate("list","tasks"),current:layoutMode==="list" && activeSpaceTab==="tasks",count:countsBySpaceInProject.tasks},
    {label:"Reminders",Icon:Bell,action:()=>navigate("reminders"),current:layoutMode==="reminders",count:projectNotes.filter(n=>(!n.parentId || n.metadata.promotedToSpace || n.metadata.reviewState==="archived") && n.remindAt && !n.remindedAt && !n.metadata.isCompleted).length},
  ];
  const sidebarContent = (
    <div className="rail flex h-full flex-col select-none">
      <div className="flex items-center justify-between px-5 py-6">
        <button onClick={()=>navigate("list")} className="flex items-center gap-2.5">
          <span className="brand-mark" aria-hidden/>
          <span className="text-[21px] font-bold tracking-[-.055em]">ZeroNote</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (!mobileDrawerOpen) setSidebarOpen(false);
            setMobileDrawerOpen(false);
          }}
          title="Hide sidebar"
          className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 space-y-6 pb-4">
        <nav aria-label="Workspace" className="space-y-1">
          <button className="new-note" onClick={captureNow}><SquarePen size={16}/> Capture <kbd>Ctrl K</kbd></button>
          {destinations.map(({label,Icon,action,current,count})=>
            <button key={label} aria-current={current?"page":undefined} onClick={action} className="rail-link">
              <Icon size={17}/>{label}<span>{count || ""}</span>
            </button>)}
          <button className="rail-link" aria-current={layoutMode==="archive"?"page":undefined} onClick={()=>navigate("archive")}><Archive size={17}/>Archive</button>
        </nav>
        {/* 1. Projects Section */}
        <section className="pt-1">
          <div className="mb-1.5 flex items-center justify-between px-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <FolderKanban className="h-3.5 w-3.5" />
              <span>Projects</span>
            </span>
            <button
              type="button"
              onClick={() => setAddingProject((v) => !v)}
              title="New Project"
              className="rounded-full p-1 text-zinc-500 hover:bg-zinc-200/70 hover:text-blue-600"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {addingProject && (
            <form
              onSubmit={handleCreateProject}
              className="mb-2 space-y-1.5 rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-xs"
            >
              <input
                type="text"
                autoFocus
                maxLength={40}
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Project name (e.g. SaaS Idea)"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                maxLength={140}
                value={newProjectDesc}
                onChange={(e) => setNewProjectDesc(e.target.value)}
                placeholder="Short AI context (optional)"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddingProject(false)}
                  className="rounded-lg px-2 py-1 text-[11px] text-zinc-500 hover:bg-zinc-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-zinc-800"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="space-y-0.5">
            {projects.map((prj) => {
              const isActive = prj.id === activeProject.id;
              const count = countsByProject[prj.id] || 0;
              const dotClass =
                PROJECT_DOT_COLORS[prj.color] || PROJECT_DOT_COLORS.emerald;

              return (
                <div
                  key={prj.id}
                  onClick={() => {
                    setActiveProjectId(prj.id); navigate("list");
                    setFocusedNoteId(null);
                    setComposeHeroMode(false);
                  }}
                  className={`group flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition cursor-pointer ${
                    isActive
                      ? "bg-[#d3e3fd]/60 text-blue-950 font-semibold"
                      : "text-zinc-700 hover:bg-zinc-200/60"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`}
                    />
                    <span className="truncate">{prj.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-zinc-400">{count}</span>
                    {!prj.isDefault && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const totalInProject = notes.filter(
                            (n) => (n.projectId || "default") === prj.id
                          ).length;
                          setDeleteDialog({
                            kind: "project",
                            projectId: prj.id,
                            name: prj.name,
                            totalNotesCount: totalInProject,
                          });
                        }}
                        title="Delete Project"
                        className="hidden rounded p-0.5 text-zinc-400 hover:text-rose-600 group-hover:inline-flex"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Spaces Section */}
        <section className="border-t border-zinc-200/80 pt-3">
          <div className="mb-1.5 flex items-center justify-between px-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <Layers className="h-3.5 w-3.5" />
              <span>Spaces</span>
            </span>
            <button
              type="button"
              onClick={() => setAddingSpace((v) => !v)}
              title="New Space"
              className="rounded-full p-1 text-zinc-500 hover:bg-zinc-200/70 hover:text-blue-600"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {addingSpace && (
            <form
              onSubmit={handleCreateSpace}
              className="mb-2 space-y-1.5 rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-xs"
            >
              <input
                type="text"
                autoFocus
                maxLength={36}
                value={newSpaceName}
                onChange={(e) => setNewSpaceName(e.target.value)}
                placeholder="Space name (e.g. Finance)"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                maxLength={120}
                value={newSpaceDesc}
                onChange={(e) => setNewSpaceDesc(e.target.value)}
                placeholder="Hint for AI (optional)"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddingSpace(false)}
                  className="rounded-lg px-2 py-1 text-[11px] text-zinc-500 hover:bg-zinc-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-zinc-800"
                >
                  Create
                </button>
              </div>
            </form>
          )}

          <div className="space-y-0.5">
            {spaces.filter(sp=>sp.id!=="tasks").map((sp) => {
              const active = layoutMode==="list" && activeSpaceTab === sp.id && !composeHeroMode;
              const count = countsBySpaceInProject[sp.id] || 0;
              return (
                <div
                  key={sp.id}
                  onClick={() => {
                    navigate("list",sp.id);
                    setFocusedNoteId(null);
                    setComposeHeroMode(false);
                  }}
                  className={`group flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition cursor-pointer ${
                    active
                      ? "bg-zinc-200/80 font-semibold text-zinc-900"
                      : "text-zinc-600 hover:bg-zinc-200/50"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {renderSpaceIcon(sp.kind)}
                    <span className="truncate">{sp.name}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-zinc-400">{count}</span>
                    {!sp.isSystem && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const spaceNoteCount = notes.filter(
                            (n) => n.spaceId === sp.id
                          ).length;
                          setDeleteDialog({
                            kind: "space",
                            spaceId: sp.id,
                            name: sp.name,
                            noteCount: spaceNoteCount,
                          });
                        }}
                        title="Delete Space"
                        className="hidden rounded p-0.5 text-zinc-400 hover:text-rose-600 group-hover:inline-flex"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

      </div>
      <button className="mx-6 mb-4 flex items-center gap-2 py-1 text-xs font-medium text-zinc-600"
        onClick={()=>{setIntegrations(true);setSettingsOpen(true);setMobileDrawerOpen(false)}}>
        <span className="brand-seed"/> Integrations
      </button>
      {/* Sidebar Bottom Controls */}
      <div className="border-t border-zinc-200/80 p-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {setIntegrations(false);setSettingsOpen(true);setMobileDrawerOpen(false)}}
          className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-200/60"
        >
          <Settings className="h-4 w-4 text-blue-600" />
          <span>Settings</span>
        </button>

        <TrashMenu refresh={fetchBootstrap} onError={setToastError} />
        <BackupMenu refresh={fetchBootstrap} />
        {settings?.passwordProtectionEnabled && (
          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Lock / Sign Out"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-800"
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      onClick={() => setOpenMenuNoteId(null)}
      className="workspace flex h-dvh w-full overflow-hidden text-zinc-900"
    >
      {/* Desktop Left Sidebar */}
      {sidebarOpen && (
        <aside className="hidden md:block w-[244px] shrink-0 border-r border-zinc-200/80">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Drawer Overlay */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/25 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-[85vw] h-full border-r border-zinc-200 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Center Clean White Canvas */}
      <div className="flex flex-1 flex-col min-w-0 h-full">
        <header className="topline">
          <button aria-label="Open navigation" className="md:hidden" onClick={()=>setMobileDrawerOpen(true)}><Menu size={20}/></button>
          {!sidebarOpen && <button aria-label="Show sidebar" className="hidden md:block" onClick={()=>setSidebarOpen(true)}><PanelLeftOpen size={18}/></button>}
          <span className="brand-mark md:hidden" role="img" aria-label="ZeroNote"/>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{activeProject.name}</span>
          {hasProcessingNotes && <Loader2 className="animate-spin" size={15}/>}
          <button title="Search" aria-label="Search" onClick={()=>{setSearching(!searching);setSearchQuery("");setFocusedNoteId(null);setComposeHeroMode(false)}}><Search size={17}/></button>
          <TaskPicker refresh={fetchBootstrap}/>
          {!sidebarOpen && layoutMode!=="list" && <button className="hidden md:block" title="Capture" onClick={captureNow}><SquarePen size={16}/></button>}
          {!sidebarOpen && <button className="hidden md:block" aria-label="Settings" onClick={()=>{setIntegrations(false);setSettingsOpen(true)}}><Settings size={17}/></button>}
        </header>
        <div className="mx-auto w-full max-w-[824px] px-5 space-y-2">
          {searching && <label className="my-2 flex items-center gap-3 border-b border-zinc-300 pb-2">
            <Search size={16}/><input type="search" autoFocus placeholder={"Search "+title.toLowerCase()+"…"} aria-label="Search notes"
              className="w-full bg-transparent text-sm outline-none" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}/>
            <button aria-label="Close search" onClick={()=>{setSearching(false);setSearchQuery("")}}><X size={18}/></button>
          </label>}
          <OfflineQueue refresh={fetchBootstrap} />
          {repeatNotice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-2 text-xs text-emerald-800">
            {repeatNotice}
          </p>}
          {toastError && (
            <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
              <span>{toastError}</span>
              <button type="button" onClick={() => setToastError(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {!focusedNote && !showCenteredHero && !loading &&
          <div className="page-heading">
            <h1 className="font-editorial">{title}</h1>
            {layoutMode==="review" && <select value={activeSpaceTab} aria-label="Review space" onChange={e=>setActiveSpaceTab(e.target.value)}>
              <option value="all">All spaces</option>
              {spaces.map(sp=><option key={sp.id} value={sp.id}>{sp.name}</option>)}
            </select>}
            {!reviewing && <label className="display-mode"><SlidersHorizontal size={14}/>
              <select aria-label="Display notes" value={viewMode} onChange={e=>setViewMode(e.target.value as typeof viewMode)}>
                <option value="ai">Summary</option><option value="titles">Titles</option><option value="raw">Raw inputs</option>
              </select></label>}
            {reviewing && !sidebarOpen && <button onClick={()=>navigate("list")} className="text-sm">Inbox</button>}
          </div>}
        {reviewing && (
          <div className={focusedNote || showCenteredHero ? "hidden" : "flex-1 overflow-y-auto px-5 pb-4"}>
            <div className="mx-auto max-w-[784px]">
              <Review key={JSON.stringify([layoutMode,activeProject.id, activeSpaceTab, searchQuery])}
                now={clock} archive={layoutMode==="archive"} notes={reviewNotes} open={setFocusedNoteId} projectId={activeProject.id}
                projectNotes={projectNotes} refresh={fetchBootstrap}
                provider={subscription ?? (settings?.preferByok && ({
                  gemini: settings.hasGeminiByok, groq: settings.hasGroqByok,
                  huggingface: settings.hasHfByok, openai: settings.hasOpenaiByok,
                })[settings.activeProvider] ? settings.activeProvider : undefined)}
              />
            </div>
          </div>
        )}

        {/* Center Main Content */}
        {showCenteredHero ? (
          /* First capture */
          <main className="flex flex-1 flex-col items-center justify-center px-5 pb-14">
            <div className="w-full max-w-2xl space-y-7">
              <div className="space-y-3 text-center">
                <span className="brand-mark mx-auto block" aria-hidden/>
                <h2 className="font-editorial text-5xl">{projectNotes.length ? "Capture a note" : "What’s on your mind?"}</h2>
                <p className="mx-auto max-w-sm text-sm leading-relaxed text-zinc-600">
                  {projectNotes.length ? "Saving to "+activeProject.name : "Write an idea or try “Call Sam tomorrow at 9am”. ZeroNote will pick up the reminder."}
                </p>
              </div>
              <CaptureBar voiceDisabled={!!subscription}
                activeProjectId={activeProject.id}
                activeProjectName={activeProject.name}
                spaces={spaces}
                activeSpaceId={reviewing ? "all" : activeSpaceTab}
                ask={ask}
                onNoteCreated={(newNote) => {
                  addNote(newNote);
                  setComposeHeroMode(false);
                }}
                onError={(msg) => setToastError(msg)}
              />

              {composeHeroMode && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setComposeHeroMode(false)}
                    className="text-xs text-zinc-500 hover:text-zinc-900 underline underline-offset-4"
                  >
                    Back to {title}
                  </button>
                </div>
              )}
            </div>
          </main>
        ) : focusedNote ? (
          /* Distraction-Free Focused Note Reading View */
          <>
            <main className="flex-1 overflow-y-auto px-5 py-6">
              <div className="mx-auto w-full max-w-2xl space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <nav className="flex flex-wrap items-center gap-1 text-xs text-zinc-500">
                    <button
                      type="button"
                      onClick={() => setFocusedNoteId(null)}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>{title}</span>
                    </button>
                    {focusedBreadcrumbs.slice(0, -1).map((crumb) => (
                      <span
                        key={crumb.id}
                        className="inline-flex items-center gap-1"
                      >
                        <ChevronRight className="h-3 w-3 text-zinc-300" />
                        <button
                          type="button"
                          onClick={() => setFocusedNoteId(crumb.id)}
                          className="max-w-[160px] truncate rounded-full px-2 py-1 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900"
                        >
                          {crumb.title || crumb.rawText}
                        </button>
                      </span>
                    ))}
                  </nav>
                  <div className="flex items-center gap-1.5">
                    {focusedNote.parentId && (
                      <button
                        type="button"
                        onClick={() =>
                          void handlePatchNote(focusedNote.id, {
                            togglePromotedToSpace: true,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                          focusedNote.metadata.promotedToSpace
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "bg-blue-50 text-blue-700 hover:bg-blue-100"
                        }`}
                      >
                        {focusedNote.metadata.promotedToSpace ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Standalone Note</span>
                          </>
                        ) : (
                          <>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            <span>Promote to Note</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handlePatchNote(focusedNote.id, {
                          toggleShowRaw: true,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                        focusedNote.metadata.showRawOnly || viewMode === "raw"
                          ? "bg-zinc-900 text-white"
                          : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>
                        {focusedNote.metadata.showRawOnly
                          ? "Show AI Summary"
                          : "Show Raw Input"}
                      </span>
                    </button>
                    {renderNoteActionsMenu(focusedNote)}
                  </div>
                </div>

                {focusedNote.suggestedSpace && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-indigo-50/80 px-4 py-2.5 text-xs text-indigo-900">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                      <span>
                        AI Suggestion: Create space{" "}
                        <strong>&ldquo;{focusedNote.suggestedSpace}&rdquo;</strong>
                        ?
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleAcceptSuggestedSpace(
                            focusedNote.id,
                            focusedNote.suggestedSpace!
                          )
                        }
                        className="rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                      >
                        + Create & Move
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handlePatchNote(focusedNote.id, {
                            dismissSuggestion: true,
                          })
                        }
                        className="text-[11px] text-indigo-700 hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

                <NoteEditor key={focusedNote.id} note={focusedNote}
                  initialEdit={editId===focusedNote.id}
                  onSave={(updated,token)=>{
                    setUndo({id:updated.id,token,label:"Changes saved"});
                    setNotes(prev=>prev.map(n=>n.id===updated.id ? updated : n));
                  }}/>

                {focusedNote.metadata.showRawOnly || viewMode === "raw" ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-xs text-zinc-500">
                      <span>
                        {spaceMap.get(focusedNote.spaceId)?.name || "Note"}
                      </span>
                      <span>•</span>
                      <span>Raw Input View</span>
                    </div>

                    <h1 className="font-editorial text-3xl sm:text-4xl leading-tight text-zinc-900 whitespace-pre-wrap">
                      {focusedNote.rawText}
                    </h1>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <span>
                        {spaceMap.get(focusedNote.spaceId)?.name || "Note"}
                      </span>
                      {focusedNote.metadata.categoryTag && (
                        <>
                          <span>•</span>
                          <span className="text-blue-700 font-medium">
                            {focusedNote.metadata.categoryTag}
                          </span>
                        </>
                      )}
                      {focusedNote.metadata.dueDate && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <Calendar className="h-3 w-3" />
                            {focusedNote.metadata.dueDate}
                          </span>
                        </>
                      )}
                      {focusedNote.inputType === "voice" && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Mic className="h-3 w-3 text-blue-600" />
                            Voice note
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-start gap-3">
                      {(spaceMap.get(focusedNote.spaceId)?.kind === "tasks" || !!focusedNote.remindAt) && (
                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchNote(focusedNote.id, {
                              toggleCompleted: true, occurrence: activeOccurrence(focusedNote.metadata.repeat, focusedNote.remindAt),
                            })
                          }
                          className={`mt-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            focusedNote.metadata.isCompleted
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-zinc-300 bg-white hover:border-emerald-600"
                          }`}
                        >
                          {focusedNote.metadata.isCompleted && (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}

                      <h1
                        className={`min-w-0 break-words font-editorial text-3xl sm:text-4xl leading-tight ${
                          focusedNote.metadata.isCompleted
                            ? "line-through text-zinc-400"
                            : "text-zinc-900"
                        }`}
                      >
                        {focusedNote.title}
                      </h1>
                    </div>

                    {(focusedNote.status === "processing" ||
                      focusedNote.summary) && (
                      <p className="text-[15px] leading-relaxed text-zinc-700">
                        {focusedNote.status === "processing" ? (
                          <span className="inline-flex items-center gap-2 text-blue-600">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            {focusedNote.summary}
                          </span>
                        ) : (
                          renderHighlightedText(focusedNote.summary)
                        )}
                      </p>
                    )}

                    {focusedNote.metadata.officialUrl && (
                      <a
                        href={focusedNote.metadata.officialUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>{focusedNote.metadata.officialUrl}</span>
                      </a>
                    )}

                    {focusedNote.metadata.projectUseCase && (
                      <div className="border-l-2 border-emerald-500 pl-4 py-1 text-sm text-zinc-700">
                        <span className="block text-[11px] font-semibold uppercase tracking-wider text-emerald-700 mb-0.5">
                          Project Use Case
                        </span>
                        {focusedNote.metadata.projectUseCase}
                      </div>
                    )}

                    {focusedNote.metadata.nextStep && (
                      <div className="border-l-2 border-blue-500 pl-4 py-1 text-sm text-zinc-700">
                        <span className="block text-[11px] font-semibold uppercase tracking-wider text-blue-700 mb-0.5">
                          Next Step
                        </span>
                        {focusedNote.metadata.nextStep}
                      </div>
                    )}

                    {focusedNote.metadata.subtasks &&
                      focusedNote.metadata.subtasks.length > 0 && (
                        <div className="pt-2 space-y-2">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            Subtasks
                          </div>
                          <ul className="divide-y divide-zinc-100">
                            {focusedNote.metadata.subtasks.map((st) => (
                              <li
                                key={st.id}
                                onClick={() =>
                                  void handlePatchNote(focusedNote.id, {
                                    toggleSubtaskId: st.id,
                                  })
                                }
                                className="flex cursor-pointer items-center gap-3 py-2.5 text-sm text-zinc-700 hover:text-zinc-950"
                              >
                                <span
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                    st.done
                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                      : "border-zinc-300"
                                  }`}
                                >
                                  {st.done && <Check className="h-3 w-3" />}
                                </span>
                                <span
                                  className={
                                    st.done ? "line-through text-zinc-400" : ""
                                  }
                                >
                                  {st.text}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                    <div className="border-t border-zinc-100 pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                      <span>Raw input: &ldquo;{focusedNote.rawText}&rdquo;</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!focusedNote.remindAt && !focusedNote.metadata.isCompleted && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handlePatchNote(focusedNote.id, {
                                  remindInMinutes: 15,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-amber-50 hover:text-amber-800"
                            >
                              <Bell className="h-3 w-3" />
                              <span>+15m</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handlePatchNote(focusedNote.id, {
                                  remindInMinutes: 60,
                                })
                              }
                              className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-amber-50 hover:text-amber-800"
                            >
                              +1h
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-600">
                  <NotionExport refresh={fetchBootstrap} key={focusedNote.id} notes={[focusedNote]}/>
                        {isRawOnly(focusedNote) ? (
                          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] text-zinc-500">
                            Raw Only · Hidden from MCP
                          </span>
                        ) : (
                          settings?.mcpHiddenProjects.includes(focusedNote.projectId) ? <span>Project hidden from MCP</span> :
                          <label className="flex items-center gap-2 text-zinc-600">
                            <input type="checkbox" checked={!hiddenFromMcp(focusedNote)}
                              onChange={e=>void handlePatchNote(focusedNote.id,{hideFromMcp:!e.target.checked})}/>
                            Allow MCP access
                          </label>
                        )}
                </div>
                {focusedNote.metadata.mergedFrom && <details className="text-sm">
                  <summary className="cursor-pointer font-medium">Original ideas · {focusedNote.metadata.mergedFrom.length}</summary>
                  {focusedNote.metadata.mergedFrom.map(id=>{
                    const original=noteMap.get(id);
                    return <button key={id} disabled={!original} onClick={()=>setFocusedNoteId(id)}
                      className="block w-full truncate py-2 text-left text-blue-700 disabled:text-zinc-400">
                      {original?.title || original?.rawText || "Original unavailable"}
                    </button>;
                  })}
                </details>}
                <Related note={focusedNote} notes={visibleProjectNotes} open={setFocusedNoteId} />
                {/* Nested Comments / Sub-notes Section */}
                <section className="border-t border-zinc-200/80 pt-6 space-y-4">
                  <div className="flex items-center gap-2 text-zinc-700">
                    <MessageSquare className="h-4 w-4 text-zinc-400" />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      Comments & Sub-notes
                    </h2>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {focusedChildren.length}
                    </span>
                  </div>

                  {focusedChildren.length === 0 ? (
                    <p className="text-xs text-zinc-400">
                      No comments yet. Add a comment below, and promote it to a
                      standalone note anytime if needed.
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-100 border-l-2 border-zinc-200 pl-3.5">
                      {focusedChildren.map((child) => {
                        const childSpace = spaceMap.get(child.spaceId);
                        const isChildTask = childSpace?.kind === "tasks";
                        const childDone = Boolean(child.metadata.isCompleted);
                        const childRaw =
                          viewMode === "raw" ||
                          Boolean(child.metadata.showRawOnly);
                        const isPromoted = Boolean(
                          child.metadata.promotedToSpace
                        );
                        const grandChildCount =
                          childCountsByNoteId[child.id] || 0;

                        return (
                          <div
                            key={child.id}
                            onClick={() => setFocusedNoteId(child.id)}
                            className="group flex cursor-pointer items-center justify-between gap-2 py-2.5 px-2 -mx-2 rounded-xl transition hover:bg-zinc-50"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              {isChildTask ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handlePatchNote(child.id, {
                                      toggleCompleted: true, occurrence: activeOccurrence(child.metadata.repeat, child.remindAt),
                                    });
                                  }}
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                                    childDone
                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                      : "border-zinc-300 bg-white hover:border-emerald-600"
                                  }`}
                                >
                                  {childDone && <Check className="h-3 w-3" />}
                                </button>
                              ) : (
                                <CornerDownRight size={15} className="text-zinc-400"/>
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`truncate text-sm font-medium ${
                                      childDone
                                        ? "line-through text-zinc-400"
                                        : "text-zinc-900"
                                    }`}
                                  >
                                    {childRaw
                                      ? child.rawText
                                      : child.title || child.rawText}
                                  </span>

                                  {isPromoted && childSpace && (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                                      <Check className="h-2.5 w-2.5" />
                                      <span>{childSpace.name}</span>
                                    </span>
                                  )}

                                  {grandChildCount > 0 && (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                                      <MessageSquare className="h-2.5 w-2.5" />
                                      {grandChildCount}
                                    </span>
                                  )}

                                  {!childRaw &&
                                    child.status === "processing" && (
                                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" />
                                    )}
                                </div>

                                {!childRaw &&
                                  viewMode === "ai" &&
                                  child.status !== "processing" &&
                                  child.summary && (
                                    <p className="truncate text-xs text-zinc-500 mt-0.5">
                                      {renderHighlightedText(child.summary)}
                                    </p>
                                  )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {!isPromoted && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handlePatchNote(child.id, {
                                      togglePromotedToSpace: true,
                                    });
                                  }}
                                  className="hidden sm:inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 opacity-0 transition hover:border-blue-300 hover:text-blue-700 group-hover:opacity-100"
                                >
                                  <ArrowUpRight className="h-3 w-3" />
                                  <span>Promote to note</span>
                                </button>
                              )}
                              <div className="opacity-60 group-hover:opacity-100">
                                {renderNoteActionsMenu(child)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            </main>

            <div className="dock">
              <div className="mx-auto w-full max-w-2xl">
                <CaptureBar voiceDisabled={!!subscription}
                  activeProjectId={activeProject.id}
                  activeProjectName={activeProject.name}
                  spaces={spaces}
                  activeSpaceId={reviewing ? "all" : activeSpaceTab}
                  parentNoteId={focusedNote.id}
                  parentNoteTitle={focusedNote.title || focusedNote.rawText}
                  ask={ask}
                  onNoteCreated={addNote}
                  onError={(msg) => setToastError(msg)}
                />
              </div>
            </div>
          </>
        ) : (
          /* Clean Sectioned List View */
          <>
            <main key={title} hidden={reviewing} className="flex-1 overflow-y-auto px-5 pb-4">
              <div className="mx-auto w-full max-w-[784px] space-y-8 pb-4">
                {loading ? (
                  <div className="flex items-center justify-center py-16 text-zinc-400">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                ) : showing.length === 0 ? (
                  <div className="py-16 text-center text-sm text-zinc-400">
                    {searchQuery.trim() ? "No matching notes." : layoutMode==="reminders" ? "No pending reminders. Add a time to a note to schedule one." : "No notes here yet."}
                  </div>
                ) : (
                  <section>
                    <div className="list-label">
                      <span>{searchQuery ? "Results" : layoutMode==="reminders" ? "Upcoming" : "Recent notes"}</span>
                      <span>{showing.length}</span>
                    </div>
                    <div>
                      {showing.map(note=>{
                            const sp = spaceMap.get(note.spaceId);
                            const isTaskSpace = sp?.kind==="tasks";
                            const isResourceSpace = sp?.kind==="resources";
                            const isDone = Boolean(note.metadata.isCompleted);
                            const isRaw =
                              viewMode === "raw" ||
                              Boolean(note.metadata.showRawOnly);

                            return (
                              <div
                                key={note.id}
                                data-note={note.id}
                                onClick={() => {setEditId(null);setFocusedNoteId(note.id);}}
                                onKeyDown={e=>{
                                  if (e.target!==e.currentTarget || e.metaKey || e.ctrlKey || e.altKey) return;
                                  if (e.key==="Enter" || e.key==="e") {
                                    e.preventDefault();
                                    setEditId(e.key==="e"?note.id:null);
                                    setFocusedNoteId(note.id);
                                  }
                                }}
                                tabIndex={0}
                                className="note-row group"
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                  {isTaskSpace || note.remindAt ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handlePatchNote(note.id, {
                                          toggleCompleted: true, occurrence: activeOccurrence(note.metadata.repeat, note.remindAt),
                                        });
                                      }}
                                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                                        isDone
                                          ? "border-emerald-600 bg-emerald-600 text-white"
                                          : "border-zinc-300 bg-white hover:border-emerald-600"
                                      }`}
                                    >
                                      {isDone && <Check className="h-3 w-3" />}
                                    </button>
                                  ) : (
                                    <span className="note-symbol" data-kind={sp?.kind}>{renderSpaceIcon(sp?.kind ?? "custom")}</span>
                                  )}

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`truncate text-sm font-medium ${
                                          isDone
                                            ? "line-through text-zinc-400"
                                            : "text-zinc-900"
                                        }`}
                                      >
                                        {isRaw
                                          ? note.rawText
                                          : note.title || note.rawText}
                                      </span>

                                      {!isRaw &&
                                        isResourceSpace &&
                                        note.metadata.categoryTag && (
                                          <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                                            {note.metadata.categoryTag}
                                          </span>
                                        )}

                                      {!isRaw &&
                                        isResourceSpace &&
                                        note.metadata.officialUrl && (
                                          <a
                                            href={note.metadata.officialUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            title={note.metadata.officialUrl}
                                            className="shrink-0 text-zinc-400 hover:text-blue-600"
                                          >
                                            <ExternalLink className="h-3 w-3" />
                                          </a>
                                        )}

                                      {!isRaw && note.metadata.dueDate && (
                                        <span className="shrink-0 inline-flex items-center gap-1 text-[11px] text-amber-700">
                                          <Calendar className="h-3 w-3" />
                                          {note.metadata.dueDate}
                                        </span>
                                      )}

                                      {note.remindAt && !note.remindedAt && (
                                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                                          <Bell className="h-2.5 w-2.5" />
                                          {note.metadata.repeat && `↻ ${note.metadata.repeat.label} · `}{formatReminderLabel(note.remindAt)}
                                        </span>
                                      )}

                                      {needsTime(note) && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setAskId(note.id);
                                          }}
                                          className="shrink-0 inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100"
                                        >
                                          <Bell className="h-2.5 w-2.5" />
                                          {askTime(reminderRequest(note.rawText) ?? "en").question}
                                        </button>
                                      )}

                                      {!isRaw &&
                                        note.metadata.subtasks &&
                                        note.metadata.subtasks.length > 0 && (
                                          <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                                            {
                                              note.metadata.subtasks.filter(
                                                (s) => s.done
                                              ).length
                                            }
                                            /{note.metadata.subtasks.length}
                                          </span>
                                        )}

                                      {note.parentId &&
                                        noteMap.get(note.parentId) && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setFocusedNoteId(note.parentId);
                                            }}
                                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 hover:bg-zinc-200"
                                            title="Go to parent note"
                                          >
                                            <CornerDownRight className="h-2.5 w-2.5" />
                                            <span className="max-w-[110px] truncate">
                                              {noteMap.get(note.parentId)!
                                                .title ||
                                                noteMap.get(note.parentId)!
                                                  .rawText}
                                            </span>
                                          </button>
                                        )}

                                      {(childCountsByNoteId[note.id] || 0) >
                                        0 && (
                                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                                          <MessageSquare className="h-2.5 w-2.5" />
                                          {childCountsByNoteId[note.id]}
                                        </span>
                                      )}

                                      {!isRaw &&
                                        note.status === "processing" && (
                                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" />
                                        )}
                                    </div>

                                    {!isRaw &&
                                      viewMode === "ai" &&
                                      note.status !== "processing" &&
                                      note.summary && (
                                        <p className="truncate text-xs text-zinc-500 mt-0.5">
                                          {renderHighlightedText(note.summary)}
                                        </p>
                                      )}
                                  </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-1 opacity-60 group-hover:opacity-100">
                                  {isRawOnly(note) && <span title="Raw Only · Hidden from MCP" className="hidden text-xs sm:inline">Raw Only</span>}
                                  {!note.remindAt && <time className="note-time">{new Date(note.createdAt).toLocaleDateString("en-US",{month:"short",day:"numeric"})}</time>}
                                  {note.suggestedSpace && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleAcceptSuggestedSpace(
                                          note.id,
                                          note.suggestedSpace!
                                        );
                                      }}
                                      className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100"
                                    >
                                      + {note.suggestedSpace}
                                    </button>
                                  )}
                                  {renderNoteActionsMenu(note)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                )}
              </div>
            </main>

            {layoutMode==="list" && <div className="dock">
              <div className="mx-auto w-full max-w-[784px]">
                <CaptureBar voiceDisabled={!!subscription}
                  activeProjectId={activeProject.id}
                  activeProjectName={activeProject.name}
                  spaces={spaces}
                  activeSpaceId={reviewing ? "all" : activeSpaceTab}
                  ask={ask}
                  onNoteCreated={addNote}
                  onError={(msg) => setToastError(msg)}
                />
              </div>
            </div>}
          </>
        )}
        {!focusedNote && !showCenteredHero && <nav className="bottom-nav md:hidden" aria-label="Mobile workspace">
          {destinations.map(({label,Icon,action,current},i)=>
            <button key={label} onClick={action} aria-current={current?"page":undefined} style={{gridColumn:i<2?i+1:i+2}}>
              <Icon size={18}/>{label}
            </button>)}
          <button className="mobile-add" aria-label="Capture" onClick={captureNow}><Plus size={21}/></button>
        </nav>}
      </div>

      {undo && <div role="status" className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 whitespace-nowrap rounded-lg bg-zinc-900 px-4 py-3 text-sm text-white shadow-lg">
        {undo.label}<button type="button" className="underline" onClick={undoLast}>Undo</button>
        <button type="button" aria-label="Dismiss undo" onClick={()=>setUndo(null)}>×</button>
      </div>}

      {settingsOpen && settings && (
        <SettingsModal
          settings={settings}
          projects={projects} integrations={integrations}
          usageStats={usageStats}
          onClose={() => setSettingsOpen(false)}
          onSaved={(updated) => {
            setSettings(updated);
            setSettingsOpen(false);
          }}
        />
      )}

      {deleteDialog && (
        <ConfirmDialog
          dialog={deleteDialog}
          otherProjects={
            deleteDialog.kind === "project"
              ? projects.filter((p) => p.id !== deleteDialog.projectId)
              : projects
          }
          onClose={() => setDeleteDialog(null)}
          onConfirmNoteDelete={handleDeleteNote}
          onConfirmSpaceDelete={handleDeleteCustomSpace}
          onConfirmProjectDelete={handleDeleteProject}
        />
      )}
    </div>
  );
}
