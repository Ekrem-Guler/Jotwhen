import Link from "next/link";
import { ReminderDemo } from "./ReminderDemo";

export const metadata={title:"ZeroNote — Capture now. Organize later."};

export default function Welcome() {
  return <main className="min-h-screen bg-[#f7f6ef] text-[#153e31]">
    <div className="mx-auto max-w-5xl px-6 sm:px-12">
      <header className="flex items-center justify-between border-b border-[#153e31]/15 py-6">
        <span className="flex items-center gap-2 font-semibold"><span className="brand-mark"/>ZeroNote</span>
        <Link className="text-sm underline underline-offset-4" href="/">Open inbox ↗</Link>
      </header>
      <section className="py-14 sm:py-20">
        <h1 className="font-editorial text-[clamp(3.25rem,9vw,7.5rem)] leading-[0.95] tracking-tight">
          Capture now.<br/><em>Organize later<span className="text-[#c54a26]">.</span></em>
        </h1>
        <p className="mt-7 max-w-lg leading-relaxed">A keyboard-first inbox for ideas, tasks and reminders. Check the time before you save. Send the ideas worth keeping to Notion.</p>
        <ReminderDemo/>
      </section>
      <section className="grid gap-7 border-t border-[#153e31]/15 py-10 text-sm leading-relaxed sm:grid-cols-3">
        <p><strong className="mb-2 block">One shortcut</strong>Press Alt+N on Linux to capture a thought without switching apps. Use Ctrl or ⌘ + K in the web app.</p>
        <p><strong className="mb-2 block">Your choice of AI</strong>Time detection works locally. Choose Raw Only to keep a note out of AI summaries and MCP searches.</p>
        <p><strong className="mb-2 block">A quieter workspace</strong>Review ideas together and send a selection to one Notion page when you’re ready.</p>
      </section>
    </div>
  </main>;
}
