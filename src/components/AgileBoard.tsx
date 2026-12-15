"use client";

import { useMemo, useState } from "react";
import {
  Play,
  CheckCircle2,
  ArrowRight,
  Bell,
  Plus,
  Minus,
  Loader2,
  Calendar,
  Sparkles,
} from "lucide-react";
import type { BoardStage } from "@/db/schema";
import type { ClientNote, ClientSpace, ClientSprint } from "@/lib/serializers";

interface AgileBoardProps {
  projectId: string;
  projectName: string;
  notes: ClientNote[];
  spaces: ClientSpace[];
  sprints: ClientSprint[];
  onSelectNote: (noteId: string) => void;
  onPatchNote: (
    noteId: string,
    payload: Record<string, unknown>
  ) => Promise<void>;
  onSprintsChanged: () => Promise<void>;
  onError: (msg: string) => void;
}

const COLUMNS: Array<{
  stage: BoardStage;
  label: string;
  dot: string;
  nextStage?: BoardStage;
}> = [
  { stage: "backlog", label: "Backlog", dot: "bg-zinc-400", nextStage: "todo" },
  {
    stage: "todo",
    label: "To Do",
    dot: "bg-blue-500",
    nextStage: "in_progress",
  },
  {
    stage: "in_progress",
    label: "In Progress",
    dot: "bg-amber-500",
    nextStage: "done",
  },
  { stage: "done", label: "Done", dot: "bg-emerald-500" },
];

