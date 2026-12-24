import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import { aiUsage, notes, projects, reviews, spaces, sprints, trash } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { nextOccurrence, type RepeatRule } from "@/lib/recurrence";

const id = z.string().trim().min(1).max(256);
const str = z.string(), num = z.int(), bool = z.boolean();
const time = num.min(0).max(8640000000000000);
const common = { id, createdAt: time };
const owned = { ...common, userId: z.literal("owner") };
const named = { ...owned, name: str, description: str, position: num };
const usage = { usedByok: bool, inputTokens: num.nonnegative(), outputTokens: num.nonnegative(),
  costUsd: z.number().nonnegative().max(1000000) };
const optionalText = str.nullish();
const metadata = z.object({
  mergedFrom:z.array(id).max(40),
  tags: z.array(str), subtasks: z.array(z.object({id, text:str, done:bool})),
  categoryTag: optionalText, officialUrl: optionalText, pricingHint: optionalText,
  projectUseCase: optionalText, nextStep: optionalText, errorMessage: optionalText,
  dueDate: optionalText, priority: optionalText, reviewState: str,
  isCompleted: bool, rawOnly: bool, hideFromMcp: bool, reviewAfter: time, manualReminder: bool, manualSpace: bool, needsTime: bool,
  showRawOnly: bool, promotedToSpace: bool,
  repeat: z.object({
    label: str, zone: id, step: num.positive(), anchor: id, clock: str,
    intervalMs: num.positive().optional(), unit: z.enum(["day","week","month","year"]).optional(),
    days: z.array(num.min(1).max(7)).max(7).optional(), clocks: z.array(str).max(96).optional(), dates: z.array(time).min(1).max(31).optional(),
    window: z.tuple([num,num]).optional(), remaining: num.optional(), until: time.optional(),
    resumeAt: time.optional(), lastDone: time.optional(), lastSent: time.optional(), ordinal: num.optional(), monthDay: num.optional(),
  }),
}).partial();
const backup = z.object({
  version: z.union([z.literal(1),z.literal(2)]), exportedAt: z.iso.datetime(),
  projects: z.array(z.object({...named, color: str, isDefault: bool})),
  spaces: z.array(z.object({...named, icon: str, isSystem: bool, kind: z.enum(["tasks","ideas","resources","custom"])})),
  legacySprints: z.array(z.object({...owned, projectId:id, name:str, goal:str, startsAt:time,
    endsAt:time, completedAt:time.nullable(), status:z.enum(["active","completed"])})).default([]),
  notes: z.array(z.object({...owned, ...usage, projectId:id, spaceId:id, parentId:id.nullable(),
    inputType:z.enum(["text","voice"]), rawText:str, title:str, summary:str, metadataJson:str,
    status:z.enum(["processing","completed","error"]), suggestedSpace:str.nullable(), providerUsed:str,
    remindAt:time.nullable(), remindedAt:time.nullable(), updatedAt:time, sprintId:id.nullable(),
    boardStage:z.enum(["backlog","todo","in_progress","done"])})),
  savedReviews: z.array(z.object({...common, projectId:id, question:str, sourceIds:z.array(id), text:str})).default([]),
  usageHistory: z.array(z.object({...common,...usage, model:str,
    kind:z.enum(["Analysis","Reanalysis","Review","Question","Transcription","Voice note","Legacy"])})).optional(),
});

// Fixed dates can end on the scheduled one, so there may be no next date.
function validRepeat(rule: RepeatRule, scheduled: number) {
  if (!rule.dates) return Number.isFinite(nextOccurrence(rule, scheduled));
  new Intl.DateTimeFormat("en", { timeZone: rule.zone });
  return rule.dates.every((at, i, all) => !i || at > all[i - 1]);
}

export async function POST(request: Request) {
  if (!await isAuthenticated(request)) return new Response(null, { status: 401 });
  const invalid = () => Response.json({error:"Invalid or incomplete ZeroNote backup."},{status:400});
  const parsed = backup.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalid();
  const b = parsed.data;
  if (b.version === 2 && !b.usageHistory) return invalid();
  for (const rows of [b.projects,b.spaces,b.notes,b.legacySprints,b.savedReviews,b.usageHistory ?? []])
    if (new Set(rows.map(r => r.id)).size !== rows.length) return invalid();
  const projectIds = new Set(b.projects.map(p => p.id));
  const spaceIds = new Set(b.spaces.map(s => s.id));
  const parents = new Map(b.notes.map(n => [n.id,n]));
  // A project or space can disappear while a note is being saved. Move those
  // records to the defaults, as Trash does, instead of refusing the backup.
  for (const row of [...b.notes, ...b.savedReviews])
    if (!projectIds.has(row.projectId)) row.projectId = "default";
  for (const n of b.notes) if (!spaceIds.has(n.spaceId)) n.spaceId = "ideas";
  try {
    for (const n of b.notes) {
      const meta = metadata.parse(JSON.parse(n.metadataJson));
      if (meta.repeat && !validRepeat(meta.repeat, n.remindAt ?? Date.now())) return invalid();
      if (n.parentId && parents.get(n.parentId)?.projectId !== n.projectId) n.parentId = null;
      if (n.status === "processing") {
        n.status = "error";
        n.summary = "Analysis interrupted. Re-analyze to retry.";
      }
    }
  } catch { return invalid(); }

  const db = await ensureDbReady();
  const counts = await db.transaction(async tx => {
    // Keep statements below SQLite's bind limit even for large archives.
    async function insert<T>(rows:T[], write:(part:T[])=>Promise<{id:string}[]>) {
      const added = new Set<string>();
      for (let i=0;i<rows.length;i+=32)
        for (const row of await write(rows.slice(i,i+32))) added.add(row.id);
      return added;
    }
    const p = await insert(b.projects, rows => tx.insert(projects).values(rows).onConflictDoNothing().returning({id:projects.id}));
    const s = await insert(b.spaces, rows => tx.insert(spaces).values(rows).onConflictDoNothing().returning({id:spaces.id}));
    await insert(b.legacySprints, rows => tx.insert(sprints).values(rows).onConflictDoNothing().returning({id:sprints.id}));
    const added = await insert(b.notes, rows => tx.insert(notes).values(rows).onConflictDoNothing().returning({id:notes.id}));
    // Preserve deleted versions under independent Trash keys so the imported
    // record can later be deleted again without a primary-key collision.
    for (const entry of await tx.select({id:trash.id}).from(trash)) {
      if (added.has(entry.id) || p.has(entry.id))
        await tx.update(trash).set({id:crypto.randomUUID()}).where(eq(trash.id,entry.id));
    }
    const saved = await insert(b.savedReviews, rows => tx.insert(reviews).values(rows).onConflictDoNothing().returning({id:reviews.id}));
    const events = b.usageHistory ?? b.notes.filter(n => added.has(n.id) &&
      !["raw-only","local-fallback","pending"].includes(n.providerUsed)).map(n => ({
        id:"legacy:"+n.id, kind:"Legacy", model:n.providerUsed, usedByok:n.usedByok,
        createdAt:n.createdAt, costUsd:n.costUsd, inputTokens:n.inputTokens, outputTokens:n.outputTokens,
      }));
    const history = await insert(events, rows => tx.insert(aiUsage).values(rows).onConflictDoNothing().returning({id:aiUsage.id}));
    return { projects:p.size, spaces:s.size, notes:added.size, skipped:b.notes.length-added.size,
      reviews:saved.size, usage:history.size };
  });
  return Response.json(counts);
}
