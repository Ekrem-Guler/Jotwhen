import test from "node:test";
import assert from "node:assert/strict";
import { parseReminder } from "../src/lib/reminder-parser";

// Thursday, 10:00 in Istanbul.
const now = Date.parse("2026-12-24T10:00:00+03:00");
const parse = (text: string) => parseReminder(text, now, "Europe/Istanbul");

const cases = [
  // Spelled-out numbers
  ["on beş dakika sonra ara","2026-12-24T10:15"],
  ["onbeş dakika sonra ara","2026-12-24T10:15"],
  ["yirmi dakika sonra ara","2026-12-24T10:20"],
  ["kırk beş dakikaya çık","2026-12-24T10:45"],
  ["bir saat sonra","2026-12-24T11:00"],
  ["yarım saate ara","2026-12-24T10:30"],
  ["iki buçuk saat sonra","2026-12-24T12:30"],
  ["1.5 saat sonra","2026-12-24T11:30"],
  ["1 saat 15 dakika sonra","2026-12-24T11:15"],
  ["saat on birde toplantı","2026-12-24T11:00"],
  ["yarın onda toplantı","2026-12-25T10:00"],
  // Parts of the day
  ["akşam 8'de annemi ara","2026-12-24T20:00"],
  ["akşam saat 8'de annemi ara","2026-12-24T20:00"],
  ["akşam saat sekizde annemi ara","2026-12-24T20:00"],
  ["akşam sekiz buçukta film","2026-12-24T20:30"],
  ["yarın akşam saat 8'de toplantı","2026-12-25T20:00"],
  ["cuma akşamı 7'de yemek","2026-12-25T19:00"],
  ["bu akşam 9'da maç","2026-12-24T21:00"],
  ["bu akşam annemi ara","2026-12-24T18:00"],
  ["gece 11'de ilacı al","2026-12-24T23:00"],
  ["gece 11de","2026-12-24T23:00"],
  ["gece 12'de","2026-12-25T00:00"],
  ["gece 2'de sunucuyu kontrol et","2026-12-25T02:00"],
  ["öğleden sonra 3'te ara","2026-12-24T15:00"],
  ["öğlen 1'de yemek","2026-12-24T13:00"],
  ["yarın sabah 9'da","2026-12-25T09:00"],
  ["yarın öğlen","2026-12-25T12:00"],
  ["15.30'da toplantı","2026-12-24T15:30"],
  // Calendar dates
  ["25 aralık'ta alışveriş","2026-12-25T09:00"],
  ["5 ocak'ta doktor","2027-01-05T09:00"],
  ["5 Ocak 2027 saat 14:30'da doktor","2027-01-05T14:30"],
  ["5 ocak salı 10'da doktor","2027-01-05T10:00"],
  ["haftaya cuma toplantı","2027-01-01T09:00"],
  ["haftaya salı 10'da","2026-12-29T10:00"],
  ["cuma günü 14:00'te","2026-12-25T14:00"],
  ["önümüzdeki pazartesi","2026-12-28T09:00"],
  // Yesterday's time is not the reminder
  ["dün akşam 8'de konuştuk, yarın 10'da ara","2026-12-25T10:00"],
  // The verb "sat" must not hide a real time
  ["arabayı sat akşam 8'de","2026-12-24T20:00"],
  ["yarın eski telefonu sat","2026-12-25T09:00"],
] as const;
for (const [text, expected] of cases) test(text, () => {
  assert.equal(parse(text)?.at, Date.parse(expected+"+03:00"));
});

test("Turkish verbs, versions, labels and fractions are not reminders", () => {
  for (const text of ["arabayı sat","eski telefonu sat","raporu sun","projeyi hocaya sun",
    "temizle, sat","enjoy the sun","I sat there","look at 3 competitors","sürüm 3.5'te hata var",
    "iPhone 15'te kamera sorunu","bölüm 4'te anlatılan fikir","kullanıcıların 5'te 3'ü mobil",
    "10'da biri geri döndü","dönüşüm %5'te kaldı","kitap onda kaldı","ikide bir çöküyor","dün gece 11'de uyudum","2 de olur"])
    assert.equal(parse(text), null, text);
});

test("English weekend abbreviations still work next to a schedule", () => {
  for (const [text, expected] of [
    ["dentist on sat","2026-12-26T09:00"], ["call Sam sat at 5pm","2026-12-26T17:00"],
    ["brunch sun 11am","2026-12-27T11:00"], ["next sun","2027-01-03T09:00"],
    ["dentist sat 15:30","2026-12-26T15:30"], ["Tuesday January 5 at 10am","2027-01-05T10:00"],
    ["next week sat","2027-01-02T09:00"], ["remind me sat","2026-12-26T09:00"],
  ]) assert.equal(parse(text)?.at, Date.parse(expected+"+03:00"), text);
  assert.deepEqual(parse("every sat and sun at 10am")?.repeat?.days, [6,7]);
  assert.deepEqual(parse("every fri, sat, sun at 10am")?.repeat?.days, [5,6,7]);
});

test("Turkish repeats keep their interval and evening hour", () => {
  const fortnight = parse("iki haftada bir pazartesi")!;
  assert.equal(fortnight.at, Date.parse("2026-12-28T09:00+03:00"));
  assert.equal(fortnight.repeat?.unit, "week");
  assert.equal(fortnight.repeat?.step, 2);
  const evening = parse("her akşam saat 8'de ilaç")!;
  assert.equal(evening.at, Date.parse("2026-12-24T20:00+03:00"));
  assert.equal(evening.repeat?.unit, "day");
  assert.equal(parse("hafta içi her sabah 8'de")?.at, Date.parse("2026-12-25T08:00+03:00"));
  assert.equal(parse("her yıl 5 ocak'ta")?.at, Date.parse("2027-01-05T09:00+03:00"));
});
