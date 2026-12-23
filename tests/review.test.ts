import test from "node:test";
import assert from "node:assert/strict";
import { matches, relatedNotes } from "../src/lib/review";
import type { ClientNote } from "../src/lib/serializers";
import { parseNaturalReminderMs } from "../src/lib/reminder-parser";

const note = (id: string, title: string, tags: string[] = [], projectId = "default") =>
  ({ id, title, rawText: title, summary: "", metadata: { tags }, projectId } as ClientNote);

test("related notes respect project boundaries and exclude self", () => {
  const n = note("a","İstanbul kartı");
  const same = note("b","Istanbul tatili");
  assert.deepEqual(relatedNotes(n, [n,same,note("c","istanbul",[],"another")]), [same]);
});

test("search handles Turkish accents, tags, multiple words and old notes", () => {
  const archive = Array.from({ length: 410 }, (_, i) => note(String(i), "diğer"));
  archive.push(note("old","İş planı",["bütçe"]));
  assert.equal(archive.filter(n => matches(n, "butce PLANİ"))[0]?.id, "old");
});

test("Turkish and English reminders", () => {
  const now = new Date(2026, 11, 16, 10).getTime();
  assert.equal(parseNaturalReminderMs("15 dk sonra", now), now + 900000);
  assert.equal(parseNaturalReminderMs("in 15 minutes", now), now + 900000);
  assert.equal(parseNaturalReminderMs("yarın 14:30", now), new Date(2026,11,17,14,30).getTime());
});
