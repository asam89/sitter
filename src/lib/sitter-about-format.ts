import { ageRange } from "@/lib/sitter-search";

// Sitters type "ages cared for" and "languages" freely ("1-13",
// "1,2,3,4,5,6,7,8,9,10", "English,urdu,hindi, marathi"). These turn them into
// one consistent style for parents. Display only: the stored text is left as
// the sitter wrote it, and search keeps matching against that.

function tidy(text: string): string {
  const t = text.trim().replace(/\s+/g, " ").replace(/[.;,]+$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// "1-13" → "1 to 13 years", "6 months to 4" → "Babies to 4 years",
// "5+" → "5 years and up". Text with no ages in it ("Toilet trained") is
// shown as written, tidied.
export function formatAges(text: string | null): string | null {
  if (!text?.trim()) return null;
  const range = ageRange(text);
  if (!range) return tidy(text);
  const [low, high] = range;
  const nums = text.match(/\d+/g) ?? [];
  if (nums.length === 1 && /\+|\bup\b|\bolder\b|\bover\b/i.test(text)) {
    return `${high} years and up`;
  }
  if (low === high) return `${high} ${high === 1 ? "year" : "years"}`;
  const yrs = high === 1 ? "year" : "years";
  return low === 0 ? `Babies to ${high} ${yrs}` : `${low} to ${high} years`;
}

// Words that describe a language rather than name one stay lower-case:
// "limited Urdu", not "Limited Urdu".
const QUALIFIERS = new Set([
  "limited", "basic", "some", "conversational", "fluent", "beginner",
  "intermediate", "native", "little", "a", "bit", "of",
]);

// "English,urdu and Punjabi." → "English, Urdu, Punjabi"
export function formatLanguages(text: string | null): string | null {
  if (!text?.trim()) return null;
  const seen = new Set<string>();
  const items = text
    .replace(/[.;]+\s*$/, "")
    .split(/\s*(?:,|\/|&|\band\b|;)\s*/i)
    .map((item) =>
      item
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) =>
          QUALIFIERS.has(w.toLowerCase())
            ? w.toLowerCase()
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
        )
        .join(" "),
    )
    .filter((item) => {
      const key = item.toLowerCase();
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return items.length ? items.join(", ") : tidy(text);
}

export function formatAboutValue(key: string, value: string | null): string | null {
  if (key === "agesCaredFor") return formatAges(value);
  if (key === "languages") return formatLanguages(value);
  return value;
}
