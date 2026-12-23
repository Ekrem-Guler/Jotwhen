import { useEffect, useRef, useState } from "react";
import { CheckSquare, X } from "lucide-react";
import { fold } from "@/lib/review";

type Task = { id: string; occurrence?: number; raw: string; title: string; project: string };

export function TaskPicker({ refresh }: { refresh: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const matches = tasks.filter(t => fold([t.title,t.raw,t.project].join(" ")).includes(fold(query.trim())));

  async function show() {
    if (document.querySelector("dialog[open]")) return;
    setQuery(""); setIndex(0); setTasks([]); setStatus("Loading…");
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.focus();
    try {
      const res = await fetch("/api/tasks", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setTasks((await res.json()).tasks);
      setStatus("");
    } catch {
      setStatus("Unable to load tasks.");
    }
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "F2" && !e.repeat) {
        e.preventDefault();
        void show();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  async function complete(task?: Task) {
    if (!task || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: task.id, remindAt: task.occurrence }),
      });
      if (!res.ok) throw new Error();
      dialog.current?.close();
      await refresh();
    } catch {
      setStatus("Could not complete task. Try again.");
    } finally { setBusy(false); }
  }

  return <>
    <button type="button" onClick={show} title="Complete task (F2)" aria-label="Complete task (F2)"
      className="flex items-center gap-2 px-1 py-2 text-xs font-medium text-zinc-700 hover:text-blue-700">
      <CheckSquare size={16}/> Complete <kbd className="hidden md:inline">F2</kbd>
    </button>
    <dialog ref={dialog} className="m-auto w-[min(92vw,520px)] rounded-2xl p-4 shadow-xl backdrop:bg-black/30">
      <button aria-label="Close" className="float-right" onClick={() => dialog.current?.close()}><X size={17}/></button>
      <h2 className="text-sm font-semibold">Complete a task</h2>
      <input aria-label="Find task" placeholder="Search all projects…" value={query}
        className="my-3 w-full rounded-xl border border-zinc-200 p-3 text-sm"
        onChange={e => { setQuery(e.target.value); setIndex(0); setStatus(""); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") { e.preventDefault(); if (!e.repeat) void complete(matches[index]); }
          if (["ArrowUp","ArrowDown"].includes(e.key) && matches.length) {
            e.preventDefault();
            const next = (index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
            setIndex(next);
            dialog.current?.querySelectorAll("[data-task]")[next]?.scrollIntoView({ block: "nearest" });
          }
        }}/>
      <div className="max-h-[45vh] overflow-y-auto">
        {matches.map((task,i) => <button key={task.id} data-task disabled={busy} onClick={() => complete(task)}
          className={`block w-full rounded-xl px-3 py-2 text-left text-sm ${i === index ? "bg-emerald-50 text-emerald-900" : "hover:bg-zinc-100"}`}>
          <span className="block truncate">{task.occurrence ? "↻ " : ""}{task.title}</span>
          <span className="block truncate text-xs text-zinc-500">{task.project}{task.raw !== task.title && " · " + task.raw}</span>
        </button>)}
      </div>
      <p role="status" className="mt-3 text-xs text-zinc-500">{status || (matches.length ? "↑ ↓ Select · Enter Complete · Esc Cancel" : "No open tasks found.")}</p>
    </dialog>
  </>;
}
