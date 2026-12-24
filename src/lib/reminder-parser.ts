import { parse } from "chrono-node/en";
import { Temporal } from "@js-temporal/polyfill";
import { dateRule, localTime, nextOccurrence, type RepeatRule } from "./recurrence";

type Schedule = { at: number; repeat?: RepeatRule };
const weekdays = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];
const dayPattern = weekdays.join("|");
const months = "january february march april may june july august september october november december".split(" ");
const monthNames = months.map(m => m+"|"+m.slice(0,3)).join("|");
const numbers = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const tr: Record<string,string> = {
  pazartesi:"monday", sali:"tuesday", carsamba:"wednesday", persembe:"thursday",
  cuma:"friday", cumartesi:"saturday", pazar:"sunday",
  yarin:"tomorrow", bugun:"today", sabah:"morning", aksam:"evening", oglen:"noon",
  her:"every", gun:"day", hafta:"week", ay:"month", yil:"year", saat:"hour",
  saniye:"seconds", sn:"seconds", dk:"minutes", dakika:"minutes", hatirlat:"remind me",
  bir:"one", iki:"two", uc:"three", dort:"four", bes:"five", alti:"six", yedi:"seven",
  sekiz:"eight", dokuz:"nine", on:"ten",
};

const trNumbers: Record<string,number> = {
  bir:1, iki:2, uc:3, dort:4, bes:5, alti:6, yedi:7, sekiz:8, dokuz:9, on:10, yirmi:20, otuz:30, kirk:40, elli:50,
};
const trOnes = "bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz";
const trMonths = "ocak subat mart nisan mayis haziran temmuz agustos eylul ekim kasim aralik".split(" ");
const trDays = "pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar";
const trParts = "sabah|aksam|gece|ogleden sonra|oglen|ogleyin|ogle";
// "sürüm 4'te" and "sayfa 12'de" are places, not clock times.
const trLabels = "surum|versiyon|version|iphone|ipad|ios|android|windows|pixel|galaxy|playstation|python|node|next|react|" +
  "bolum|sayfa|madde|adim|asama|faz|phase|kat|oda|salon|sezon|seviye|level|sprint|hafta|unite|soru|tablo|sekil|peron|kapi|no|numara|model|v";
const trCue = /\b(?:hatirlat(?:ir misin|sana|in)?|beni uyar|uyar beni|bana haber ver)\b/;
// Last words that look like the past tense but are things to do.
const trPast = /(?:[dt][iu]|m[iu]s)(?:m|k|n|n[iu]z|l[ae]r)?[.!]*$/;
const trNouns = /\b(?:kahvalti|toplanti|parti|yedi|alti)[.!]*$/;
const trSum = (tens?: string, ones?: string) => (tens ? trNumbers[tens] : 0) + (ones ? trNumbers[ones] : 0);

