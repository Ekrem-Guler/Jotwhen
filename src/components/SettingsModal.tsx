"use client";

import { DesktopSettings } from "./DesktopSettings";
import { NotionSettings } from "./NotionSettings";
import { UsageHistory } from "./UsageHistory";
import { useState } from "react";
import { X, KeyRound, ShieldCheck, User, Save, Trash2, Loader2, Languages } from "lucide-react";
import type { ClientSettings, UsageStats } from "@/lib/serializers";
import type { AILanguageMode, AIProviderName } from "@/db/schema";

interface SettingsModalProps {
  projects: {id:string;name:string}[];
  integrations:boolean;
  settings: ClientSettings;
  usageStats: UsageStats;
  onClose: () => void;
  onSaved: (updated: ClientSettings) => void;
}

export function SettingsModal({
  settings, projects, integrations,
  usageStats,
  onClose,
  onSaved,
}: SettingsModalProps) {
  const [access,setAccess] = useState(integrations);
  const [hidden,setHidden] = useState(settings.mcpHiddenProjects);
  const [userContext, setUserContext] = useState(settings.userContext);
  const [engine,setEngine] = useState(settings.engine);
  const [activeProvider, setActiveProvider] = useState<AIProviderName>(
    settings.activeProvider
  );
  const [aiLanguage, setAiLanguage] = useState<AILanguageMode>(
    settings.aiLanguage || "auto"
  );
  const [preferByok, setPreferByok] = useState(settings.preferByok);
  const [groqKey, setGroqKey] = useState("");
  const [groqModel, setGroqModel] = useState(
    settings.groqModel || "qwen/qwen3.8-27b"
  );
  const [geminiKey, setGeminiKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [hfKey, setHfKey] = useState("");
  const [hfModel, setHfModel] = useState(settings.hfModel);
  const [monthlyBudget, setMonthlyBudget] = useState(
    String(settings.monthlySystemBudgetUsd)
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleSave(extraFlags?: {
    clearGroqKey?: boolean;
    clearGeminiKey?: boolean;
    clearOpenaiKey?: boolean;
    clearHfKey?: boolean;
  }) {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mcpHiddenProjects:hidden, userContext,
          engine, activeProvider,
          aiLanguage,
          preferByok,
          groqApiKey: groqKey.trim() || undefined,
          groqModel: groqModel.trim() || undefined,
          geminiApiKey: geminiKey.trim() || undefined,
          openaiApiKey: openaiKey.trim() || undefined,
          hfApiKey: hfKey.trim() || undefined,
          hfModel: hfModel.trim() || undefined,
          monthlySystemBudgetUsd: Number(monthlyBudget) || 2.0,
          ...extraFlags,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        settings?: ClientSettings;
        error?: string;
      };
      if (res.ok && data.settings) {
        setGroqKey("");
        setGeminiKey("");
        setOpenaiKey("");
        setHfKey("");
        onSaved(data.settings);
        setStatusMsg("Settings saved.");
      } else {
        setStatusMsg(data.error || "Could not save settings.");
      }
    } catch {
      setStatusMsg("Connection error.");
    } finally {
      setSaving(false);
    }
  }

  const budgetPercent = Math.min(
    100,
    Math.round(
      (usageStats.monthlySystemSpendUsd /
        Math.max(0.01, settings.monthlySystemBudgetUsd)) *
        100
    )
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/30 p-4 backdrop-blur-xs">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 shadow-lg">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              Settings
            </h2>
            <p className="text-xs text-zinc-500">
              Choose how Jotwhen uses your notes
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          <nav className="review-tabs" aria-label="Settings">
            <button aria-pressed={!access} onClick={()=>setAccess(false)}>Context &amp; AI</button>
            <button aria-pressed={access} onClick={()=>setAccess(true)}>Integrations</button>
          </nav>
          {access ? <div className="space-y-4 text-sm">
            <h3 className="font-semibold">MCP project access</h3>
            <p className="text-xs leading-relaxed text-zinc-600">Connected assistants can read and update notes in checked projects. New projects are included by default. Raw Only notes and notes you hide individually stay out of MCP.</p>
            <div className="max-h-52 divide-y divide-zinc-100 overflow-y-auto">
              {projects.map(p=><label key={p.id} className="flex items-center gap-3 py-2">
                <input type="checkbox" checked={!hidden.includes(p.id)} onChange={e=>{
                  const allow=e.target.checked;
                  setHidden(prev=>allow?prev.filter(id=>id!==p.id):[...prev,p.id]);
                }}/>{p.name}
              </label>)}
            </div>
            <p className="text-xs">From the project folder, run <code>npm run setup -- --mcp</code> to register installed assistants. Restart them after setup.</p>
            <NotionSettings/>
          </div> : <>
          <DesktopSettings/>
          {/* 1. Personal Context */}
          <section className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-600">
              <User className="h-3.5 w-3.5 text-blue-600" />
              <span>Personal Context</span>
            </label>
            <p className="text-xs text-zinc-500">
              The AI agent tailors tool research and idea summaries based on
              this profile.
            </p>
            <textarea
              rows={3}
              maxLength={600}
              value={userContext}
              onChange={(e) => setUserContext(e.target.value)}
              placeholder='e.g. "Solo Micro-SaaS founder building with Next.js and TypeScript. Focused on lean growth and developer tools."'
              className="w-full rounded-2xl border border-zinc-200 bg-blue-50 p-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </section>

          {/* 1.5 AI Response Language */}
          <section className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-600">
              <Languages className="h-3.5 w-3.5 text-blue-600" />
              <span>AI Response Language</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAiLanguage("auto")}
                className={`rounded-xl border px-3 py-2 text-center text-xs font-medium transition ${
                  aiLanguage === "auto"
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                Auto-detect
              </button>
              <button
                type="button"
                onClick={() => setAiLanguage("tr")}
                className={`rounded-xl border px-3 py-2 text-center text-xs font-medium transition ${
                  aiLanguage === "tr"
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                Türkçe
              </button>
              <button
                type="button"
                onClick={() => setAiLanguage("en")}
                className={`rounded-xl border px-3 py-2 text-center text-xs font-medium transition ${
                  aiLanguage === "en"
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                English
              </button>
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-700">AI engine</h3>
            <div className="grid grid-cols-3 gap-2">
              {(["claude","codex","api"] as const).map(name=>
                <button type="button" key={name} aria-pressed={engine===name}
                  disabled={name!=="api" && !settings.installed[name]} onClick={()=>setEngine(name)}
                  className={`rounded-xl border px-2 py-3 text-xs font-medium disabled:opacity-50 ${name===engine?"border-blue-500 bg-blue-50 text-blue-900":"border-zinc-200 bg-white"}`}>
                  {name==="claude"?"Claude Code":name==="codex"?"Codex":"API"}
                  <span className="mt-1 block text-[10px] font-normal">{name==="api"?"Provider keys":settings.installed[name]?"CLI installed":"Not installed"}</span>
                </button>)}
            </div>
            {engine!=="api" && <>
              <p className="text-xs leading-relaxed text-zinc-600">Sign in to {engine==="claude"?"Claude Code with Claude":"Codex with ChatGPT"} on this computer. Analysis and Review send text to your selected service and use your plan limits. No API fallback. Voice requires API mode.</p>
              <UsageHistory/>
            </>}
          </section>
          {engine==="api" && <>
          <section className="space-y-3 rounded-2xl border border-zinc-200/80 bg-blue-50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-700">
              <KeyRound className="h-3.5 w-3.5 text-blue-600" />
              <span>AI Mode & Free Credits</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPreferByok(false)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  !preferByok
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                <div className="font-semibold">Built-in Free AI</div>
                <div className="text-[11px] opacity-80">
                  {usageStats.freeCreditsRemaining}/{usageStats.freeCreditsLimit}{" "}
                  free credits left
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPreferByok(true)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  preferByok
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                <div className="font-semibold">BYOK (Unlimited)</div>
                <div className="text-[11px] opacity-80">
                  Use your own API key
                </div>
              </button>
            </div>

            {!preferByok && !settings.hasSystemKey && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                Server built-in key is not configured yet. Add{" "}
                <code className="font-mono font-semibold">GROQ_API_KEY</code>,{" "}
                <code className="font-mono font-semibold">HF_TOKEN</code>, or{" "}
                <code className="font-mono font-semibold">
                  GOOGLE_GENERATIVE_AI_API_KEY
                </code>{" "}
                to your <code className="font-mono">.env.local</code> (or Vercel
                env) and restart the server.
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setActiveProvider("groq")}
                className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                  activeProvider === "groq"
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                <div className="font-semibold">Groq</div>
                <div className="text-[10px] opacity-80">Fast + Free Tier</div>
              </button>
              <button
                type="button"
                onClick={() => setActiveProvider("gemini")}
                className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                  activeProvider === "gemini"
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                <div className="font-semibold">Gemini</div>
                <div className="text-[10px] opacity-80">Search + Voice</div>
              </button>
              <button
                type="button"
                onClick={() => setActiveProvider("huggingface")}
                className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                  activeProvider === "huggingface"
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                <div className="font-semibold">Hugging Face</div>
                <div className="text-[10px] opacity-80">Open-Source LLM</div>
              </button>
              <button
                type="button"
                onClick={() => setActiveProvider("openai")}
                className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                  activeProvider === "openai"
                    ? "border-blue-500 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                }`}
              >
                <div className="font-semibold">OpenAI</div>
                <div className="text-[10px] opacity-80">GPT-4o-mini</div>
              </button>
            </div>

            {/* Groq API Key & Model */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-700 font-medium">
                  Groq API Key (Free Tier + Whisper Voice)
                </span>
                {settings.hasGroqByok && (
                  <span className="flex items-center gap-2 font-mono text-[11px] text-blue-700">
                    {settings.maskedGroqKey}
                    <button
                      type="button"
                      onClick={() => void handleSave({ clearGroqKey: true })}
                      className="text-rose-600 hover:underline inline-flex items-center gap-0.5"
                      title="Remove Key"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
              <input
                type="password"
                value={groqKey}
                onChange={(e) => setGroqKey(e.target.value)}
                placeholder={
                  settings.hasGroqByok
                    ? "Enter a new key to replace..."
                    : "gsk_... (free at console.groq.com/keys)"
                }
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                value={groqModel}
                onChange={(e) => setGroqModel(e.target.value)}
                placeholder="qwen/qwen3.8-27b or openai/gpt-oss-120b"
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-1.5 font-mono text-[11px] text-zinc-700 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {/* Hugging Face Token & Model */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-700 font-medium">
                  Hugging Face Token (HF_TOKEN)
                </span>
                {settings.hasHfByok && (
                  <span className="flex items-center gap-2 font-mono text-[11px] text-blue-700">
                    {settings.maskedHfKey}
                    <button
                      type="button"
                      onClick={() => void handleSave({ clearHfKey: true })}
                      className="text-rose-600 hover:underline inline-flex items-center gap-0.5"
                      title="Remove Token"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
              <input
                type="password"
                value={hfKey}
                onChange={(e) => setHfKey(e.target.value)}
                placeholder={
                  settings.hasHfByok
                    ? "Enter a new token to replace..."
                    : "hf_... (optional if HF_TOKEN is set in env)"
                }
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                value={hfModel}
                onChange={(e) => setHfModel(e.target.value)}
                placeholder="meta-llama/Llama-3.1-8B-Instruct"
                aria-label="Hugging Face model"
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-1.5 font-mono text-[11px] text-zinc-700 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none"
              />
              <p className="flex flex-wrap items-center gap-x-3 text-[11px] text-zinc-600">
                Any chat model on Hugging Face works. Fill in:
                {[["DeepSeek", "deepseek-ai/DeepSeek-V3.2"], ["Llama", "meta-llama/Llama-3.1-8B-Instruct"]].map(([name, model]) =>
                  <button key={name} type="button" aria-pressed={hfModel === model} className="py-1 text-blue-700 underline aria-pressed:font-semibold aria-pressed:no-underline" onClick={() => setHfModel(model)}>{name}</button>)}
              </p>
            </div>

            {/* Gemini Key */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-700 font-medium">
                  Gemini API Key
                </span>
                {settings.hasGeminiByok && (
                  <span className="flex items-center gap-2 font-mono text-[11px] text-blue-700">
                    {settings.maskedGeminiKey}
                    <button
                      type="button"
                      onClick={() => void handleSave({ clearGeminiKey: true })}
                      className="text-rose-600 hover:underline inline-flex items-center gap-0.5"
                      title="Remove Key"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder={
                  settings.hasGeminiByok
                    ? "Enter a new key to replace..."
                    : "AIzaSy... (encrypted with AES-256-GCM)"
                }
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {/* OpenAI Key */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-700 font-medium">
                  OpenAI API Key
                </span>
                {settings.hasOpenaiByok && (
                  <span className="flex items-center gap-2 font-mono text-[11px] text-blue-700">
                    {settings.maskedOpenaiKey}
                    <button
                      type="button"
                      onClick={() => void handleSave({ clearOpenaiKey: true })}
                      className="text-rose-600 hover:underline inline-flex items-center gap-0.5"
                      title="Remove Key"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
              <input
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder={
                  settings.hasOpenaiByok
                    ? "Enter a new key to replace..."
                    : "sk-... (encrypted with AES-256-GCM)"
                }
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </section>

          {/* 3. Cost Guardrail / Circuit Breaker */}
          <section className="space-y-2.5 rounded-2xl border border-zinc-200/80 bg-blue-50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-700">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
              <span>Cost Guardrail & Usage</span>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-500">
                <span>Monthly Free AI Credits</span>
                <span className="font-mono text-zinc-800">
                  {usageStats.freeCreditsUsed} / {usageStats.freeCreditsLimit}{" "}
                  used
                </span>
              </div>
              <div className="flex justify-between text-xs text-zinc-500">
                <span>Monthly System Quota Spend</span>
                <span className="font-mono text-zinc-800">
                  ${usageStats.monthlySystemSpendUsd.toFixed(4)} / $
                  {settings.monthlySystemBudgetUsd.toFixed(2)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all"
                  style={{ width: `${budgetPercent}%` }}
                />
              </div>
              <div className="flex justify-between pt-1 text-[11px] text-zinc-500">
                <span>
                  Estimated BYOK Spend: $
                  {usageStats.monthlyByokSpendUsd.toFixed(4)}
                </span>
                <span>Total Notes: {usageStats.totalNotesCount}</span>
              </div>
            </div>
            <UsageHistory />

            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="text-xs text-zinc-600">
                System Key Monthly Hard Cap (USD):
              </label>
              <input
                type="number"
                step="0.5"
                min="0.1"
                value={monthlyBudget}
                onChange={(e) => setMonthlyBudget(e.target.value)}
                className="w-24 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-right font-mono text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </section>
          </>}
          </>}
          {statusMsg && (
            <p className="text-xs text-blue-700 font-medium">{statusMsg}</p>
          )}

          <div className="sticky -bottom-4 sm:-bottom-6 flex justify-end gap-2 border-t border-zinc-100 bg-white py-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
            >
              Close
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="flex items-center gap-1.5 rounded-full bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>Save</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
