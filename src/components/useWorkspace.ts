import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClientNote, ClientProject, ClientSettings, ClientSpace, UsageStats } from "@/lib/serializers";

export function useWorkspace(initialAuthenticated: boolean) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [loading, setLoading] = useState(initialAuthenticated);
  const [toastError, setToastError] = useState<string | null>(null);
  const [projects, setProjects] = useState<ClientProject[]>([]);
  const [spaces, setSpaces] = useState<ClientSpace[]>([]);
  const [notes, setNotes] = useState<ClientNote[]>([]);
  const [settings, setSettings] = useState<ClientSettings | null>(null);
  const [usageStats, setUsageStats] = useState<UsageStats>({
    monthlySystemSpendUsd: 0, monthlyByokSpendUsd: 0, totalNotesCount: 0,
    freeCreditsUsed: 0, freeCreditsLimit: 15, freeCreditsRemaining: 15,
  });
  const version = useRef<number | null>(null);
  const sequence = useRef(0);
  const fetchBootstrap = useCallback(async (signal?: AbortSignal, background = false) => {
    const seq = ++sequence.current;
    try {
      const query = background && version.current !== null ? "?since=" + version.current + "&delta=" + version.current : "";
      const res = await fetch("/api/bootstrap" + query, { cache: "no-store", signal });
      if (res.status === 204 || seq !== sequence.current) return;
      if (res.status === 401) return setAuthenticated(false);
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (signal?.aborted || seq !== sequence.current) return;
      version.current = data.version;
      setProjects(data.projects);
      setSpaces(data.spaces);
      const changed = data.changedIds as string[] | null;
      if (!changed) setNotes(data.notes);
      else if (changed.length) {
        const ids = new Set(changed);
        setNotes(old => [...data.notes, ...old.filter(n => !ids.has(n.id))].sort((a,b)=>b.createdAt-a.createdAt));
      }
      setSettings(data.settings);
      setUsageStats(data.usageStats);
    } catch {
      if (!background && !signal?.aborted) setToastError("Could not load notes. Refresh to retry.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    const controller = new AbortController();
    void (async () => { await fetchBootstrap(controller.signal); })();
    function sync() {
      if (!document.hidden) void fetchBootstrap(controller.signal, true);
    }
    const timer = setInterval(sync, 30000);
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
      controller.abort();
    };
  }, [authenticated, fetchBootstrap]);

  const pending = useMemo(() => JSON.stringify(notes.filter(n => n.status === "processing").map(n => n.id).slice(0, 50)), [notes]);
  useEffect(() => {
    if (!authenticated || pending === "[]") return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer = setTimeout(poll, 1300);
    async function poll() {
      let delay = 1800;
      try {
        const res = await fetch("/api/notes/status", {
          method: "POST", body: pending, signal,
          headers: { "Content-Type": "application/json" },
        });
        if (res.status === 401) return setAuthenticated(false);
        if (!res.ok) throw new Error();
        const { updates, missing = [], usage }:
          { updates: ClientNote[]; missing?: string[]; usage?: UsageStats } = await res.json();
        if (signal.aborted) return;
        if (usage) setUsageStats(usage);
        if (updates.length || missing.length) {
          const byId = new Map(updates.map(n => [n.id, n]));
          setNotes(old => old.filter(n => !missing.includes(n.id)).map(n => {
            const update = byId.get(n.id);
            return update && n.status === "processing" && update.updatedAt >= n.updatedAt ? update : n;
          }));
        }
      } catch {
        delay = 8000;
        if (!signal.aborted) setToastError("Could not refresh AI results. Retrying…");
      }
      if (!signal.aborted) timer = setTimeout(poll, delay);
    }
    return () => { controller.abort(); clearTimeout(timer); };
  }, [authenticated, pending]);

  return {
    authenticated, setAuthenticated, loading, setLoading, toastError, setToastError,
    projects, setProjects, spaces, setSpaces, notes, setNotes, settings, setSettings,
    usageStats: { ...usageStats, totalNotesCount: notes.length },
    fetchBootstrap, hasProcessingNotes: pending !== "[]",
  };
}
