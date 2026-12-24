import assert from "node:assert/strict";
import test from "node:test";
import { clockTime, gapBefore, timeWords, whenLine } from "../src/lib/when";

const now = new Date(2026, 11, 25, 2, 0).getTime();
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const lit = (text: string) => timeWords(text, now).map(([a, b]) => text.slice(a, b));

test("the words that carry the time are marked", () => {
  assert.deepEqual(lit("Pick up the bike on Sunday at 4pm"), ["Sunday at 4pm"]);
  assert.deepEqual(lit("call Mum tomorrow at 9"), ["tomorrow at 9"]);
  assert.deepEqual(lit("sınav için yarın sabah 9"), ["yarın sabah 9"]);
  assert.deepEqual(lit("yarın annemi akşam 8'de ara"), ["yarın", "akşam 8'de"]);
});

test("nothing is marked without a time", () => {
  assert.deepEqual(lit("Read 3 books about sundials"), []);
  assert.deepEqual(lit(""), []);
});

test("a longer wait leaves a wider gap, up to a limit", () => {
  const gaps = [1, 24, 24 * 7, 24 * 365].map(h => gapBefore(now, now + h * 3600000));
  assert.deepEqual(gaps, [...gaps].sort((a, b) => a - b));
  assert.equal(gapBefore(now, now), 6);
  assert.ok(gaps[3] <= 60);
});

test("the line under a note says the day and the wait", () => {
  assert.equal(clockTime(at(25, 9)), "09:00");
  assert.match(whenLine(at(25, 9), now), /^Today · in 7 h/);
  assert.equal(whenLine(at(26, 9), now), "Tomorrow");
  assert.match(whenLine(at(27, 16), now), /27 Dec · in 2 days$/);
});
