import { useDeferredValue, useMemo } from "react";
import type { ClientNote, ClientProject, ClientSpace } from "@/lib/serializers";
import { matches } from "@/lib/review";

export function useNoteIndex(
  projects: ClientProject[], spaces: ClientSpace[], notes: ClientNote[],
  activeProjectId: string, activeSpaceTab: string, searchQuery: string, focusedNoteId: string | null,
) {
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
      if (n.metadata.reviewState === "archived") continue;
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
        (n) => n.metadata.reviewState !== "archived" && (!n.parentId || Boolean(n.metadata.promotedToSpace))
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

  const deferredQuery = useDeferredValue(searchQuery);
  const reviewNotes = useMemo(() => {
    const q = deferredQuery.trim();
    return projectNotes.filter(n =>
      (q || !n.parentId || n.metadata.promotedToSpace || n.metadata.reviewState === "archived") &&
      (activeSpaceTab === "all" || n.spaceId === activeSpaceTab) && (!q || matches(n, q))
    );
  }, [projectNotes, activeSpaceTab, deferredQuery]);

  const filteredNotes = useMemo(() =>
    reviewNotes.filter(n => n.metadata.reviewState !== "archived"), [reviewNotes]);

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

  return {
    activeProject, spaceMap, countsByProject, projectNotes, visibleProjectNotes,
    countsBySpaceInProject, reviewNotes, filteredNotes, focusedNote, noteMap, childCountsByNoteId,
    focusedBreadcrumbs, focusedChildren,
  };
}
