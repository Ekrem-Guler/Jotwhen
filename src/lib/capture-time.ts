import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { notes, projects, spaces } from "@/db/schema";

export function captureTime(timestamp?:number) {
  const now = Date.now();
  return timestamp && Number.isSafeInteger(timestamp) && timestamp > 0 && timestamp <= now ? timestamp : now;
}

// A project, custom space or parent may disappear while a capture is offline.
export async function captureTarget(projectId:string, parentId:string|null, spaceId:string) {
  const db = await ensureDbReady();
  if (projectId !== "default" &&
    !(await db.select({id:projects.id}).from(projects).where(eq(projects.id,projectId))).length)
    projectId = "default";
  if (!["ideas","resources","tasks"].includes(spaceId) &&
    !(await db.select({id:spaces.id}).from(spaces).where(eq(spaces.id,spaceId))).length)
    spaceId = "ideas";
  if (parentId) {
    const [parent] = await db.select({projectId:notes.projectId}).from(notes).where(eq(notes.id,parentId));
    if (parent?.projectId !== projectId) parentId = null;
  }
  return {projectId,parentId,spaceId};
}
