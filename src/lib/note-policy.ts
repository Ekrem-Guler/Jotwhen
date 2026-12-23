import type { ClientNote } from "./serializers";

type PolicyNote = Pick<ClientNote, "metadata" | "providerUsed">;

// Legacy versions had only a provider label. An explicit Auto flag wins.
export function isRawOnly(note:PolicyNote) {
  return note.metadata.rawOnly ?? (note.providerUsed === "raw-only");
}

export function hiddenFromMcp(note:PolicyNote) {
  return isRawOnly(note) || note.metadata.hideFromMcp === true;
}

export function reviewState(note:PolicyNote, now:number) {
  const { reviewState:state, reviewAfter } = note.metadata;
  if (state === "later" && reviewAfter && reviewAfter <= now) return "new";
  return state ?? "new";
}
