import test from "node:test";
import assert from "node:assert/strict";
import { parseReminder, switchPeriod } from "../src/lib/reminder-parser";
import { parseReminderAnswer, reminderQuestion } from "../src/lib/reminder-question";

// Friday, noon in Istanbul. Several times are joined with " + ".
const zone = "Europe/Istanbul";
const now = Date.parse("2026-12-25T12:00:00+03:00");
const stamp = (at: number) => {
  const [year, month, day, clock] = new Date(at + 3*3600000).toISOString().split(/[-T]/);
  assert.equal(year, month === "12" ? "2026" : "2027");
  return `${day}.${month} ${clock.slice(0,5)}`;
};
const times = (text: string) => {
  const found = parseReminder(text,now,zone);
  return found && (found.repeat?.dates ?? [found.at]).map(stamp).join(" + ");
};

const cases = [
  ["24 şubatta ve 25 şubatta sınav başvurusu için beni uyar. saat olarak 8 civarı olsun","24.02 08:00 + 25.02 08:00"],
  ["24 ve 25 şubatta saat 8'de başvuru hatırlat","24.02 08:00 + 25.02 08:00"],
  ["24, 25 ve 26 Şubat 9'da kurs","24.02 09:00 + 25.02 09:00 + 26.02 09:00"],
  ["remind me on Feb 24 and Feb 25 at 8am","24.02 08:00 + 25.02 08:00"],
  ["Feb 24 and 25 at 8am exam","24.02 08:00 + 25.02 08:00"],
  ["yarın ve pazartesi 9'da ilaç al","26.12 09:00 + 28.12 09:00"],
  ["salı ve perşembe 10'da ders hatırlat","29.12 10:00 + 31.12 10:00"],
  ["tomorrow and Monday at 9 call the bank","26.12 09:00 + 28.12 09:00"],
  ["yarın 9'da ve 17'de ilaç iç","26.12 09:00 + 26.12 17:00"],
  ["yarın 9'da ve pazartesi 14'te toplantı","26.12 09:00 + 28.12 14:00"],
  ["23 41 ders çalışmalıyım hatırlat","25.12 23:41"],
  ["bana 18 30 spor hatırlat","25.12 18:30"],
  ["hatırlat 21 15 dizi","25.12 21:15"],
  ["yarın 8 gibi beni uyar","26.12 08:00"],
  ["yarın akşam 8 gibi ara","26.12 20:00"],
  ["yarın saat 10 civarında kargo","26.12 10:00"],
  ["akşam 9 sularında çöpü at","25.12 21:00"],
  ["hafta sonu evi temizle","26.12 09:00"],
  ["hafta sonu 11'de kahvaltı","26.12 11:00"],
  ["yılbaşında ailemi ara","01.01 09:00"],
  ["yılbaşı akşamı 8'de yemek","31.12 20:00"],
  ["remind me on new year's eve at 8pm","31.12 20:00"],
  ["9'a çeyrek kala çık yarın","26.12 08:45"],
  ["akşam 8'e 10 kala çık","25.12 19:50"],
  ["yarın dokuzu çeyrek geçe servis","26.12 09:15"],
  ["yarın 9'u 20 geçe tren","26.12 09:20"],
  ["saat 7 buçuk maç","26.12 07:30"],
  ["end of the week send report","25.12 17:00"],
  ["ay sonunda faturaları öde","31.12 09:00"],
  ["pay invoices at the end of the month","31.12 09:00"],
  ["her ay sonunda yedek al","31.12 09:00"],
  ["15.02.2027 saat 10'da dişçi","15.02 10:00"],
  ["15.02 tarihinde saat 10'da dişçi","15.02 10:00"],
  ["15/02 saat 10 dişçi","15.02 10:00"],
  ["2027-02-15 10:00 dentist","15.02 10:00"],
  ["cuma günü saat 3'te görüşme","25.12 15:00"],
  ["öbür gün 10'da kargo","27.12 10:00"],
  ["önümüzdeki salı 14:00 dişçi","29.12 14:00"],
  ["gelecek ay ayın 5'inde vergi","05.01 09:00"],
  ["2 gün sonra akşam 7'de maç","27.12 19:00"],
  ["1 ay sonra diş kontrolü","25.01 12:00"],
  ["45 dakika sonra ara","25.12 12:45"],
  ["10 dakikaya çık","25.12 12:10"],
  ["bir saate geliyorum hatırlat","25.12 13:00"],
  ["öğle arasında bankayı ara yarın","26.12 12:00"],
  ["sabah 9'da ilaç","26.12 09:00"],
  ["her sabah 8'de ilaç","26.12 08:00"],
  ["her pazartesi ve çarşamba 19:00 spor","28.12 19:00"],
  ["haftada bir çiçekleri sula","01.01 12:00"],
  ["iki günde bir vitamin","27.12 12:00"],
  ["gece yarısı yedekle","26.12 00:00"],
  ["yarın öğleden sonra 3'te toplantı","26.12 15:00"],
  ["cuma 4'te ve pazartesi 11'de görüşme","25.12 16:00 + 28.12 11:00"],
  ["yarın 9 ve 17'de ilaç","26.12 09:00 + 26.12 17:00"],
  ["tomorrow at 9am and 5pm take pills","26.12 09:00 + 26.12 17:00"],
  ["9 ve 10 mart 14:30 sınav hatırlat","09.03 14:30 + 10.03 14:30"],
  ["bu akşam ve yarın akşam ilaç","25.12 18:00 + 26.12 18:00"],
  ["24-26 şubat kamp","24.02 09:00"],
  ["13'e 10 kala çık","25.12 12:50"],
  ["saat 3 buçukta görüşme","25.12 15:30"],
  ["gece 3'te yedek","26.12 03:00"],
  ["saat 03:00 bakım","26.12 03:00"],
  ["sabah 5'te kalk","26.12 05:00"],
  ["her gün 5'te uyan","26.12 05:00"],
  ["gelecek hafta sonu gezi","02.01 09:00"],
];
for (const [text, expected] of cases) test(text, () => assert.equal(times(text), expected));

