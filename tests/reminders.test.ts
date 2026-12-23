import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseReminder } from "../src/lib/reminder-parser";
import { advance, nextOccurrence } from "../src/lib/recurrence";

const now = Date.parse("2026-12-16T12:00:00Z");
const parse = (text: string, time=now, zone="UTC") => parseReminder(text, time, zone);
const cases = [
  ["in half an hour","2026-12-16T12:30"],
  ["in 1h 30m","2026-12-16T13:30"],
  ["in twenty five minutes","2026-12-16T12:25"],
  ["30 seconds from now","2026-12-16T12:00:30"],
  ["in 2 business days","2026-12-18T09:00"],
  ["in one and a half hours","2026-12-16T13:30"],
  ["tomorrow at 12:01 AM PT","2026-12-17T08:01"],
  ["day after tomorrow","2026-12-18T09:00"],
  ["Friday at noon","2026-12-18T12:00"],
  ["next Monday at 3:15pm ET","2026-12-21T20:15"],
  ["tomorrow morning","2026-12-17T09:00"],
  ["tonight at 8","2026-12-16T20:00"],
  ["at quarter to 4pm","2026-12-16T15:45"],
  ["2027-01-20 at 9am","2027-01-20T09:00"],
  ["Jan 5 at 4pm","2027-01-05T16:00"],
  ["every other Monday at 10","2026-12-21T10:00"],
  ["every weekday at 8am","2026-12-17T08:00"],
  ["every weekend at 11am","2026-12-19T11:00"],
  ["every 2 hours between 9am and 5pm on weekdays","2026-12-16T13:00"],
  ["every Monday and Thursday at 9am","2026-12-17T09:00"],
  ["every day at 9am and 5pm","2026-12-16T17:00"],
  ["last Friday of every month at 5pm","2026-12-25T17:00"],
  ["every month on the first Monday at 9","2027-01-04T09:00"],
  ["every year on March 1 at 9am","2027-03-01T09:00"],
  ["yarım saat sonra","2026-12-16T12:30"],
  ["bir buçuk saat sonra","2026-12-16T13:30"],
  ["her pazartesi saat 9","2026-12-21T09:00"],
  ["her akşam 7de","2026-12-16T19:00"],
  ["2 saatte bir","2026-12-16T14:00"],
  ["yarın hatırlat","2026-12-17T09:00"],
];
for (const [text, expected] of cases) test(text, () => {
  assert.equal(parse(text)?.at, Date.parse(expected+"Z"));
});

test("no reminders for metrics, links, invalid clocks or past dates", () => {
  for (const s of ["daily active users", "weekly revenue report", "at 25:00", "2025-12-15 at noon",
    "https://example.com/2027-10-30", "don't remind me tomorrow", "conversion at 5%", "v2.30 release"])
    assert.equal(parse(s), null, s);
});

test("calendar vs elapsed time, DST, weekend, monthly anchor and limits", () => {
  const fri = Date.parse("2027-03-12T15:00:00Z");
  const weekday = parse("every weekday at 9am",fri,"America/New_York")!;
  assert.equal(weekday.at, Date.parse("2027-03-15T13:00Z"));
  assert.equal(nextOccurrence(weekday.repeat!,Date.parse("2027-11-06T15:00Z")), Date.parse("2027-11-08T14:00Z"));
  const gap = parse("every day at 2:30am", Date.parse("2027-03-13T16:00Z"), "America/New_York")!;
  assert.equal(gap.at,Date.parse("2027-03-14T07:30Z"));
  assert.equal(nextOccurrence(gap.repeat!,gap.at),Date.parse("2027-03-15T06:30Z"));
  const monthly = parse("every month on the 31st at 9am")!.repeat!;
  const feb = nextOccurrence(monthly,Date.parse("2027-02-01T12:00Z"));
  assert.equal(feb,Date.parse("2027-02-28T09:00Z"));
  assert.equal(nextOccurrence(monthly,feb),Date.parse("2027-03-31T09:00Z"));
  const interval = parse("every 15 minutes for 2 times")!;
  assert.equal(advance(interval.repeat!,interval.at),now+1800000);
  assert.equal(advance(interval.repeat!,now+1800000),null);
  const limited = parse("every day at 9am until December 17")!;
  assert.equal(advance(limited.repeat!,limited.at),null);
});

test("repeat delivery, completion, replay and stop", async t => {
  process.env.DATABASE_URL = "file:" + join(mkdtempSync(join(tmpdir(),"zero-repeat-")), "local.db");
  process.env.APP_PASSWORD = "";
  const notes = await import("../src/app/api/notes/route");
  const detail = await import("../src/app/api/notes/[id]/route");
  const due = await import("../src/app/api/reminders/due/route");
  const tasks = await import("../src/app/api/tasks/route");
  const { getDbClient } = await import("../src/db/index");
  const post = (body: object) => new Request("http://localhost/", {method:"POST",body:JSON.stringify(body)});
  const {note} = await (await notes.POST(post({text:"Check the launch every 15 minutes",timeZone:"America/New_York"}))).json();
  assert.equal(note.providerUsed,"raw-only");
  assert.equal(note.metadata.repeat.zone,"America/New_York");
  const client = getDbClient();
  t.after(() => client.close());
  const read = async () => (await client.execute({sql:"select * from notes where id=?", args:[note.id]})).rows[0];
  const stale = Date.now()-3600000;
  await client.execute({sql:"update notes set remind_at=? where id=?",args:[stale,note.id]});
  const ack = () => due.POST(post({id:note.id,remindAt:stale}));
  await ack();
  const future = Number((await read()).remind_at);
  assert.ok(future > Date.now());
  await ack();
  assert.equal((await read()).remind_at, future);
  for (let i=0;i<2;i++) assert.equal((await tasks.POST(post({id:note.id,remindAt:stale}))).status,200);
  assert.equal((await read()).remind_at, future);
  const ctx = {params:Promise.resolve({id:note.id})};
  await detail.PATCH(post({toggleCompleted:true,occurrence:future}),ctx);
  assert.equal((await read()).remind_at, future+900000);
  await detail.PATCH(post({remindAt:null}),ctx);
  assert.equal((await read()).remind_at, null);
  assert.equal(JSON.parse(String((await read()).metadata_json)).repeat,undefined);
  const off = await (await notes.POST(post({text:"every day at noon",disableReminder:true}))).json();
  assert.equal(off.note.remindAt,null);
});
