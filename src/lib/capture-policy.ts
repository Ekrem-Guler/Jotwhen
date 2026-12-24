export type CaptureMode = "auto" | "raw" | "ai";

export function parseCapture(input: string, mode: unknown, commands = true) {
  const command = commands ? input.trim().match(/^\/(task|raw|ai)\s+/i) : null;
  const action = command?.[1].toLowerCase();
  const text = input.trim().slice(command?.[0].length ?? 0).trim();
  const choice = action === "task" ? "raw" : action ?? mode;
  return { text, task: action === "task", mode: choice === "raw" || choice === "ai" ? choice : "auto" };
}

export function capturePolicy(capture: ReturnType<typeof parseCapture>, reminder: number | null, space?: string, asked = false) {
  const { text, task, mode } = capture;
  const short = text.split(/\s+/).length <= 8;
  const action = /^(todo|task|görev)\s*:|^(call|buy|pay|send|remind me)\s+|(?:^|\s)(ara|al|öde|bitir|gönder|yap|oku|yaz|iç|hazırla|git|topla|düzenle|unutma|hatırlat|kontrol et|randevu al|call|buy|pay|send|remind me)[.!?]*$/iu.test(text);
  const isTask = task || space === "tasks" || reminder !== null || asked || action;
  const useAi = mode === "ai" || (mode === "auto" && !short && !isTask);
  return {
    useAi,
    spaceId: task ? "tasks" : space || (isTask ? "tasks" : /^https?:\/\//i.test(text) ? "resources" : "ideas"),
    rawOnly: mode === "raw",
  };
}
