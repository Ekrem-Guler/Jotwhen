import type { ClientNote } from "./serializers";

const ignored = new Set("the and for with from that this are how can idea ideas note notes raw ham-not bir için icin veya ile daha çok gibi olan olsun nasıl proje fikir not bunu yeni olarak yapmak".split(" "));

export function fold(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");
}

const searchText = new WeakMap<ClientNote,string>();

function indexedText(note: ClientNote) {
  const cached = searchText.get(note);
  if (cached !== undefined) return cached;
  const fields = [note.title, note.rawText, note.summary, note.metadata.categoryTag,
    note.metadata.nextStep, ...(note.metadata.tags ?? []),
    ...(note.metadata.subtasks ?? []).map(task => task.text)];
  const text = fold(fields.join(" "));
  searchText.set(note,text);
  return text;
}

export function matches(note: ClientNote, query: string) {
  const text = indexedText(note);
  return fold(query.trim()).split(/\s+/).every(word => text.includes(word));
}

function topics(n: ClientNote) {
  const terms = new Map<string, { label: string; weight: number }>();
  function add(label: string, weight: number) {
    const key = fold(label.trim());
    if (key.length >= (weight > 1 ? 2 : 3) && !ignored.has(key))
      terms.set(key, { label, weight });
  }
  for (const word of (n.title + " " + n.rawText).match(/[\p{L}\d]+/gu) ?? []) add(word, 1);
  if (n.metadata.categoryTag) add(n.metadata.categoryTag, 2);
  for (const tag of n.metadata.tags ?? []) add(tag, 3);
  return terms;
}

export function relatedNotes(note: ClientNote, notes: ClientNote[]) {
  const keys = topics(note);
  return notes.filter(n => n.id !== note.id && n.projectId === note.projectId)
    .map(n => ({
      note: n,
      score: [...topics(n)].reduce((sum, [key, term]) =>
        sum + Math.min(term.weight, keys.get(key)?.weight ?? 0), 0),
    }))
    .filter(item => item.score > 0)
    .sort((a,b) => b.score - a.score).slice(0, 3).map(item => item.note);
}
