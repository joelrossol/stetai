/** Word handling for search and for matching a passage to the saved library. Used by every copy of Stet. */

const STOP = new Set(
  "a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its just like more most no not of on one only or our out over she so some such than that the their them then there these they this those to too up us very was we were what when where which who why will with would you your about after again all also any because before being between both down each few here him me my never now off once other own same should since still through under until while without within upon though although every even much many may might must shall away back around across along among else ever get got make made thing things way per via".split(
    " ",
  ),
);

/** The words that carry a sentence's meaning, for matching it against the saved library. */
export function keyTerms(text: string, max = 14): string[] {
  const counts = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[\p{L}][\p{L}'’-]{2,}/gu) ?? []) {
    const k = w.replace(/['’]s?$/, "");
    if (k.length > 2 && !STOP.has(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, max)
    .map(([w]) => w);
}