export function AgileBoard({
  projectId,
  projectName,
  notes,
  spaces,
  sprints,
  onSelectNote,
  onPatchNote,
  onSprintsChanged,
  onError,
}: AgileBoardProps) {
  const [scope, setScope] = useState<"all" | "sprint">("all");
  const [nowTs] = useState(() => Date.now());
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<BoardStage | null>(null);

  const [startingSprint, setStartingSprint] = useState(false);
  const [sprintName, setSprintName] = useState("");
  const [sprintGoal, setSprintGoal] = useState("");
  const [busySprint, setBusySprint] = useState(false);

  const projectSprints = useMemo(
    () => sprints.filter((s) => s.projectId === projectId),
    [sprints, projectId]
  );

  const activeSprint = useMemo(
    () => projectSprints.find((s) => s.status === "active") || null,
    [projectSprints]
  );

  const completedSprintsCount = useMemo(
    () => projectSprints.filter((s) => s.status === "completed").length,
    [projectSprints]
  );

  const spaceMap = useMemo(() => {
    const map = new Map<string, ClientSpace>();
    for (const s of spaces) map.set(s.id, s);
    return map;
  }, [spaces]);

  // Board shows top-level notes + promoted comments in this project
  const boardNotes = useMemo(() => {
    const base = notes.filter(
      (n) => !n.parentId || Boolean(n.metadata.promotedToSpace)
    );
    if (scope === "sprint" && activeSprint) {
      return base.filter((n) => n.sprintId === activeSprint.id);
    }
    return base;
  }, [notes, scope, activeSprint]);

  const activeSprintStats = useMemo(() => {
    if (!activeSprint) return { total: 0, done: 0, percent: 0, daysLeft: 0 };
    const inSprint = notes.filter((n) => n.sprintId === activeSprint.id);
    const done = inSprint.filter((n) => n.boardStage === "done").length;
    const percent =
      inSprint.length > 0 ? Math.round((done / inSprint.length) * 100) : 0;
    const daysLeft = Math.max(
      0,
      Math.ceil((activeSprint.endsAt - nowTs) / 86_400_000)
    );
    return { total: inSprint.length, done, percent, daysLeft };
  }, [activeSprint, notes, nowTs]);

  async function handleStartSprint(e: React.FormEvent) {
    e.preventDefault();
    if (busySprint) return;
    setBusySprint(true);
    try {
      const res = await fetch("/api/sprints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          name: sprintName.trim() || undefined,
          goal: sprintGoal.trim() || undefined,
          durationDays: 7,
        }),
      });
      if (!res.ok) {
        onError("Could not start sprint.");
        return;
      }
      setSprintName("");
      setSprintGoal("");
      setStartingSprint(false);
      await onSprintsChanged();
    } catch {
      onError("Network error while starting sprint.");
    } finally {
      setBusySprint(false);
    }
  }

  async function handleCompleteSprint() {
    if (!activeSprint || busySprint) return;
    setBusySprint(true);
    try {
      const res = await fetch(`/api/sprints/${activeSprint.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete" }),
      });
      if (!res.ok) {
        onError("Could not complete sprint.");
        return;
      }
      setScope("all");
      await onSprintsChanged();
    } catch {
      onError("Network error while completing sprint.");
    } finally {
      setBusySprint(false);
    }
  }

  async function handleDropOnColumn(stage: BoardStage) {
    setDragOverStage(null);
    if (!draggedNoteId) return;
    const note = boardNotes.find((n) => n.id === draggedNoteId);
    setDraggedNoteId(null);
    if (!note || note.boardStage === stage) return;
    await onPatchNote(note.id, { boardStage: stage });
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      {/* Compact Sprint Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-[#f8f9fa] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-700">
            <Sparkles className="h-3 w-3" />
            Agile Trial
          </span>

          {activeSprint ? (
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-900">
                    {activeSprint.name}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-500">
                    {activeSprintStats.daysLeft}d left
                  </span>
                </div>
                {activeSprint.goal && (
                  <p className="text-[11px] text-zinc-500 truncate max-w-sm">
                    {activeSprint.goal}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-zinc-200">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${activeSprintStats.percent}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] text-zinc-600">
                  {activeSprintStats.done}/{activeSprintStats.total}
                </span>
              </div>
            </div>
          ) : (
            <span className="text-xs text-zinc-500">
              No active sprint in <strong>{projectName}</strong>
              {completedSprintsCount > 0
                ? ` • ${completedSprintsCount} completed`
                : ""}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeSprint && (
            <>
              <div className="inline-flex rounded-full bg-zinc-200/70 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={`rounded-full px-2.5 py-1 font-medium transition ${
                    scope === "all"
                      ? "bg-white text-zinc-900 shadow-xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setScope("sprint")}
                  className={`rounded-full px-2.5 py-1 font-medium transition ${
                    scope === "sprint"
                      ? "bg-white text-zinc-900 shadow-xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  Active Sprint
                </button>
              </div>

              <button
                type="button"
                disabled={busySprint}
                onClick={() => void handleCompleteSprint()}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-50"
              >
                {busySprint ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                )}
                <span>Complete Sprint</span>
              </button>
            </>
          )}

          {!activeSprint && (
            <button
              type="button"
              onClick={() => setStartingSprint((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-blue-600"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Start 7-Day Sprint</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Start Sprint Form */}
      {startingSprint && !activeSprint && (
        <form
          onSubmit={handleStartSprint}
          className="flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-white p-3.5 sm:flex-row sm:items-center"
        >
          <input
            type="text"
            autoFocus
            maxLength={48}
            value={sprintName}
            onChange={(e) => setSprintName(e.target.value)}
            placeholder={`Sprint ${projectSprints.length + 1} (optional name)`}
            className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            maxLength={140}
            value={sprintGoal}
            onChange={(e) => setSprintGoal(e.target.value)}
            placeholder="Weekly focus goal (optional)"
            className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="submit"
              disabled={busySprint}
              className="rounded-full bg-zinc-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-50"
            >
              Start
            </button>
            <button
              type="button"
              onClick={() => setStartingSprint(false)}
              className="rounded-full px-3 py-1.5 text-xs text-zinc-500 hover:bg-zinc-100"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* 4-Column Minimalist Kanban Board */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const colItems = boardNotes.filter(
            (n) => (n.boardStage || "todo") === col.stage
          );
          const isOver = dragOverStage === col.stage;

          return (
            <div
              key={col.stage}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverStage !== col.stage) setDragOverStage(col.stage);
              }}
              onDragLeave={() => {
                if (dragOverStage === col.stage) setDragOverStage(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                void handleDropOnColumn(col.stage);
              }}
              className={`flex min-h-[260px] flex-col rounded-2xl border p-2.5 transition ${
                isOver
                  ? "border-blue-400 bg-blue-50/40"
                  : "border-zinc-200/70 bg-[#f8f9fa]/80"
              }`}
            >
              {/* Column Header */}
              <div className="mb-2.5 flex items-center justify-between px-1.5 pt-0.5">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${col.dot}`} />
                  <h3 className="text-xs font-semibold text-zinc-700">
                    {col.label}
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-zinc-400">
                  {colItems.length}
                </span>
              </div>

              {/* Cards */}
              <div className="flex-1 space-y-2">
                {colItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-200 py-6 text-center text-[11px] text-zinc-400">
                    Drop here
                  </div>
                ) : (
                  colItems.map((note) => {
                    const sp = spaceMap.get(note.spaceId);
                    const inActiveSprint =
                      Boolean(activeSprint) && note.sprintId === activeSprint?.id;
                    const subtasks = note.metadata.subtasks || [];
                    const doneSubtasks = subtasks.filter((s) => s.done).length;

                    return (
                      <div
                        key={note.id}
                        draggable
                        onDragStart={() => setDraggedNoteId(note.id)}
                        onDragEnd={() => {
                          setDraggedNoteId(null);
                          setDragOverStage(null);
                        }}
                        onClick={() => onSelectNote(note.id)}
                        className="group cursor-pointer rounded-xl border border-zinc-200/90 bg-white p-3 shadow-2xs transition hover:border-zinc-300 hover:shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4
                            className={`text-xs font-semibold leading-snug ${
                              col.stage === "done"
                                ? "line-through text-zinc-400"
                                : "text-zinc-900"
                            }`}
                          >
                            {note.title || note.rawText}
                          </h4>

                          {col.nextStage && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onPatchNote(note.id, {
                                  boardStage: col.nextStage,
                                });
                              }}
                              title={`Move to ${col.nextStage.replace("_", " ")}`}
                              className="shrink-0 rounded-full p-1 text-zinc-300 opacity-0 transition hover:bg-zinc-100 hover:text-blue-600 group-hover:opacity-100"
                            >
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>

                        {/* Minimal Metadata Row */}
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {sp && (
                              <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-zinc-500">
                                {sp.name}
                              </span>
                            )}

                            {note.metadata.priority && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 font-medium ${
                                  note.metadata.priority === "high"
                                    ? "bg-rose-50 text-rose-700"
                                    : note.metadata.priority === "medium"
                                      ? "bg-amber-50 text-amber-700"
                                      : "bg-zinc-100 text-zinc-500"
                                }`}
                              >
                                {note.metadata.priority}
                              </span>
                            )}

                            {subtasks.length > 0 && (
                              <span className="font-mono text-zinc-400">
                                {doneSubtasks}/{subtasks.length}
                              </span>
                            )}

                            {note.metadata.dueDate && (
                              <span className="inline-flex items-center gap-0.5 text-amber-700">
                                <Calendar className="h-2.5 w-2.5" />
                                {note.metadata.dueDate}
                              </span>
                            )}

                            {note.remindAt && !note.remindedAt && (
                              <span className="inline-flex items-center gap-0.5 text-amber-700">
                                <Bell className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>

                          {activeSprint && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onPatchNote(note.id, {
                                  sprintId: inActiveSprint
                                    ? null
                                    : activeSprint.id,
                                });
                              }}
                              title={
                                inActiveSprint
                                  ? "Remove from Active Sprint"
                                  : "Add to Active Sprint"
                              }
                              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium transition ${
                                inActiveSprint
                                  ? "bg-blue-50 text-blue-700 hover:bg-blue-100"
                                  : "text-zinc-400 opacity-0 hover:bg-zinc-100 hover:text-zinc-700 group-hover:opacity-100"
                              }`}
                            >
                              {inActiveSprint ? (
                                <>
                                  <Minus className="h-2.5 w-2.5" />
                                  <span>Sprint</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="h-2.5 w-2.5" />
                                  <span>Sprint</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
