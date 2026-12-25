import { useEffect, useState } from "react";

type Desktop = {
  startup: { on: boolean; asked: boolean } | null;
  shortcut: { value: string; options: string[]; busy: boolean } | null;
};

function useDesktop() {
  const [desktop, setDesktop] = useState<Desktop>();
  const [error, setError] = useState("");
  const load = (body?: { startup?: boolean; shortcut?: string }) =>
    fetch("/api/desktop", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setDesktop(result);
        setError("");
      })
      .catch(reason => { if (body) setError((reason as Error).message || "Could not change this setting."); });
  useEffect(() => { void load(); }, []);
  return { desktop, error, change: load };
}

// Asked once, on the page someone sees right after installing.
export function StartupQuestion() {
  const { desktop, error, change } = useDesktop();
  if (!desktop?.startup || desktop.startup.asked) return null;
  const keys = desktop.shortcut?.value;
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-blue-50 px-4 py-2 text-xs text-blue-900">
    <p className="min-w-[220px] flex-1">
      <strong>Start Jotwhen with your computer?</strong> Otherwise reminders stop after a restart.
      {keys && keys !== "off" && <> Press <kbd className="font-semibold">{keys}</kbd> in any program to write a note.</>}
    </p>
    <button type="button" className="rounded-full bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700" onClick={() => void change({ startup: true })}>Yes, start it</button>
    <button type="button" className="rounded-full px-2 py-1 underline" onClick={() => void change({ startup: false })}>No</button>
    {error && <p role="alert" className="w-full text-rose-700">{error}</p>}
  </div>;
}

export function DesktopSettings() {
  const { desktop, error, change } = useDesktop();
  if (!desktop?.startup && !desktop?.shortcut) return null;
  const { startup, shortcut } = desktop;
  return <section className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs">
    <h3 className="font-semibold uppercase tracking-wider text-zinc-700">This computer</h3>
    {startup && <label className="flex items-center gap-2">
      <input type="checkbox" checked={startup.on} onChange={e => void change({ startup: e.target.checked })}/>
      Start Jotwhen when I sign in, so reminders keep coming
    </label>}
    {shortcut && <label className="flex flex-wrap items-center gap-2">
      Write a note from any program with
      <select className="rounded-lg border border-zinc-200 bg-white px-2 py-1" value={shortcut.value} onChange={e => void change({ shortcut: e.target.value })}>
        {shortcut.options.map(option => <option key={option} value={option}>{option === "off" ? "No shortcut" : option}</option>)}
      </select>
    </label>}
    {shortcut?.busy && <p role="status" className="text-amber-900">Another program uses {shortcut.value}. Choose a different one.</p>}
    {error && <p role="alert" className="text-rose-700">{error}</p>}
  </section>;
}
