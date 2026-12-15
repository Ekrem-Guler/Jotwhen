"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  KeyRound,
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
  Kanban,
} from "lucide-react";
import type {
  ClientNote,
  ClientProject,
  ClientSettings,
  ClientSpace,
  ClientSprint,
  UsageStats,
} from "@/lib/serializers";
import { CaptureBar } from "./CaptureBar";
import { SettingsModal } from "./SettingsModal";
import { PinLockScreen } from "./PinLockScreen";
import { ConfirmDialog, type DeleteDialogState } from "./ConfirmDialog";
import { AgileBoard } from "./AgileBoard";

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
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [loading, setLoading] = useState(initialAuthenticated);

  const [projects, setProjects] = useState<ClientProject[]>([]);
  const [sprints, setSprints] = useState<ClientSprint[]>([]);
  const [spaces, setSpaces] = useState<ClientSpace[]>([]);
  const [notes, setNotes] = useState<ClientNote[]>([]);
  const [settings, setSettings] = useState<ClientSettings | null>(null);
  const [usageStats, setUsageStats] = useState<UsageStats>({
    monthlySystemSpendUsd: 0,
    monthlyByokSpendUsd: 0,
    totalNotesCount: 0,
    freeCreditsUsed: 0,
    freeCreditsLimit: 15,
    freeCreditsRemaining: 15,
  });

  const [activeProjectId, setActiveProjectId] = useState<string>("default");
  const [activeSpaceTab, setActiveSpaceTab] = useState<string>("all");
  const [focusedNoteId, setFocusedNoteId] = useState<string | null>(null);
  const [composeHeroMode, setComposeHeroMode] = useState<boolean>(false);
  const [layoutMode, setLayoutMode] = useState<"list" | "agile">("list");
  const [viewMode, setViewMode] = useState<"ai" | "titles" | "raw">("ai");
  const [openMenuNoteId, setOpenMenuNoteId] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [toastError, setToastError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<DeleteDialogState | null>(
    null
  );

  const [addingProject, setAddingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");

  const [addingSpace, setAddingSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState("");
  const [newSpaceDesc, setNewSpaceDesc] = useState("");

  const fetchBootstrap = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        projects: ClientProject[];
        sprints?: ClientSprint[];
        spaces: ClientSpace[];
        notes: ClientNote[];
        settings: ClientSettings;
        usageStats: UsageStats;
      };
      setProjects(data.projects || []);
      setSprints(data.sprints || []);
      setSpaces(data.spaces);
      setNotes(data.notes);
      setSettings(data.settings);
      setUsageStats(data.usageStats);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (cancelled) return;
      if (res.status === 401) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          projects: ClientProject[];
          sprints?: ClientSprint[];
          spaces: ClientSpace[];
          notes: ClientNote[];
          settings: ClientSettings;
          usageStats: UsageStats;
        };
        if (!cancelled) {
          setProjects(data.projects || []);
          setSprints(data.sprints || []);
          setSpaces(data.spaces);
          setNotes(data.notes);
          setSettings(data.settings);
          setUsageStats(data.usageStats);
        }
      }
      if (!cancelled) setLoading(false);
    })().catch(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [authenticated]);

  const hasProcessingNotes = useMemo(
    () => notes.some((n) => n.status === "processing"),
    [notes]
  );

  useEffect(() => {
    if (!authenticated || !hasProcessingNotes) return;
    const interval = setInterval(() => {
      void fetchBootstrap();
    }, 1300);
    return () => clearInterval(interval);
  }, [authenticated, hasProcessingNotes, fetchBootstrap]);

  useEffect(() => {
    if (!toastError) return;
    const t = setTimeout(() => setToastError(null), 5000);
    return () => clearTimeout(t);
  }, [toastError]);

  const activeProject = useMemo(
    () =>
      projects.find((p) => p.id === activeProjectId) ||
      projects[0] || {
        id: "default",
        name: "General",
        description: "",
        color: "emerald",
        position: 0,
        isDefault: true,
      },
    [projects, activeProjectId]
  );

  const spaceMap = useMemo(() => {
    const map = new Map<string, ClientSpace>();
    for (const s of spaces) map.set(s.id, s);
    return map;
  }, [spaces]);

  const countsByProject = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of notes) {
      if (n.parentId && !n.metadata.promotedToSpace) continue;
      const pid = n.projectId || "default";
      counts[pid] = (counts[pid] || 0) + 1;
    }
    return counts;
  }, [notes]);

  const projectNotes = useMemo(
    () => notes.filter((n) => (n.projectId || "default") === activeProject.id),
    [notes, activeProject.id]
  );

  const visibleProjectNotes = useMemo(
    () =>
      projectNotes.filter(
        (n) => !n.parentId || Boolean(n.metadata.promotedToSpace)
      ),
    [projectNotes]
  );

  const countsBySpaceInProject = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of visibleProjectNotes) {
      counts[n.spaceId] = (counts[n.spaceId] || 0) + 1;
    }
    return counts;
  }, [visibleProjectNotes]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleProjectNotes.filter((n) => {
      if (activeSpaceTab !== "all" && n.spaceId !== activeSpaceTab) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        n.rawText.toLowerCase().includes(q) ||
        (n.metadata.categoryTag || "").toLowerCase().includes(q) ||
        (n.metadata.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [visibleProjectNotes, activeSpaceTab, searchQuery]);

  const focusedNote = useMemo(
    () =>
      focusedNoteId
        ? projectNotes.find((n) => n.id === focusedNoteId) || null
        : null,
    [focusedNoteId, projectNotes]
  );

  const noteMap = useMemo(() => {
    const map = new Map<string, ClientNote>();
    for (const n of projectNotes) map.set(n.id, n);
    return map;
  }, [projectNotes]);

  const childCountsByNoteId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of projectNotes) {
      if (n.parentId) {
        counts[n.parentId] = (counts[n.parentId] || 0) + 1;
      }
    }
    return counts;
  }, [projectNotes]);

  const focusedBreadcrumbs = useMemo(() => {
    const trail: ClientNote[] = [];
    let cursor = focusedNote;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      trail.unshift(cursor);
      cursor = cursor.parentId ? noteMap.get(cursor.parentId) || null : null;
    }
    return trail;
  }, [focusedNote, noteMap]);

  const focusedChildren = useMemo(() => {
    if (!focusedNote) return [];
    return projectNotes
      .filter((n) => n.parentId === focusedNote.id)
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [focusedNote, projectNotes]);

  const groupedSections = useMemo(() => {
    const targetSpaces =
      activeSpaceTab === "all"
        ? spaces
        : spaces.filter((s) => s.id === activeSpaceTab);

    return targetSpaces
      .map((sp) => ({
        space: sp,
        items: filteredNotes.filter((n) => n.spaceId === sp.id),
      }))
      .filter((sec) => activeSpaceTab !== "all" || sec.items.length > 0);
  }, [spaces, activeSpaceTab, filteredNotes]);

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
      setActiveProjectId(data.project.id);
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
      if (!res.ok) return;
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
      setActiveSpaceTab(data.space.id);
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
      if (!res.ok) return;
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
      if (res.ok) {
        await fetchBootstrap();
      }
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
      if (res.ok && data.note) {
        setNotes((prev) =>
          prev.map((n) => (n.id === noteId ? data.note! : n))
        );
      }
    } catch {
      setToastError("Could not update note.");
    }
  }

  async function handleDeleteNote(noteId: string) {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (focusedNoteId === noteId) setFocusedNoteId(null);
    setOpenMenuNoteId(null);
    await fetch(`/api/notes/${noteId}`, { method: "DELETE" }).catch(() => null);
  }

  async function handleLogout() {
    await fetch("/api/auth", { method: "DELETE" });
    setAuthenticated(false);
  }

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

  const aiConfigured = Boolean(
    settings &&
      (settings.hasGroqByok ||
        settings.hasGeminiByok ||
        settings.hasOpenaiByok ||
        settings.hasHfByok ||
        settings.hasSystemKey)
  );
  const showCenteredHero =
    !loading && (projectNotes.length === 0 || composeHeroMode) && !focusedNote;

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
            className="absolute right-0 top-8 z-30 w-52 rounded-2xl border border-zinc-200 bg-white p-2 shadow-xl shadow-zinc-200/70"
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
                  Clear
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
                  void handlePatchNote(note.id, { action: "reprocess" });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-700 hover:bg-zinc-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-analyze with AI</span>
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

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#f8f9fa] text-zinc-800 select-none">
      {/* Sidebar Header */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-xs font-semibold text-white">
            Z
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-zinc-900">
            ZeroNote
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setSidebarOpen(false);
            setMobileDrawerOpen(false);
          }}
          title="Hide sidebar"
          className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* New Note / Center Prompt Button */}
      <div className="px-3 py-2">
        <button
          type="button"
          onClick={() => {
            setFocusedNoteId(null);
            setComposeHeroMode(true);
            setMobileDrawerOpen(false);
          }}
          className="flex w-full items-center gap-2.5 rounded-full bg-[#e8eef7] px-4 py-2.5 text-xs font-medium text-zinc-900 transition hover:bg-[#dce5f2]"
        >
          <SquarePen className="h-4 w-4 text-blue-600" />
          <span>New Note / Agent</span>
        </button>
      </div>

      {/* Scrollable Sidebar Body: Projects + Spaces + Notes */}
      <div className="flex-1 overflow-y-auto px-3 space-y-4 pb-3">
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
                    setActiveProjectId(prj.id);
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
            <button
              type="button"
              onClick={() => {
                setActiveSpaceTab("all");
                setFocusedNoteId(null);
                setComposeHeroMode(false);
              }}
              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition ${
                activeSpaceTab === "all" && !composeHeroMode
                  ? "bg-zinc-200/80 font-semibold text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-200/50"
              }`}
            >
              <span>All</span>
              <span className="text-[11px] text-zinc-400">
                {visibleProjectNotes.length}
              </span>
            </button>

            {spaces.map((sp) => {
              const active = activeSpaceTab === sp.id && !composeHeroMode;
              const count = countsBySpaceInProject[sp.id] || 0;
              return (
                <div
                  key={sp.id}
                  onClick={() => {
                    setActiveSpaceTab(sp.id);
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

        {/* 3. Notes List inside Selected Project */}
        <section className="border-t border-zinc-200/80 pt-3">
          <div className="mb-2 flex items-center justify-between px-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Notes
            </span>
            {focusedNoteId && (
              <button
                type="button"
                onClick={() => setFocusedNoteId(null)}
                className="text-[11px] font-medium text-blue-600 hover:underline"
              >
                List
              </button>
            )}
          </div>

          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="w-full rounded-xl border border-zinc-200/90 bg-white py-1.5 pl-8 pr-2.5 text-xs text-zinc-800 placeholder:text-zinc-400 focus:border-blue-400 focus:outline-none"
            />
          </div>

          <div className="space-y-0.5">
            {filteredNotes.length === 0 ? (
              <p className="px-2 py-4 text-center text-[11px] text-zinc-400">
                No notes yet.
              </p>
            ) : (
              filteredNotes.map((n) => {
                const isSelected = focusedNoteId === n.id;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setFocusedNoteId(n.id);
                      setComposeHeroMode(false);
                      setMobileDrawerOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                      isSelected
                        ? "bg-white text-zinc-900 shadow-xs ring-1 ring-zinc-200"
                        : "text-zinc-700 hover:bg-zinc-200/50"
                    }`}
                  >
                    {n.status === "processing" ? (
                      <Loader2 className="h-3 w-3 shrink-0 animate-spin text-blue-600" />
                    ) : n.metadata.isCompleted ? (
                      <Check className="h-3 w-3 shrink-0 text-emerald-600" />
                    ) : (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" />
                    )}
                    <span className="truncate text-xs font-medium">
                      {n.title || n.rawText}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Sidebar Bottom Controls */}
      <div className="border-t border-zinc-200/80 p-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-200/60"
        >
          <Settings className="h-4 w-4 text-blue-600" />
          <span>Context & AI</span>
        </button>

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
      className="flex h-screen w-full overflow-hidden bg-white text-zinc-900"
    >
      {/* Desktop Left Sidebar */}
      {sidebarOpen && (
        <aside className="hidden md:block w-72 shrink-0 border-r border-zinc-200/80">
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
      <div className="flex flex-1 flex-col min-w-0 h-full bg-white">
        {/* Ultra-minimal Top Header */}
        <header className="flex items-center justify-between gap-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Open sidebar"
                className="hidden md:flex rounded-full p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="md:hidden rounded-full p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  PROJECT_DOT_COLORS[activeProject.color] ||
                  PROJECT_DOT_COLORS.emerald
                }`}
              />
              <span className="truncate text-sm font-semibold text-zinc-900">
                {activeProject.name}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!showCenteredHero && !focusedNote && (
              <button
                type="button"
                onClick={() =>
                  setLayoutMode((m) => (m === "agile" ? "list" : "agile"))
                }
                title="Switch between classic List and Agile Trial Board"
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  layoutMode === "agile"
                    ? "bg-blue-600 text-white"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900"
                }`}
              >
                <Kanban className="h-3 w-3" />
                <span>{layoutMode === "agile" ? "List" : "Agile"}</span>
              </button>
            )}
            {!showCenteredHero &&
              !focusedNote &&
              layoutMode === "list" &&
              filteredNotes.length > 0 && (
              <div className="inline-flex items-center rounded-full bg-zinc-100 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setViewMode("ai")}
                  className={`rounded-full px-2.5 py-1 font-medium transition ${
                    viewMode === "ai"
                      ? "bg-white text-zinc-900 shadow-xs"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  Summary
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("titles")}
                  className={`rounded-full px-2.5 py-1 font-medium transition ${
                    viewMode === "titles"
                      ? "bg-white text-zinc-900 shadow-xs"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  Titles
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("raw")}
                  className={`rounded-full px-2.5 py-1 font-medium transition ${
                    viewMode === "raw"
                      ? "bg-white text-zinc-900 shadow-xs"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  Raw Inputs
                </button>
              </div>
            )}
            {hasProcessingNotes && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-medium text-blue-700">
                <Loader2 className="h-3 w-3 animate-spin" />
                Agent running
              </span>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              <span className="hidden sm:inline">
                {settings?.preferByok &&
                (settings.hasGroqByok ||
                  settings.hasGeminiByok ||
                  settings.hasOpenaiByok ||
                  settings.hasHfByok)
                  ? `${
                      settings.activeProvider === "groq"
                        ? "Groq"
                        : settings.activeProvider === "openai"
                          ? "OpenAI"
                          : settings.activeProvider === "huggingface"
                            ? "Hugging Face"
                            : "Gemini"
                    } • BYOK`
                  : `Free • ${usageStats.freeCreditsRemaining}/${usageStats.freeCreditsLimit}`}
              </span>
            </button>
          </div>
        </header>

        {/* API Key Banner / Toast Error */}
        <div className="mx-auto w-full max-w-3xl px-5 space-y-2">
          {settings && !aiConfigured && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-left text-xs text-amber-900 hover:bg-amber-50"
            >
              <span className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Connect a Groq (free tier), Gemini, or OpenAI API key in{" "}
                  <strong>Context & AI</strong> to enable AI summaries and voice
                  transcription.
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-amber-200/70 px-3 py-1 font-semibold text-amber-900">
                Connect →
              </span>
            </button>
          )}

          {toastError && (
            <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
              <span>{toastError}</span>
              <button type="button" onClick={() => setToastError(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Center Main Content */}
        {showCenteredHero ? (
          /* Gemini-style Centered Hero Prompt Screen */
          <main className="flex flex-1 flex-col items-center justify-center px-5 pb-14">
            <div className="w-full max-w-2xl space-y-7">
              <div className="text-center space-y-2">
                <h2 className="font-editorial text-4xl sm:text-5xl tracking-tight text-zinc-900">
                  {activeProject.name}
                </h2>
                <p className="text-sm text-zinc-500 max-w-md mx-auto">
                  {activeProject.description ||
                    "Drop a single word, half-baked task, or voice memo — the background agent researches and organizes it for you."}
                </p>
              </div>

              <CaptureBar
                activeProjectId={activeProject.id}
                activeProjectName={activeProject.name}
                spaces={spaces}
                activeSpaceId={activeSpaceTab}
                onNoteCreated={(newNote) => {
                  setNotes((prev) => [newNote, ...prev]);
                  setComposeHeroMode(false);
                }}
                onError={(msg) => setToastError(msg)}
              />

              {visibleProjectNotes.length > 0 && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setComposeHeroMode(false)}
                    className="text-xs text-zinc-500 hover:text-zinc-900 underline underline-offset-4"
                  >
                    Back to {visibleProjectNotes.length} note(s) in this project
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
                      <span>{activeProject.name}</span>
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
                      {spaceMap.get(focusedNote.spaceId)?.kind === "tasks" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchNote(focusedNote.id, {
                              toggleCompleted: true,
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
                        className={`font-editorial text-3xl sm:text-4xl leading-tight ${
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
                        {focusedNote.remindAt && !focusedNote.remindedAt ? (
                          <button
                            type="button"
                            onClick={() =>
                              void handlePatchNote(focusedNote.id, {
                                remindAt: null,
                              })
                            }
                            title="Click to clear reminder"
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                          >
                            <Bell className="h-3 w-3" />
                            <span>
                              {formatReminderLabel(focusedNote.remindAt)} ×
                            </span>
                          </button>
                        ) : (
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
                        {focusedNote.providerUsed === "raw-only" && (
                          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] text-zinc-500">
                            Raw Only
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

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
                                      toggleCompleted: true,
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
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-300 group-hover:bg-blue-500" />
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

            <div className="px-5 pb-5 pt-2 bg-gradient-to-t from-white via-white to-transparent">
              <div className="mx-auto w-full max-w-2xl">
                <CaptureBar
                  activeProjectId={activeProject.id}
                  activeProjectName={activeProject.name}
                  spaces={spaces}
                  activeSpaceId={activeSpaceTab}
                  parentNoteId={focusedNote.id}
                  parentNoteTitle={focusedNote.title || focusedNote.rawText}
                  onNoteCreated={(newNote) => {
                    setNotes((prev) => [newNote, ...prev]);
                  }}
                  onError={(msg) => setToastError(msg)}
                />
              </div>
            </div>
          </>
        ) : layoutMode === "agile" ? (
          /* Agile Trial Mode (Kanban Board + Weekly Sprint) */
          <>
            <main className="flex-1 overflow-y-auto px-5 py-4">
              <AgileBoard
                projectId={activeProject.id}
                projectName={activeProject.name}
                notes={projectNotes}
                spaces={spaces}
                sprints={sprints}
                onSelectNote={(id) => setFocusedNoteId(id)}
                onPatchNote={handlePatchNote}
                onSprintsChanged={fetchBootstrap}
                onError={(msg) => setToastError(msg)}
              />
            </main>

            <div className="px-5 pb-5 pt-2 bg-gradient-to-t from-white via-white to-transparent">
              <div className="mx-auto w-full max-w-3xl">
                <CaptureBar
                  activeProjectId={activeProject.id}
                  activeProjectName={activeProject.name}
                  spaces={spaces}
                  activeSpaceId={activeSpaceTab}
                  onNoteCreated={(newNote) => {
                    setNotes((prev) => [newNote, ...prev]);
                  }}
                  onError={(msg) => setToastError(msg)}
                />
              </div>
            </div>
          </>
        ) : (
          /* Clean Sectioned List View */
          <>
            <main className="flex-1 overflow-y-auto px-5 py-3">
              <div className="mx-auto w-full max-w-3xl space-y-8 pb-4">
                {loading ? (
                  <div className="flex items-center justify-center py-16 text-zinc-400">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                ) : filteredNotes.length === 0 ? (
                  <div className="py-16 text-center text-sm text-zinc-400">
                    No notes in this space yet. Capture one below.
                  </div>
                ) : (
                  groupedSections.map(({ space: sp, items }) => {
                    const isTaskSpace = sp.kind === "tasks";
                    const isResourceSpace = sp.kind === "resources";

                    return (
                      <section key={sp.id} className="space-y-1">
                        <div className="flex items-center justify-between border-b border-zinc-200/80 pb-2">
                          <div className="flex items-center gap-2 text-zinc-800">
                            <span className="text-zinc-400">
                              {renderSpaceIcon(sp.kind)}
                            </span>
                            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
                              {sp.name}
                            </h2>
                            <span className="font-mono text-[11px] text-zinc-400">
                              {items.length}
                            </span>
                          </div>
                        </div>

                        <div className="divide-y divide-zinc-100">
                          {items.map((note) => {
                            const isDone = Boolean(note.metadata.isCompleted);
                            const isRaw =
                              viewMode === "raw" ||
                              Boolean(note.metadata.showRawOnly);

                            return (
                              <div
                                key={note.id}
                                onClick={() => setFocusedNoteId(note.id)}
                                className="group flex cursor-pointer items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-xl transition hover:bg-zinc-50"
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                  {isTaskSpace ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handlePatchNote(note.id, {
                                          toggleCompleted: true,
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
                                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-300 group-hover:bg-blue-500" />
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
                                          {formatReminderLabel(note.remindAt)}
                                        </span>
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
                    );
                  })
                )}
              </div>
            </main>

            {/* Docked Gemini-style Center Prompt Box */}
            <div className="px-5 pb-5 pt-2 bg-gradient-to-t from-white via-white to-transparent">
              <div className="mx-auto w-full max-w-3xl">
                <CaptureBar
                  activeProjectId={activeProject.id}
                  activeProjectName={activeProject.name}
                  spaces={spaces}
                  activeSpaceId={activeSpaceTab}
                  onNoteCreated={(newNote) => {
                    setNotes((prev) => [newNote, ...prev]);
                  }}
                  onError={(msg) => setToastError(msg)}
                />
              </div>
            </div>
          </>
        )}
      </div>

      {settingsOpen && settings && (
        <SettingsModal
          settings={settings}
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
