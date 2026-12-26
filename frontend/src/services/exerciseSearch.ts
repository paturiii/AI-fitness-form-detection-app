import Fuse from "fuse.js";

const normalize = (name: string) => name.toLowerCase().replace(/[\s_-]+/g, "");

export function findLastAttempt<T>(attempts: Record<string, T> | undefined, name: string): T | undefined {
  const key = normalize(name);
  return attempts && Object.prototype.hasOwnProperty.call(attempts, key) ? attempts[key] : undefined;
}

export function createExerciseSearch(names: string[], aliases: Record<string, string> = {}) {
  const entries = new Map<string, string>();
  for (const name of names) {
    const key = normalize(name);
    if (key && !entries.has(key)) entries.set(key, name);
  }
  const labels = Array.from(entries.values());
  for (const [alias, label] of Object.entries(aliases)) {
    const target = entries.get(normalize(label));
    if (target && !entries.has(normalize(alias))) entries.set(normalize(alias), target);
  }
  const index = new Fuse(Array.from(entries.keys()), {
    threshold: 0.4,
    ignoreLocation: true,
    includeScore: true,
  });

  return (input: string) => {
    const query = normalize(input);
    if (!query) return labels.slice(0, 5);
    // Five-letter swaps cost two edits in Fuse. Keep longer searches stricter.
    const lengthGap = (name: string) => Math.abs(name.length - query.length);
    const ranked = index.search(query)
      .filter(hit => query.length === 5 || hit.score! <= 0.35)
      .sort((a, b) =>
        (a.score! - b.score!) ||
        Number(b.item.startsWith(query)) - Number(a.item.startsWith(query)) ||
        (a.score! > 0.001 ? lengthGap(a.item) - lengthGap(b.item) : 0) ||
        a.refIndex - b.refIndex
      );
    return Array.from(new Set(ranked.map(({ item }) => entries.get(item)!))).slice(0, 5);
  };
}