// "sat" and "sun" are also English words and the Turkish verbs for "sell" and
// "present", so read them as weekdays only next to other scheduling words.
function weekendDay(word: string, day: string, index: number, s: string) {
  const before = s.slice(0,index);
  const after = s.slice(index+word.length);
  const scheduled = /\b(?:on|this|next|last|first|second|third|fourth|\d(?:st|nd|rd|th)|every|each|other|by|until|before|starting|week|remind me|notify me) $/.test(before)
    || /\b(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:days?)?(?:,? (?:(?:and|to|through|or) )?|\s?[-–&/]\s?)$/.test(before)
    || /^(?:,? (?:(?:and|to|through|or) )?|\s?[-–&/]\s?)(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\b/.test(after)
    || /^ (?:at (?:\d|noon|midnight)|\d{1,2}(?::\d\d)?\s?[ap]\.?m\b|(?:noon|morning|afternoon|evening|night)\b)/.test(after)
    || (/^ \d{1,2}:\d\d(?!'?[dt][ae]\b)/.test(after) && !/[iu] $/.test(before));
  return scheduled ? (day === "sat" ? "saturday" : "sunday") : word;
}

// Rewrite spelled-out numbers, dates and parts of the day while the Turkish
// word order is intact; the shared rules below then read plain clock times.
// "9'a çeyrek kala", "dokuzu on geçe". The case ending tells the two apart
// from "gece", which also means night once accents are removed.
function trRelativeClock(full: string, ten: string | undefined, hourText: string, minuteText: string, side: string) {
  const word = hourText.replace("dord","dort");
  const hour = /^\d/.test(word) ? +word : (ten ? 10 : 0) + trNumbers[word];
  const [tens,ones] = minuteText.split(" ");
  const minute = tens === "ceyrek" ? 15 : /^\d/.test(tens) ? +tens : trNumbers[tens] + (ones ? trNumbers[ones] : 0);
  if (hour > 23 || !(minute > 0 && minute < 60)) return full;
  const total = side === "kala" ? (hour === 1 ? 13 : hour || 24)*60 - minute : hour*60 + minute;
  return "saat "+Math.floor(total/60)+":"+String(total%60).padStart(2,"0");
}

function normalizeTurkish(s: string) {
  const cue = trCue.test(s);
  const minutes = "ceyrek|(?:on|yirmi) bes|bes|on|yirmi|\\d{1,2}";
  const hours = "(?:(on) )?(bir|iki|uc|dor[dt]|bes|alti|yedi|sekiz|dokuz|on|\\d{1,2})'?";
  const timed = cue || new RegExp("\\b(?:saat|yarin|bugun|"+trParts+"|"+trDays+"|"+trMonths.join("|")+")").test(s);
  s = s.replace(/\b(?:beni uyar|uyar beni|bana haber ver)\b/g,"hatirlat")
    .replace(new RegExp("\\b(?:saat )?"+hours+"y?[ae] ("+minutes+")(?: dakika| dk)? (kala)\\b","g"),trRelativeClock)
    .replace(new RegExp("\\b(?:saat )?"+hours+"y?[iu] ("+minutes+")(?: dakika| dk)? (gece)\\b","g"),trRelativeClock)
    .replace(/\bsaat olarak\b/g,"saat").replace(/\bogle(?:n)? arasi(?:nda)?\b/g,"oglen")
    .replace(/\byilbasi (?:gecesi|aksami)\b/g,"31 aralik aksam").replace(/\byilbasi(?:nda| gunu)\b/g,"1 ocak")
    // "24-26 şubat" starts on the 24th; "24, 25 ve 26 şubat" names each day.
    .replace(new RegExp("\\b(\\d{1,2}) ?[-–] ?\\d{1,2} ?(?=(?:"+trMonths.join("|")+"))","g"),"$1 ")
    .replace(new RegExp("(?<!\\bsaat )\\b((?:\\d{1,2} ?(?:,|ve|ile|&) ?)+)(\\d{1,2}) ?("+trMonths.join("|")+")","g"),
      (_,list,last,month) => list.match(/\d+/g).map((day: string) => day+" "+month+" ve ").join("")+last+" "+month)
    .replace(new RegExp("\\b(her )?((?:"+trDays+")(?:(?:, ?| ve | ile )(?:"+trDays+"))+)( gunleri)?\\b","g"),
      (_,every,list,days) => every || days ? "her "+list : list.replace(/, ?/g," ve "));
  if (timed) s = s.replace(new RegExp("(?<!\\b(?:"+trLabels+") )(?<![\\d.,:%])\\b(?:saat )?(\\d{1,2})(?:[.:](\\d{2}))?(?:'?y?[ae])? (?:civari(?:nda)?|sularinda|gibi|dogru)\\b(?! (?:kisi|insan|adet|tane|tl|lira|kullanici))","g"),
    (full,h,m) => +h > 23 ? full : "saat "+h+(m ? ":"+m : ""));
  if (timed) s = s.replace(new RegExp("(?<!\\b(?:"+trLabels+") )(?<![\\d.,:%])\\b(\\d{1,2}(?:[.:]\\d{2})?)(?= ve \\d{1,2}(?:[.:]\\d{2})?'?[dt][ae]\\b)","g"),"$1'de");
  // "hatırlat 23 41" is a time only next to a request or another time word.
  if (cue) s = s.replace(new RegExp("(^|\\b(?:saat|yarin|bugun|hatirlat|bana|"+trParts+"|"+trDays+") )(?:saat )?([01]\\d|2[0-3]) ([0-5]\\d)(?= (?!(?:dk|dakika|saat|gun|tl|lira|kisi|adet|tane|"+trMonths.join("|")+")\\b)|$)","g"),
    "$1saat $2:$3");
  return s
    .replace(new RegExp("\\b(?:(on|yirmi|otuz|kirk|elli) ?)?("+trOnes+")?(?= (?:bucuk|dk|sn|dakika|saniye|saat|gun|hafta|ay|yil))","g"),
      (full,tens,ones) => tens || ones ? String(trSum(tens,ones)) : full)
    .replace(/\b(?:(on|yirmi) ?)?(iki|uc|dort|bes|alti|yedi|sekiz|dokuz)(?:de|da|te|ta)\b(?! bir\b)/g,
      (full,tens,ones) => trSum(tens,ones) < 24 ? trSum(tens,ones)+"'de" : full)
    .replace(/\b(on|yirmi) ?birde\b/g,(_,tens) => trSum(tens,"bir")+"'de").replace(/\byirmide\b/g,"20'de")
    // Alone, "onda" means "on it" and "birde" is a misspelt "also".
    .replace(new RegExp("(?<=\\b(?:saat|gun|yarin|bugun|"+trParts+"|"+trDays+")(?:i|si)? )(onda|birde)\\b","g"),
      (_,n) => n === "onda" ? "10'da" : "1'de")
    .replace(/\b(\d{1,2}) bucuk(?:ta|da)\b/g,"$1:30'da")
    .replace(new RegExp("\\b(saat|(?:"+trParts+")(?:i|si)?) (\\d{1,2}) bucuk\\b(?! (?:saat|gun|hafta|ay|yil))","g"),"$1 $2:30")
    .replace(/\byarim saat(?: sonra|e)\b/g,"in 30 minutes")
    .replace(/\b(\d{1,3})(?: bucuk|[.,]5) saat(?: sonra|'?e)\b/g,(_,h) => "in "+(+h*60+30)+" minutes")
    .replace(/\b(\d{1,3}) saat (\d{1,3}) (?:dk|dakika)(?: sonra|'?ya)\b/g,(_,h,m) => "in "+(+h*60 + +m)+" minutes")
    .replace(new RegExp("\\b(\\d{1,2}) ?("+trMonths.join("|")+")(?:'?(?:da|de|ta|te|ya|ye|a|e|i|u))?(?: (\\d{4})(?:'?(?:da|de|ta|te))?)?\\b","g"),
      (full,day,month,year) => +day >= 1 && +day <= 31 ? months[trMonths.indexOf(month)]+" "+day+(year ? ", "+year : "") : full)
    // Yesterday's time describes the past; keep any later time in the note.
    .replace(new RegExp("\\bdun (?:(?:"+trParts+") )?(?:saat )?(?:\\d{1,2}(?:[.:]\\d{2})?(?:'?(?:de|da|te|ta))?\\b)?","g")," ")
    .replace(new RegExp("\\b(her |bu )?("+trParts+")(?:leyin|i|si)?,? (saat )?(\\d{1,2})(?:[.:](\\d{2}))?('?(?:de|da|te|ta)\\b)?(?![\\d.:,]*\\d)","g"),
      (full,prefix,part,saat,h,m,suffix) => {
        if ((!saat && !m && !suffix) || +h > 23) return full;
        let hour = +h;
        if (part === "gece" || (part === "aksam" && hour === 12)) hour = hour === 12 ? 0 : hour >= 6 && hour < 12 ? hour+12 : hour;
        else if (part === "aksam" || part === "ogleden sonra") hour = hour < 12 ? hour+12 : hour;
        else if (part.startsWith("ogle")) hour = hour <= 4 ? hour+12 : hour;
        return (prefix === "her " ? "her gun " : "")+"at "+hour+":"+(m ?? "00");
      })
    .replace(/\bbu (sabah|aksam|gece|ogleden sonra)\b/g,(_,part) =>
      ({sabah:"this morning",aksam:"this evening",gece:"tonight"} as Record<string,string>)[part] ?? "this afternoon");
}

function normalize(input: string) {
  let s = input.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replaceAll("ı","i")
    .replace(/[’']/g,"'").replace(/https?:\/\/\S+/g," ");
  const early = /\b(?:morning|night|midnight|sabah\w*|gece\w*|sahur\w*|kalk\w*|uyan\w*|wake|alarm)\b/.test(s);
  s = s
    .replace(/(?<![\d.])(0?[1-9]|[12]\d|3[01])\.(0?[1-9]|1[0-2])\.(20\d\d)(?![\d.]*\d)(?:'?[dt][ae]\b)?/g,
      (_,day,month,year) => months[month-1]+" "+(+day)+", "+year)
    // Without a year, "15.02" is a date only when the note also names a time.
    .replace(/(?<![\d.])(0?[1-9]|[12]\d|3[01])\.(0[1-9]|1[0-2])(?![\d.]*\d)(?=(?:'?[dt][ae])? (?:tarihinde|gunu|saat \d|\d{1,2}[:.]\d{2}|\d{1,2}'?[dt][ae]\b))/g,
      (_,day,month) => months[month-1]+" "+(+day))
    .replace(/\b(sat|sun)\b\.?/g,weekendDay)
    .replace(/\b(look(?:s|ed|ing)?|star(?:e|es|ed|ing)|glanc(?:e|es|ed|ing)|laugh(?:s|ed|ing)?) at (?=\d+ (?!am\b|pm\b|today|tomorrow|tonight|on\b)[a-z])/g,"$1 ");
  s = normalizeTurkish(s)
    .replace(/\b([01]?\d|2[0-3])\s+([0-5]\d)'?(?:da|ta|de|te)\b/g,"at $1:$2")
    .replace(/\b(\d+)\s*(dk|sn|dakika|saniye|saat|gun|hafta|ay|yil)(?:'?(?:ya|ye|a|e)|\s+sonra)\b/g," in $1 $2 ")
    .replace(/\b(\d+)\s*(dk|sn|dakika|saniye|saat|gun|hafta|ay|yil)(?:te|ta|de|da) bir\b/g,"every $1 $2")
    .replace(/\b(?:her )?hafta ici\b/g,"every weekday").replace(/\bher hafta ?sonu\b/g,"every weekend")
    .replace(/\b(?:gelecek hafta ?sonu|haftaya hafta ?sonu)\b/g,"next week saturday")
    .replace(/\b(?:bu |onumuzdeki )?hafta ?sonu(?:nda)?\b(?! (?:icin|ne |plan|fikir|fikr|gezi|tatil|program|etkinli|indirim))/g,
      (full,_index,all: string) => trPast.test(all.trim()) && !trNouns.test(all.trim()) ? full : "this weekend")
    .replace(/\bher ay(?:in)? sonu(?:nda)?\b/g,"every month on the last day").replace(/\bay(?:in)? sonu(?:nda|na kadar)\b/g,"month end")
    .replace(/\b(hafta|ay|yil)(?:da|de) bir\b(?! gun)/g,"her $1")
    .replace(/\b(?:her )?ayin (\d+)'?(?:inde|inda|sinde|sinda)\b/g,"every month on the $1")
    .replace(/\b(?:gelecek hafta|haftaya)\b/g,"next week").replace(/\bobur gun\b/g,"day after tomorrow")
    .replace(/\bogleden sonra\b/g,"afternoon").replace(/\bgece yarisi\b/g,"midnight")
    .replace(/\bsaat (?=\d)/g,"at ")
    // Skip decimals ("3.5'te"), percentages and fractions ("5'te 3'ü", "10'da biri").
    .replace(new RegExp("(?<!\\b(?:"+trLabels+") )(?<![\\d.,:%])\\b(\\d{1,2})(?:[.:](\\d{2}))?'?(?:de|da|te|ta)\\b(?! (?:\\d+'|biri\\b))","g"),
      (full,h,m) => +h > 23 ? full : "at "+h+":"+(m || "00"))
    .replace(/\b[a-z]+\b/g,w => w === "on" ? w : tr[w] ?? w)
    .replace(/\b(twenty|thirty|forty|fifty)(?:[ -](one|two|three|four|five|six|seven|eight|nine))?(?= (?:minutes?|seconds?|hours?|days?))/g,
      (_,t,u) => String(({twenty:20,thirty:30,forty:40,fifty:50} as Record<string,number>)[t] + (u ? numbers.indexOf(u) : 0)))
    .replace(/\b[a-z]+(?= (?:minutes?|seconds?|hours?|days?|weeks?|months?|years?|business days?)\b)/g,
      w => numbers.indexOf(w)>0 ? String(numbers.indexOf(w)) : w)
    .replace(/\b(half (?:an? )?hour|30 mins?)\b/g,"30 minutes")
    .replace(/\b(one|an?|1) (?:hour and a half|and a half hours?)\b/g,"90 minutes")
    .replace(/\b(?:a )?quarter (?:of )?(?:an? )?hour\b/g,"15 minutes")
    .replace(/\b(?:a|an) (minute|hour|day|week|month|year)\b/g,"1 $1")
    .replace(/\bremind me (\d+\s*(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?|mins?|hrs?|[smhd]))\b/g,"remind me in $1")
    .replace(/\b(?:at )?(\d{1,2})(:\d\d)? in the (morning|afternoon|evening)\b/g,
      (_,h,m,part) => h+(m ?? "")+(part === "morning" ? "am" : "pm"))
    .replace(/\b(?:half past|quarter past|quarter to) (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d{1,2})(?=\b|am|pm)/g,
      (full,h) => {
        const hour = (+h || numbers.indexOf(h));
        return full.startsWith("quarter to") ? ((hour+10)%12+1)+":45" : hour+(full.startsWith("half") ? ":30" : ":15");
      })
    .replace(/\bat (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,(_,h) => "at "+numbers.indexOf(h))
    .replace(/\b(?:every|each) other\b/g,"every 2")
    .replace(/\beach\b/g,"every").replace(/\bevery (?:work|business) ?days?\b/g,"every weekday")
    .replace(/\b(?:end of (?:the )?(?:work ?day|day)|eod|cob)\b/g,"at 5pm")
    .replace(/\bend of (?:every|each) month\b/g,"every month on the last day")
    .replace(/\b(?:(?:by|at|before) )?(?:the )?end of (?:the|this) month\b|\b(?:by|at|before) end of month\b/g,"month end")
    .replace(/\b(?:(?:by|at|before) )?(?:the )?end of (?:the|this) week\b|\b(?:by|at|before) end of week\b|\beow\b/g,
      (_match,_index,all: string) => timeOfDay(all) ? "on friday" : "on friday at 5pm")
    .replace(/\bnew year'?s eve\b/g,"december 31").replace(/\b(?:on new year'?s(?: day)?|new year'?s day)\b/g,"january 1")
    // "Feb 24 and 25" and "24 and 25 February" name two days.
    .replace(new RegExp("\\b("+monthNames+")\\.? (\\d{1,2})(?:st|nd|rd|th)?((?:(?:,? and |, ?| ?& ?)\\d{1,2}(?:st|nd|rd|th)?(?![\\d:.']))+)(?! ?(?:am|pm|minutes?|hours?|days?|weeks?|people|times)\\b)","g"),
      (_,month,first,rest: string) => [first,...rest.match(/\d+/g)!].map(day => month+" "+day).join(" and "))
    .replace(new RegExp("\\b((?:\\d{1,2}(?:st|nd|rd|th)?(?:,? and |, ?| ?& ?))+)(\\d{1,2})(?:st|nd|rd|th)? (?:of )?("+monthNames+")\\b","g"),
      (_,list: string,last,month) => [...list.match(/\d+/g)!,last].map(day => month+" "+day).join(" and "))
    .replace(/\b(?:tmrw|tmr|tmw)\b/g,"tomorrow")
    .replace(/\b(mon|tue|tues|wed|thu|thur|thurs|fri)\b\.?/g,(_,w) => weekdays.find(d => d.startsWith(w))!)
    .replace(new RegExp("\\b("+dayPattern+")s\\b","g"), "every $1")
    .replace(/\b(?:every )?monday (?:to|through|-) friday\b|\b(?:every )?monday[-–]friday\b/g,"every weekday")
    .replace(/\b(?:on )?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?=,? (?:and )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b)/g,"every $1")
    .replace(new RegExp("\\bnext week (?:on )?("+dayPattern+")\\b","g"),"next $1")
    .replace(/\bevery every\b/g,"every")
    .replace(/\bevery (morning|evening|afternoon|night)\b/g,"every day $1")
    .replace(/\b(new york|los angeles|london|berlin|istanbul|tokyo) time\b/g,
      (_,city) => ({"new york":"et","los angeles":"pt",london:"uk",berlin:"cet",istanbul:"trt",tokyo:"jst"} as Record<string,string>)[city])
    .replace(/\b(a|p)\.m\./g,"$1m")
    .replace(/\s+/g," ").trim();
  // "At 3" and "3:30" mean the afternoon unless the note mentions the night,
  // the morning or waking up. "03:30" stays as written.
  if (!early) s = s.replace(/\bat ([1-5])(:\d\d)?(?![\d:.%]|\s*(?:am|pm)\b)|(?<![\d:.,/-])\b([1-5])(:\d\d)\b(?![\d:.%]|\s*(?:am|pm)\b)/g,
    (_,h,m,hour,minute) => h ? "at "+(+h+12)+(m ?? "") : (+hour+12)+minute);
  s = s.replace(/\b(morning|evening|afternoon|tonight) (?:at )?(\d{1,2})(:\d{2})?\b(?!\s*(?:am|pm)|:)/g,
    (full,part,h,m) => +h > 12 ? full : "at "+h+(m ?? "")+(part === "morning" ? "am" : "pm"));
  return s;
}

function timeOfDay(s: string) {
  const m = s.match(/\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b|\b(?:at\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)\b|\bat (\d{1,2})\b/);
  if (m) {
    let h = Number(m[1] ?? m[4] ?? m[6]);
    const min = Number(m[2] ?? m[5] ?? 0);
    if (m[3]) {
      if (h < 1 || h > 12) return null;
      h = h % 12 + (m[3] === "pm" ? 12 : 0);
    }
    if (h > 23 || min > 59) return null;
    return { hour:h, minute:min };
  }
  const word = s.match(/\b(noon|midday|midnight|morning|afternoon|evening|tonight|night)\b/)?.[1];
  if (!word) return null;
  return { hour: ({ noon:12, midday:12, midnight:0, morning:9, afternoon:14, evening:18, tonight:20, night:20 } as Record<string,number>)[word], minute:0 };
}

function repeatSchedule(text: string, now: Temporal.ZonedDateTime): Schedule | null {
  let s = text.replace(/\bevery quarter\b/g,"every 3 months")
    .replace(/\bevery (\d+)(?:st|nd|rd|th) of (?:the )?month\b/g,"every month on $1")
    .replace(/\b(?:on )?the (\d+)(?:st|nd|rd|th) (?:of )?each month\b/g,"every month on $1")
    .replace(/\bweekly on\b/g,"every").replace(/\bbiweekly\b/g,"every 2 weeks")
    .replace(/\bfortnightly\b/g,"every 2 weeks").replace(/\bquarterly\b/g,"every 3 months")
    .replace(/\b(hourly|daily|weekly|monthly|yearly|annually)\b/g,w =>
      "every "+({hourly:"hour",daily:"day",weekly:"week",monthly:"month",yearly:"year",annually:"year"} as Record<string,string>)[w])
    .replace(/\bevery (\w+)\b/g, (full,n) => numbers.indexOf(n)>0 ? "every "+numbers.indexOf(n) : full)
    .replace(/\bevery (morning|afternoon|evening|night)\b/g,"every day $1")
    .replace(/\b(weekdays|weekends)\b/g,"every $1")
    .replace(/\b(\d+)(?:st|nd|rd|th) of every month\b/g,"every month on $1")
    .replace(/\blast day of every month\b/g,"every month on last day");
  const clock = timeOfDay(s);
  if (!clock && !/\b(every|each|remind|notify|alert)\b|\b(hourly|daily|weekly|monthly|yearly|annually|biweekly|quarterly|fortnightly|weekdays|weekends)$/.test(text)) return null;
  s = s.replace(new RegExp("\\bevery month on (?:the )?(first|second|third|fourth|last|1st|2nd|3rd|4th) ("+dayPattern+")\\b"), "$1 $2 of every month")
    .replace(/\bevery month on (?:the )?(first|second|third|last)\b/g, (_,d) => "every month on "+(d==="last" ? "last day" : ["","first","second","third"].indexOf(d)));
  const nth = s.match(new RegExp("\\b(first|second|third|fourth|last|1st|2nd|3rd|4th) ("+dayPattern+") (?:of (?:every|the) month|every month)\\b"));
  if (nth) s = s.replace(nth[0],"every month");
  const match = s.match(new RegExp("\\bevery (?:([0-9]+)\\s*)?(minutes?|mins?|m|hours?|hrs?|h|days?|weeks?|months?|years?|weekdays?|weekends?|"+dayPattern+")\\b"));
  if (!match) return null;
  const step = Number(match[1] ?? 1);
  if (!(step >= 1 && step <= 999)) return null;
  const unit = match[2];
  const date = now.toPlainDate();
  const time = Temporal.PlainTime.from(clock ?? { hour:9 });
  const rule: RepeatRule = { zone:now.timeZoneId, step, label:"", anchor:date.toString(), clock:time.toString() };
  const at = now.epochMilliseconds;
  if (/^(min|m$|h)/.test(unit)) {
    const hours = unit.startsWith("h");
    rule.intervalMs = step * (hours ? 3600000 : 60000);
    rule.anchor = String(at);
    if (/\bon the hour\b/.test(s)) rule.anchor = String(now.with({minute:0,second:0,millisecond:0}).epochMilliseconds);
    rule.label = "Every " + (step === 1 ? "" : step+" ") + (hours ? "hour" : "minute") + (step > 1 ? "s" : "");
    const window = s.match(/\b(?:between|from) (\d{1,2}(?::\d\d)?\s*(?:am|pm)?)\s+(?:and|to|through) (\d{1,2}(?::\d\d)?\s*(?:am|pm)?)\b/);
    if (window) {
      const start = timeOfDay("at "+window[1]);
      const end = timeOfDay("at "+window[2]);
      if (!start || !end) return null;
      const low = start.hour*60+start.minute;
      const high = end.hour*60+end.minute;
      if (low >= high) return null;
      rule.window = [low,high];
      rule.label += " · "+window[0];
    }
    if (/\bweekdays?\b/.test(s)) {
      rule.days = [1,2,3,4,5];
      rule.label += " · weekdays";
    }
    return { at:nextOccurrence(rule,at), repeat:rule };
  }
  const days = [...s.matchAll(new RegExp("\\b("+dayPattern+")\\b","g"))].map(m => weekdays.indexOf(m[1])+1);
  const slots = [...s.matchAll(/\b\d{1,2}(?::\d\d)?\s*(?:am|pm)\b|\b\d{1,2}:\d\d\b|\b(?:noon|midnight)\b/g)];
  if (slots.length > 1 && /\band\b|,/.test(s)) {
    const times = slots.map(slot => timeOfDay(slot[0])).filter(t => t !== null);
    rule.clocks = [...new Set(times.map(t => Temporal.PlainTime.from(t).toString()))].sort();
  }
  const weekly = weekdays.includes(unit) || unit.startsWith("week");
  rule.unit = weekly ? "week" : unit.startsWith("month") ? "month" : unit.startsWith("year") ? "year" : "day";
  rule.label = "Every "+(step > 1 ? step+" "+rule.unit+"s" : rule.unit);
  if (rule.unit === "year") {
    const annual = s.match(new RegExp("\\b("+months.join("|")+") (\\d{1,2})(?:st|nd|rd|th)?\\b"));
    if (annual) {
      const month = months.indexOf(annual[1])+1;
      const first = date.with({month, day:1});
      rule.monthDay = Number(annual[2]);
      if (rule.monthDay < 1 || rule.monthDay > (month===2 ? 29 : first.daysInMonth)) return null;
      rule.anchor = first.toString();
      rule.label += " · "+annual[0];
    }
  }
  if (weekly) {
    if (unit.startsWith("weekday")) rule.days = [1,2,3,4,5];
    else if (unit.startsWith("weekend")) rule.days = [6,7];
    else if (days.length) {
      rule.days = [...new Set(days)].sort((a,b) => a-b);
      if (days.length === 2 && new RegExp("("+dayPattern+")\\s*(through|to|-|–)\\s*("+dayPattern+")").test(s) && days[1]>days[0])
        rule.days = Array.from({length:days[1]-days[0]+1},(_,i)=>days[0]+i);
    }
    if (rule.days && step > 1) {
      const first = nextOccurrence({...rule,step:1}, at);
      rule.anchor = localTime(first, rule.zone).toPlainDate().toString();
    }
    if (rule.days) rule.label += " · "+rule.days.map(d => weekdays[d-1].slice(0,3)).join(", ");
  }
  if (rule.unit === "month") {
    const day = s.match(/\bmonths? (?:on )?(?:the )?(\d{1,2})(?:st|nd|rd|th)?\b(?![:])/);
    if (nth) {
      rule.ordinal = ({first:1,second:2,third:3,fourth:4,last:-1} as Record<string,number>)[nth[1]] ?? Number(nth[1][0]);
      rule.days = [weekdays.indexOf(nth[2])+1];
      rule.label += " · "+nth[1]+" "+nth[2];
    } else if (/\blast day\b/.test(s)) {
      rule.monthDay = -1;
      rule.label += " · last day";
    } else if (day) {
      if (+day[1] < 1 || +day[1] > 31) return null;
      rule.monthDay = +day[1];
      rule.label += " · day "+day[1];
    }
  }
  // A bare interval starts one period from now. Named days and explicit
  // clock times instead start at the next matching local date/time.
  if (!clock && !rule.days && !rule.monthDay) rule.clock = now.toPlainTime().toString();
  if (!rule.days && !rule.monthDay && (!clock || rule.unit !== "day")) {
    rule.anchor = date.add({ [rule.unit+"s"]: step }).toString();
    if (rule.unit === "month" || rule.unit === "year") rule.monthDay = date.day;
  }
  if (rule.clocks) rule.label += " · "+rule.clocks.map(t=>t.slice(0,5)).join(", ");
  return {at:nextOccurrence(rule,at), repeat:rule};
}

const zones: Record<string,string> = {
  pt:"America/Los_Angeles", pst:"America/Los_Angeles", pdt:"America/Los_Angeles", pacific:"America/Los_Angeles",
  et:"America/New_York", est:"America/New_York", edt:"America/New_York", eastern:"America/New_York",
  ct:"America/Chicago", cst:"America/Chicago", cdt:"America/Chicago", central:"America/Chicago",
  mt:"America/Denver", mst:"America/Denver", mdt:"America/Denver", mountain:"America/Denver",
  uk:"Europe/London", trt:"Europe/Istanbul", utc:"UTC", gmt:"UTC", cet:"Europe/Paris", cest:"Europe/Paris", ist:"Asia/Kolkata", jst:"Asia/Tokyo",
};

const listDate = "(?:(?:next|this) )?(?:"+dayPattern+")|day after tomorrow|tomorrow|today|tonight|(?:"+monthNames+")\\.? \\d{1,2}(?:st|nd|rd|th)?(?:,? 20\\d\\d)?|20\\d\\d-\\d\\d-\\d\\d";
const listClock = "(?:at )*\\d{1,2}[:.]\\d{2}(?:\\s*(?:am|pm))?|(?:at )+\\d{1,2}(?:\\s*(?:am|pm))?|\\d{1,2}\\s*(?:am|pm)|noon|midnight|morning|afternoon|evening";
const listItem = "(?:on )?(?:(?:"+listDate+")(?:,? (?:"+listClock+"))?|"+listClock+")\\b";
const dateList = new RegExp("\\b"+listItem+"(?:(?:\\s*,\\s*(?:and |ve )?|\\s+(?:and|ve|ile)\\s+|\\s*&\\s*)"+listItem+")+");

// "Feb 24 and Feb 25 at 8", "tomorrow at 9 and at 17": read each time on its
// own. A date without a clock takes the next one, a clock the date before it.
function severalTimes(s: string, nowMs: number, zone: string): Schedule | null {
  const list = s.match(dateList)?.[0];
  if (!list) return null;
  const items = [...list.matchAll(new RegExp("\\b"+listItem,"g"))].map(([item]) =>
    ({ date:item.match(new RegExp("\\b(?:"+listDate+")\\b"))?.[0], clock:timeOfDay(item.replace(new RegExp("\\b(?:"+listDate+")\\b"),m => m === "tonight" ? m : " ")) }));
  if (items.length > 31) return null;
  // "Salı ve perşembe derslerim" only lists days.
  if (!items.some(x => x.clock) && !timeOfDay(s) && !/\b(?:remind|notify|alert|alarm)\b/.test(s) &&
    items.every(x => x.date && weekdays.includes(x.date))) return null;
  const rest = s.replace(list," ");
  const shared = timeOfDay(rest);
  const times = items.flatMap((item,i) => {
    const date = item.date ?? items.slice(0,i).findLast(x => x.date)?.date;
    const clock = item.clock ?? items.slice(i).find(x => x.clock)?.clock ?? shared ?? items.findLast(x => x.clock)?.clock ?? { hour:9, minute:0 };
    const at = " at "+clock.hour+":"+String(clock.minute).padStart(2,"0");
    const found = interpret(date ? "remind me "+(date === "tonight" ? "today" : date)+at : s.replace(list,at),nowMs,zone,true);
    return found ? [found.at] : [];
  });
  const rule = times.length ? dateRule(times,zone) : null;
  return rule && { at:rule.dates![0], ...(rule.dates!.length > 1 ? { repeat:rule } : {}) };
}

function interpret(input: string, nowMs: number, zone?: string, nested = false): Schedule | null {
  let s = normalize(input);
  if (!s || /\b(?:do not|don't|never) (?:remind|notify|alert)\b/.test(s)) return null;
  const tz = s.match(/(?:\d|am|pm|noon|midnight)\s+(pt|pst|pdt|et|est|edt|ct|cst|cdt|mt|mst|mdt|pacific|eastern|central|mountain|uk|trt|utc|gmt|cet|cest|ist|jst)\b(?: time)?/);
  if (tz) {
    zone = zones[tz[1]];
    s = s.replace(tz[0],tz[0].split(" ")[0]);
  }
  if (/\b(?:2[4-9]|[3-9]\d):\d\d\b|\b\d\d?:[6-9]\d\b|\bat \d{1,2}(?:\.\d+)?(?:%|\s+(?:users|customers|downloads|signups|percent))/.test(s)) return null;
  const now = localTime(nowMs, zone);
  const date = now.toPlainDate();
  const clock = timeOfDay(s);
  const cue = /\b(?:remind|notify|alert|alarm|hatirlat|bildirim|ping me)\b/.test(s);
  // Strip bounds before reading the schedule so an end date cannot be
  // mistaken for the next occurrence or a second weekly day.
  const bounds = s.match(/\buntil (.+)$/);
  const count = s.match(/\bfor (?:the next )?(\d+) (times|occurrences|minutes?|hours?|days?|weeks?|months?|years?)\b/);
  const start = nested ? null : s.match(/\bstarting (tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d\d-\d\d)\b/);
  let base = now;
  if (start) {
    const startAt = interpret("remind me "+start[1]+" at 00:00",nowMs,now.timeZoneId,true);
    if (startAt) base = localTime(startAt.at, now.timeZoneId);
  }
  const repeatText = s.replace(bounds?.[0] ?? "","").replace(count?.[0] ?? "","").replace(start?.[0] ?? "","");
  const repeated = nested ? null : repeatSchedule(repeatText, base);
  if (repeated?.repeat) {
    const rule = repeated.repeat;
    if (bounds) {
      const limit = interpret("remind me "+bounds[1],nowMs,rule.zone,true);
      if (!limit) return null;
      rule.until = timeOfDay(bounds[1]) ? limit.at : localTime(limit.at,rule.zone).with({hour:23,minute:59,second:59,millisecond:999}).epochMilliseconds;
      rule.label += " · until "+bounds[1];
    }
    if (count) {
      if (+count[1] < 1 || +count[1] > 999) return null;
      if (/times|occurrences/.test(count[2])) rule.remaining = +count[1];
      else {
        const short = /hour|minute/.test(count[2]);
        const from = short ? base : localTime(repeated.at,rule.zone);
        rule.until = from.add({[count[2].replace(/s$/,"")+"s"]:+count[1]}).epochMilliseconds - (short ? 0 : 1);
      }
      rule.label += " · "+count[0];
    }
    if (rule.until && repeated.at > rule.until) return null;
    return repeated;
  }
  if (/\b(every|hourly|daily|weekly|monthly|yearly|quarterly|annually)\b/.test(s)) return null;
  const several = nested ? null : severalTimes(s,nowMs,now.timeZoneId);
  if (several) return several;

  const atTime = (day: Temporal.PlainDate, defaultHour=9) =>
    day.toPlainDateTime(clock ?? {hour:defaultHour}).toZonedDateTime(now.timeZoneId).epochMilliseconds;
  if (/\bday after tomorrow\b/.test(s)) return {at:atTime(date.add({days:2}))};
  if (/\bmonth end\b/.test(s)) {
    const last = (day: Temporal.PlainDate) => atTime(day.with({day:day.daysInMonth}));
    return {at:last(date) > nowMs ? last(date) : last(date.with({day:1}).add({months:1}))};
  }
  const calendar = s.match(/\b(?:in |after )(\d+)\s*(days?|weeks?|months?|years?|quarters?)\b|\bnext (week|month|quarter|year)\b/);
  if (calendar && !new RegExp("\\b("+dayPattern+")\\b").test(s)) {
    const unit = (calendar[2] ?? calendar[3]).replace(/s$/,"");
    const amount = +(calendar[1] ?? 1);
    if (amount < 1 || amount > 1000) return null;
    const extra = s.slice(calendar.index! + calendar[0].length).match(/^ (?:and )?(\d+) (hours?|minutes?|days?)\b/);
    let dest = now.add(unit === "quarter" ? {months:3*amount} : {[unit+"s"]:amount});
    if (extra) dest = dest.add({[extra[2].replace(/s$/,"")+"s"]:+extra[1]});
    return {at:clock || calendar[3] ? atTime(dest.toPlainDate()) : dest.epochMilliseconds};
  }
  const work = s.match(/\b(?:in |next )(\d+ )?(?:business|working|work) days?\b/);
  if (work) {
    let count = Number(work[1] || 1);
    if (count < 1 || count > 999) return null;
    let day = date;
    while (count) {
      day = day.add({ days:1 });
      if (day.dayOfWeek <= 5) count--;
    }
    return {at:atTime(day)};
  }
  const ordinal = s.match(/\b(?:on the|on|the) (\d{1,2})(?:st|nd|rd|th)\b/);
  if (ordinal && !months.some(m => s.includes(m.slice(0,3)))) {
    const d = +ordinal[1];
    if (d < 1 || d > 31) return null;
    for (let i=0;i<3;i++) {
      const day = date.add({months:i});
      if (day.daysInMonth >= d && atTime(day.with({day:d})) > nowMs) return {at:atTime(day.with({day:d}))};
    }
  }
  const dayOfWeek = s.match(new RegExp("\\b(?:(next|this) )?("+dayPattern+")\\b"));
  const dated = new RegExp("\\b(?:"+monthNames+")\\.? \\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:"+monthNames+")\\b").test(s);
  if (dayOfWeek && !dated && (clock || cue || dayOfWeek[1] || /\bon |\bby /.test(s) || s.endsWith(dayOfWeek[0]))) {
    const target = weekdays.indexOf(dayOfWeek[2])+1;
    let diff = (target - date.dayOfWeek + 7) % 7;
    if (dayOfWeek[1] === "next") diff = 7 + target - date.dayOfWeek;
    if (!diff && atTime(date) <= nowMs) diff = 7;
    return {at:atTime(date.add({days:diff}))};
  }
  if (/\b(this|next) weekend\b/.test(s)) {
    if (/\bthis weekend\b/.test(s)) for (let i=0; i<2 && date.dayOfWeek+i>=6 && date.dayOfWeek+i<=7; i++)
      if (atTime(date.add({days:i})) > nowMs) return {at:atTime(date.add({days:i}))};
    return {at:atTime(date.add({days:(6-date.dayOfWeek+7)%7 || 7}))};
  }
  const englishDate = /\b(today|tomorrow|tonight|next (?:week|month|year)|this (?:morning|afternoon|evening))\b/.test(s);
  const relative = /\b(?:in|after)\s+(?:\d|half|a |one |two |three |four |five |six |seven |eight |nine |ten |eleven |twelve |twenty |thirty |forty |fifteen )|\b(?:later|from now|from today)\b/.test(s);
  const explicit = /\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/.test(s)
    || months.some(m => new RegExp("\\b"+m.slice(0,3)+"[a-z]*\\.? \\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{1,2}(?:st|nd|rd|th)? (?:of )?"+m.slice(0,3)+"[a-z]*\\b").test(s));
  const timeCue = /\b(?:at \d|\d{1,2}(:\d\d)?\s*(?:am|pm)\b|noon|midnight|midday)\b/.test(s) || /\bat \d/.test(s);
  if (!(cue || relative || englishDate || explicit || timeCue || /^\d{1,2}:\d{2}\b/.test(s))) return null;
  if (/\b(?:yesterday|last (?:night|week|month|year)|ago)\b/.test(s)) return null;

  const duration = /\b(?:in|after) \d+(?:\.\d+)?\s*(?:s(?:ec(?:ond)?s?)?|m(?:in(?:ute)?s?)?|h(?:rs?|ours?)?)\b/.test(s);
  if (clock && !relative && !explicit && !/\bnext (week|month|year)\b/.test(s)) {
    const offset = s.includes("day after tomorrow") ? 2 : s.includes("tomorrow") ? 1 : 0;
    let at = atTime(date.add({days:offset}));
    if (at <= nowMs && !englishDate) at = atTime(date.add({days:1}));
    return at > nowMs ? {at} : null;
  }
  // Chrono parses English grammar in the user's current offset. Convert
  // calendar dates back through the named zone for future DST transitions.
  s = s.replace(/\bafter (?=\d)/g,"in ");
  const ref = { instant:new Date(nowMs), timezone:now.offsetNanoseconds / 60000000000 };
  for (const result of parse(s,ref,{forwardDate:true})) {
    const p = result.start;
    if (duration || (relative && p.isCertain("second") && p.isCertain("hour"))) {
      const at = result.date().getTime();
      if (at > nowMs) return {at};
      continue;
    }
    if (!p.isCertain("day") && !p.isCertain("weekday") && !p.isCertain("hour")) continue;
    if (!relative && !explicit && !englishDate && !clock && !dayOfWeek) continue;
    const day = Temporal.PlainDate.from({year:p.get("year")!,month:p.get("month")!,day:p.get("day")!},{overflow:"reject"});
    const time = clock ?? (p.isCertain("hour") ? {hour:p.get("hour")!,minute:p.get("minute") ?? 0}
      : relative ? now.toPlainTime() : {hour:9});
    const at = day.toPlainDateTime(time).toZonedDateTime(now.timeZoneId).epochMilliseconds;
    if (at > nowMs) return {at};
  }
  return null;
}

export function parseReminder(input: string, nowMs = Date.now(), zone?: string): Schedule | null {
  try {
    return interpret(input.slice(0,2000),nowMs,zone);
  } catch {
    return null;
  }
}

// The language of a request such as "hatırlat" or "remind me", if there is one.
export function reminderRequest(input: string): "tr" | "en" | null {
  const s = input.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replaceAll("ı","i");
  if (trCue.test(s) || /\bhatirlat(?:ma|ici) (?:kur|ekle|olustur|ayarla)/.test(s)) return "tr";
  return /\b(?:remind (?:me|us)(?! of\b)|(?:notify|alert) me|set (?:a |an )?(?:reminder|alarm))\b/.test(s)
    && !/\b(?:do not|don't|never) (?:remind|notify|alert)\b/.test(s) ? "en" : null;
}

export function parseNaturalReminderMs(text: string, nowMs = Date.now(), zone?: string) {
  return parseReminder(text,nowMs,zone)?.at ?? null;
}

// Only single-clock schedules have an unambiguous AM/PM correction.
export function switchPeriod(schedule:Schedule, reference:number, zone?:string):Schedule|null {
  const {repeat}=schedule;
  if (repeat?.intervalMs || repeat?.clocks) return null;
  if (repeat?.dates) {
    const days=repeat.dates.map(at => localTime(at,repeat.zone));
    if (new Set(days.map(d => d.toPlainTime().toString())).size>1) return null;
    const dates=days.map(d => d.with({hour:(d.hour+12)%24}).epochMilliseconds);
    return dates[0]>reference ? {at:dates[0],repeat:dateRule(dates,repeat.zone)} : null;
  }
  const local=localTime(schedule.at,zone);
  const hour=(local.hour+12)%24;
  const changed=local.with({hour});
  const at=changed.epochMilliseconds;
  if (at<=reference || changed.hour!==hour || (repeat?.until && at>repeat.until)) return null;
  return {at,repeat:repeat && {...repeat,clock:changed.toPlainTime().toString()}};
}