test("everyday sentences stay without a reminder", () => {
  for (const text of [
    "bu bana uyar",
    "10 civarı kişi geldi",
    "hafta sonu çok güzeldi",
    "hafta sonu planı",
    "yılbaşı hediyeleri al",
    "iPhone 8 gibi telefon",
    "sayfa 23 41 arası oku",
    "3 ve 5 şubelerini karşılaştır",
    "Ali 24 ve 25 yaşında",
    "%23 41 kişi",
    "Python 3.12 kur",
    "sürüm 2.10 çıktı",
    "2 elma ve 3 armut al",
    "sınav başvurusu için beni uyar",
    "remind me about the application",
    "hafta sonu ne yapsak",
    "hafta sonu sinemaya gittik",
    "salı ve perşembe derslerim var",
    "yılbaşı tatili 1 hafta",
    "end of week summary",
    "the end of the world",
    "10.0.0.1 sunucusu",
    "Python 3.10.2 sürümü",
    "maç 3-1 bitti",
    "günde bir elma",
  ]) assert.equal(times(text), null, text);
});

test("several days keep one rule that ends with the last day", () => {
  const found = parseReminder("24 ve 25 şubatta saat 8'de başvuru hatırlat",now,zone)!;
  assert.equal(found.repeat?.label, "Feb 24, Feb 25");
  assert.equal(found.at, found.repeat?.dates?.[0]);
  const evening = switchPeriod(found,now,zone)!;
  assert.deepEqual(evening.repeat?.dates?.map(stamp), ["24.02 20:00","25.02 20:00"]);
  assert.equal(parseReminder("yarın 9'da ve pazartesi 14'te toplantı",now,zone)!.repeat?.label, "Dec 26 09:00, Dec 28 14:00");
  assert.equal(parseReminder("Monday and Wednesday at 10 gym",now,zone)!.repeat?.unit, "week");
});

test("only a request without a time is asked about, in its own language", () => {
  for (const text of ["sınav başvurusu için beni uyar","bunu bana hatırlat","hatırlatıcı kur"])
    assert.equal(reminderQuestion(text,now,zone)?.question, "Ne zaman hatırlatayım?", text);
  assert.equal(reminderQuestion("remind me about the exam",now,zone)?.question, "When should I remind you?");
  for (const text of ["bu renk bana uyar","bana hatırlattı","hatırlatma istemiyorum","süt al",
    "this song reminds me of summer","remind me of my childhood","don't remind me"])
    assert.equal(reminderQuestion(text,now,zone), null, text);
  const { choices } = reminderQuestion("beni uyar",now,zone)!;
  assert.deepEqual(choices.map(c => c.set), [{remindInMinutes:60},
    {remindAt:Date.parse("2026-12-25T20:00+03:00")},{remindAt:Date.parse("2026-12-26T09:00+03:00")},{remindAt:null}]);
  assert.equal(reminderQuestion("beni uyar",now+9*3600000,zone)?.choices.length, 3);
});

test("short answers set the time", () => {
  for (const [answer, expected] of [["8","26.12 08:00"],["yarın 10","26.12 10:00"],["20 dk","25.12 12:20"],
    ["tomorrow 9","26.12 09:00"],["2 hours","25.12 14:00"],["pazartesi","28.12 09:00"]])
    assert.equal(stamp(parseReminderAnswer(answer,now,zone)!.at), expected, answer);
  assert.equal(parseReminderAnswer("süt",now,zone), null);
});
