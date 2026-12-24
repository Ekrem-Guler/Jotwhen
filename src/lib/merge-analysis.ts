import type { NoteMetadata, NoteRow } from "@/db/schema";

export function mergeAnalysis(current: NoteRow, analysis: Partial<NoteRow>, reprocess: boolean) {
  let user: NoteMetadata = {};
  try {
    user = JSON.parse(current.metadataJson) ?? {};
  } catch {
    // Legacy rows can contain malformed metadata.
  }
  const model: NoteMetadata = JSON.parse(analysis.metadataJson ?? "{}");
  const fallback = analysis.status === "error" || analysis.providerUsed === "local-fallback";
  const merged = fallback ? { ...model, ...user } : { ...model };
  for (const key of ["isCompleted", "showRawOnly", "promotedToSpace", "manualSpace", "manualReminder"] as const) {
    if (user[key] !== undefined) merged[key] = user[key];
  }
  if (user.mergedFrom) merged.mergedFrom = user.mergedFrom;
  if (user.repeat) merged.repeat = user.repeat;
  if (user.needsTime && !(current.remindAt ?? analysis.remindAt)) merged.needsTime = true;
  else delete merged.needsTime;
  if (user.reviewState) merged.reviewState = user.reviewState;
  if (user.reviewAfter) merged.reviewAfter = user.reviewAfter;
  if (user.hideFromMcp !== undefined) merged.hideFromMcp = user.hideFromMcp;
  merged.rawOnly = user.rawOnly ?? (current.providerUsed === "raw-only");
  // A checklist with existing IDs is user state, even when every box is unchecked.
  if (user.subtasks?.length) merged.subtasks = user.subtasks;
  return {
    ...analysis,
    metadataJson: JSON.stringify(merged),
    spaceId: user.manualSpace || reprocess ? current.spaceId : analysis.spaceId,
    remindAt: user.manualReminder || reprocess ? current.remindAt : current.remindAt ?? analysis.remindAt,
    updatedAt: Math.max(Date.now(), current.updatedAt + 1),
  };
}
