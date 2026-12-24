"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Mic, ArrowUp, Square, X, Loader2, Bell } from "lucide-react";
import type { ClientNote, ClientSpace } from "@/lib/serializers";

import { captureOrQueue } from "@/lib/outbox";
import { capturePolicy, parseCapture, type CaptureMode } from "@/lib/capture-policy";
import { parseReminder, switchPeriod } from "@/lib/reminder-parser";
import { clockTime, whenLine } from "@/lib/when";
import { Clock } from "./Clock";
import { JotText } from "./JotText";
import { ReminderQuestion, type ReminderAsk } from "./ReminderQuestion";

function readMode(): CaptureMode {
  const value = localStorage.getItem("jotwhen-mode") ?? localStorage.getItem("zeronote-mode");
  return value === "ai" || value === "raw" ? value : "auto";
}
function subscribe(handler: () => void) {
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

const MAX_CHARS = 500;
const MAX_VOICE_SECONDS = 45;

export type Draft = { text: string; at: number };

interface CaptureBarProps {
  /** On the main page the bar carries the clock of the j and needs the time. */
  now?: number;
  hint?: boolean;
  onDraft?: (draft: Draft | null) => void;
  voiceDisabled?:boolean;
  activeProjectId: string;
  activeProjectName: string;
  spaces: ClientSpace[];
  activeSpaceId: string;
  parentNoteId?: string | null;
  parentNoteTitle?: string | null;
  ask?: ReminderAsk;
  onNoteCreated: (note: ClientNote) => void;
  onError: (msg: string) => void;
}

function getSupportedAudioMimeType(): string {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return "audio/webm";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

export function CaptureBar({
  now,
  hint,
  onDraft,
  voiceDisabled,
  activeProjectId,
  activeProjectName,
  spaces,
  activeSpaceId,
  parentNoteId = null,
  parentNoteTitle = null,
  ask,
  onNoteCreated,
  onError,
}: CaptureBarProps) {
  const [text, setText] = useState("");
  const mode = useSyncExternalStore(subscribe, readMode, () => "auto" as const);
  const [remindPreset, setRemindPreset] = useState<
    "" | "off" | "15" | "60" | "180" | "tomorrow" | "custom"
  >("");
  const [presetAt, setPresetAt] = useState(0);
  const [customRemindValue, setCustomRemindValue] = useState("");
  const [selectedRawSpaceId, setSelectedRawSpaceId] = useState<string | null>(
    null
  );
  const effectiveRawSpaceId =
    selectedRawSpaceId ?? (activeSpaceId !== "all" ? activeSpaceId : "ideas");
  const preferredSpaceId = mode === "raw" ? effectiveRawSpaceId
    : mode === "auto" && activeSpaceId === "tasks" ? activeSpaceId : undefined;
  const capture = parseCapture(text, mode);
  const [reference,setReference]=useState(0);
  const [flip,setFlip]=useState(false);
  const parsed=useMemo(()=>!remindPreset && capture.text && reference ? parseReminder(capture.text,reference) : null,[remindPreset,capture.text,reference]);
  const other=parsed && switchPeriod(parsed,reference);
  const detected=flip && other ? other : parsed;
  const alternate=flip ? parsed : other;
  const planned=detected?.at ?? (remindPreset==="custom" ? Date.parse(customRemindValue) || null
    : remindPreset && remindPreset!=="off" ? presetAt : null);
  const home=now!==undefined;
  useEffect(()=>{
    onDraft?.(planned && capture.text ? {text:capture.text,at:planned} : null);
  },[onDraft,planned,capture.text]);
  const preview = capturePolicy(capture, remindPreset && remindPreset !== "off" ? 1 : detected?.at ?? null, preferredSpaceId);
  const [submittingText, setSubmittingText] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [uploadingVoice, setUploadingVoice] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const discardVoiceRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [retryVoice, setRetryVoice] = useState<FormData | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function submitNote() {
    const trimmed = text.trim();
    if (!trimmed || submittingText) return;

    if (detected && detected.at<=Date.now()) {
      setReference(Date.now());
      setFlip(false);
      onError("The preview expired. Check the updated time before saving.");
      return;
    }
    const chosenPreset = remindPreset;
    const chosenCustom = customRemindValue;

    let remindAt: number | undefined;
    let remindInMinutes: number | undefined;
    if (chosenPreset === "custom") {
      const parsed = chosenCustom ? Date.parse(chosenCustom) : NaN;
      if (!Number.isFinite(parsed) || parsed <= Date.now()) {
        onError("Please pick a future date/time for your custom reminder.");
        return;
      }
      remindAt = parsed;
    } else if (chosenPreset === "tomorrow") {
      const t = new Date();
      t.setDate(t.getDate() + 1);
      t.setHours(9, 0, 0, 0);
      remindAt = t.getTime();
    } else if (chosenPreset && chosenPreset !== "off") {
      remindInMinutes = Number(chosenPreset);
    }

    setSubmittingText(true);

    try {
      const res = await captureOrQueue({
          id: crypto.randomUUID(), capturedAt: Date.now(), text: trimmed,
          projectId: activeProjectId,
          parentId: parentNoteId || undefined,
          mode, preferredSpaceId,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          previewTime: reference, previewAt:detected?.at, switchPeriod:!!(flip && other),
          disableReminder: chosenPreset === "off",
          remindAt,
          remindInMinutes,
      });
      const data = (res ? await res.json().catch(() => ({})) : {}) as {
        note?: ClientNote;
        error?: string;
      };
      if (res && (!res.ok || !data.note)) {
        onError(data.error || "Failed to send note.");
        return;
      }
      setText(current => current === text ? "" : current);
      setRemindPreset(current => current === chosenPreset ? "" : current);
      setCustomRemindValue(current => current === chosenCustom ? "" : current);
      if (data.note) onNoteCreated(data.note);
      inputRef.current?.focus();
    } catch {
      onError("Could not save online or on this device. Copy your draft and retry.");
    } finally {
      setSubmittingText(false);
    }
  }

  function handleTextareaKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitNote();
    }
  }

  async function startRecording() {
    if (isRecording || uploadingVoice) return;
    if (remindPreset === "custom" && !(Date.parse(customRemindValue) > Date.now())) {
      onError("Please choose a future reminder time.");
      return;
    }
    if (mode === "raw" && !window.confirm("Voice requires sending audio to your transcription provider. Only the transcript will be saved, without further AI analysis. Continue?")) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      onError("Your browser does not support audio recording.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      discardVoiceRef.current = false;

      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setIsRecording(false);
        setRecordingSeconds(0);

        if (discardVoiceRef.current || chunksRef.current.length === 0) {
          return;
        }

        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const form = new FormData();
        form.set("audio", blob, finalMime.includes("mp4") ? "voice.mp4" : "voice.webm");
        form.set("id", crypto.randomUUID());
        form.set("capturedAt", String(Date.now()));
        form.set("projectId", activeProjectId);
        if (parentNoteId) form.set("parentId", parentNoteId);
        form.set("mode", mode);
        if (preferredSpaceId) form.set("preferredSpaceId", preferredSpaceId);
        form.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone);
        if (remindPreset === "off") form.set("disableReminder", "true");
        else if (remindPreset) {
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          tomorrow.setHours(9, 0, 0, 0);
          const time = remindPreset === "tomorrow" ? tomorrow.getTime()
            : remindPreset === "custom" ? Date.parse(customRemindValue)
            : Date.now() + Number(remindPreset) * 60000;
          form.set("remindAt", String(time));
        }
        await uploadVoice(form);
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev + 1 >= MAX_VOICE_SECONDS) {
            recorderRef.current?.stop();
            return MAX_VOICE_SECONDS;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      onError("Microphone permission denied.");
    }
  }

  function stopAndSendRecording() {
    discardVoiceRef.current = false;
    recorderRef.current?.stop();
  }

  function cancelRecording() {
    discardVoiceRef.current = true;
    recorderRef.current?.stop();
  }

  async function uploadVoice(formData: FormData) {
    setUploadingVoice(true);
    setRetryVoice(formData);
    try {
      const res = await captureOrQueue(formData);
      const data = (res ? await res.json().catch(() => ({})) : {}) as {
        note?: ClientNote;
        error?: string;
      };
      if (res && (!res.ok || !data.note)) {
        onError(data.error || "Could not transcribe voice note.");
        return;
      }
      setRetryVoice(null);
      setRemindPreset("");
      setCustomRemindValue("");
      if (data.note) onNoteCreated(data.note);
    } catch {
      onError("Connection error while uploading voice note.");
    } finally {
      setUploadingVoice(false);
    }
  }

  const formatSeconds = (sec: number) =>
    `00:${sec.toString().padStart(2, "0")}`;

  const changeTime = detected && <>
    {alternate && <button className="underline" type="button" onClick={()=>{setFlip(!flip);inputRef.current?.focus();}}>
      Switch to {clockTime(alternate.at)}
    </button>}
    <button className="underline" type="button" onClick={()=>{
      const d=new Date(detected.at);
      setCustomRemindValue(new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16));
      setRemindPreset("custom");
    }}>{detected.repeat?"Make one-time":"Edit"}</button>
    <button type="button" className="ml-auto underline" onClick={() => { setRemindPreset("off"); inputRef.current?.focus(); }}>No reminder</button>
  </>;

  const bar = (
    <div className={home ? "capture jot-panel" : "capture"}>
      {isRecording ? (
        <div className="flex items-center justify-between gap-3 py-1.5">
          <div className="flex items-center gap-3">
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-rose-500" />
            </span>
            <div>
              <p className="text-sm font-medium text-zinc-900">
                Listening to voice note...
              </p>
              <p className="text-xs font-mono text-zinc-500">
                {formatSeconds(recordingSeconds)} / 00:{MAX_VOICE_SECONDS}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cancelRecording}
              className="flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={stopAndSendRecording}
              className="flex items-center gap-1.5 rounded-full bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop & Send</span>
            </button>
          </div>
        </div>
      ) : uploadingVoice ? (
        <div className="flex items-center justify-center gap-2.5 py-2.5 text-sm text-blue-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Transcribing voice note with AI...</span>
        </div>
      ) : (
        <>
          {retryVoice && <div className="flex flex-wrap items-center gap-3 px-2 text-xs">
            Recording retained until you leave this view.
            <button className="text-blue-700" onClick={() => uploadVoice(retryVoice)}>Retry upload</button>
            <button onClick={() => setRetryVoice(null)}>Discard</button>
          </div>}
          {ask && <ReminderQuestion key={ask.note.id} {...ask} onAnswer={payload => { ask.onAnswer(payload); inputRef.current?.focus(); }}/>}
          {home ? <JotText
            ref={inputRef}
            aria-label="Capture a note"
            autoFocus={typeof window!=="undefined" && window.matchMedia("(pointer:fine)").matches}
            maxLength={MAX_CHARS} spellCheck={false}
            value={text} reference={reference} marked={!!detected}
            onChange={e=>{setText(e.target.value);setReference(Date.now());setFlip(false);}}
            onKeyDown={handleTextareaKeyDown}
            placeholder="Write it down, say when"
          /> : <textarea
            ref={inputRef}
            aria-label={parentNoteId?"Add comment":"Capture a note"}
            autoFocus={typeof window!=="undefined" && window.matchMedia("(pointer:fine)").matches}
            rows={text.length>60 || text.includes("\n") ? 3 : 1}
            maxLength={MAX_CHARS}
            value={text}
            onChange={e=>{setText(e.target.value);setReference(Date.now());setFlip(false);}}
            onKeyDown={handleTextareaKeyDown}
            placeholder={
              parentNoteTitle
                ? `Add a comment or sub-note under "${parentNoteTitle}"...`
                : `Add a note to ${activeProjectName}…`
            }
            className="w-full resize-none bg-transparent py-1 text-[15px] leading-relaxed text-zinc-900 placeholder:text-zinc-500 focus:outline-none"
          />}

          {!home && detected && <div className="mb-1 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
            <Bell size={13}/>
            {detected.repeat && <strong>↻ {detected.repeat.label}</strong>}
            <span aria-live="polite">{new Date(detected.at).toLocaleString(undefined, {
              weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hourCycle:"h23", timeZoneName: "short",
            })}</span>
            {changeTime}
          </div>}
          <div className="mt-1 flex items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
              <select aria-label="AI mode" value={mode}
                title="Auto skips short notes and tasks. Raw Only also hides the note from MCP."
                className="rounded-full bg-blue-50 px-2 py-1 font-semibold text-blue-700"
                onChange={e => {
                  localStorage.setItem("jotwhen-mode", e.target.value);
                  window.dispatchEvent(new Event("storage"));
                  inputRef.current?.focus();
                }}>
                <option value="auto">Auto</option>
                <option value="raw">Raw Only</option>
                <option value="ai">Always AI</option>
              </select>
              {(text.trim() || preview.rawOnly) && <span className="text-zinc-500">{preview.rawOnly ? "Hidden from MCP" : preview.useAi ? "AI" : "No analysis"}</span>}

              {mode === "raw" && spaces.length > 0 && (
                <select
                  value={effectiveRawSpaceId}
                  onChange={(e) => setSelectedRawSpaceId(e.target.value)}
                  className="rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] text-zinc-700 focus:outline-none"
                >
                  {spaces.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}

              {/* The line under the box changes a time that was read from the text. */}
              {!(home && detected) && <div className="inline-flex items-center gap-1 rounded-full border border-zinc-200/80 bg-white/80 px-2 py-0.5">
                <Bell
                  className={`h-3 w-3 ${
                    remindPreset ? "text-amber-600" : "text-zinc-400"
                  }`}
                />
                <select
                  aria-label="Reminder"
                  value={remindPreset}
                  onChange={(e) => {
                    const tomorrow = new Date();
                    tomorrow.setDate(tomorrow.getDate() + 1);
                    setPresetAt(e.target.value === "tomorrow" ? tomorrow.setHours(9, 0, 0, 0) : Date.now() + Number(e.target.value) * 60000);
                    setRemindPreset(
                      e.target.value as
                        | ""
                        | "off"
                        | "15"
                        | "60"
                        | "180"
                        | "tomorrow"
                        | "custom"
                    );
                  }}
                  title="Try every weekday at 9am, in half an hour, or Friday at noon"
                  className={`bg-transparent text-[11px] font-medium focus:outline-none cursor-pointer ${
                    remindPreset ? "text-amber-700" : "text-zinc-500"
                  }`}
                >
                  <option value="">Remind</option>
                  <option value="off">No reminder</option>
                  <option value="15">In 15m</option>
                  <option value="60">In 1h</option>
                  <option value="180">In 3h</option>
                  <option value="tomorrow">Tomorrow 09:00</option>
                  <option value="custom">Custom...</option>
                </select>
              </div>}

              {remindPreset === "custom" && (
                <input
                  type="datetime-local"
                  value={customRemindValue}
                  onChange={(e) => setCustomRemindValue(e.target.value)}
                  className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] text-amber-900 focus:border-amber-500 focus:outline-none"
                />
              )}

              {text.length > 399 && <span>{text.length}/{MAX_CHARS}</span>}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={voiceDisabled || !!retryVoice}
                onClick={startRecording}
                title={voiceDisabled?"Voice requires API mode":"Voice Note (Max 45s)"}
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-600 transition hover:bg-zinc-200/70 hover:text-blue-600"
              >
                <Mic className="h-[18px] w-[18px]" />
              </button>

              <button
                type="button"
                onClick={() => void submitNote()}
                disabled={!text.trim() || submittingText}
                title="Send" aria-label="Save note"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-white transition hover:bg-blue-700 disabled:bg-zinc-300 disabled:text-zinc-500"
              >
                {submittingText ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  home ? "Save" + (planned ? " for " + clockTime(planned) : "") : <ArrowUp className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
  if (!home) return bar;
  return <div className="jot">
    <Clock now={now} at={planned}/>
    {bar}
    <div className="reading">
      {now > 0 && <strong data-set={planned ? "" : undefined}>{clockTime(planned ?? now)}</strong>}
      <span aria-live="polite">{planned ? whenLine(planned,now,detected?.repeat?.label)
        : now > 0 && new Date(now).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long"})}</span>
      {changeTime}
      {!planned && !text && hint && <button className="underline" type="button" onClick={()=>{
        setText("Call Mum tomorrow at 8pm");setReference(Date.now());setFlip(false);inputRef.current?.focus();
      }}>Try “Call Mum tomorrow at 8pm”</button>}
    </div>
  </div>;
}
