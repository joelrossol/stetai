const syllables = (word: string): number => {
  const w = word
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "");
  return Math.max(1, w.match(/[aeiouy]{1,2}/g)?.length ?? 1);
};

/** Reading measures worked out from the text itself, with the Flesch-Kincaid formula. */
export function readingStats(text: string): { grade: number; average: number; longest: number } | null {
  const words = text.match(/[A-Za-z’'-]+/g) ?? [];
  const sentences = (text.match(/[^.!?]+[.!?]+/g) ?? []).filter((s) => /[a-z]/i.test(s));
  if (words.length < 30 || !sentences.length) return null;
  const per = words.length / sentences.length;
  const grade = 0.39 * per + 11.8 * (words.reduce((n, w) => n + syllables(w), 0) / words.length) - 15.59;
  return {
    grade: Math.max(1, Math.round(grade)),
    average: Math.round(per),
    longest: Math.max(...sentences.map((s) => s.trim().split(/\s+/).length)),
  };
}
