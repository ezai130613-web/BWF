/**
 * Moves leading initials to the end of a name (2026-12-03):
 *   "K. Ramanathan"   → "Ramanathan K."
 *   "AK Tangavel"     → "Tangavel AK"
 *   "Dr. K. Ramanathan" → "Dr. Ramanathan K."
 * Names with no leading initial ("Joseph Velu", "Er. Sangeetha A") are returned unchanged.
 */

/** Titles that stay at the very front of the name. */
export const HONORIFICS = ["dr", "er", "ar", "mr", "mrs", "ms", "miss", "prof", "smt", "sri", "shri", "thiru", "thiru.", "tmt", "mohd"];

/** 1–3 uppercase ASCII letters with optional trailing dot ("K.", "AK", "S"), or a dotted run ("A.K.", "K.R."). */
const INITIAL = /^(?:[A-Z]{1,3}\.?|(?:[A-Z]\.){2,4}[A-Z]?)$/;

const isHonorific = (t: string) => HONORIFICS.includes(t.replace(/\.$/, "").toLowerCase());
const isInitial = (t: string) => INITIAL.test(t);

export function flipInitialFirstName(name: string): string {
  // "K.Ramanathan" / "K.R.Narayanan" (no space after the dots) → "K. Ramanathan" / "K.R. Narayanan".
  const spaced = name.trim().replace(/^((?:[A-Z]\.)+)(?=[A-Za-z]{2})/, "$1 ");
  const tokens = spaced.split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < tokens.length && isHonorific(tokens[i])) i++;
  const honorifics = tokens.slice(0, i);
  let j = i;
  // A dotless all-caps word ("AK", "RAJ") only counts as an initial when a later word is mixed-case ("Tangavel"),
  // so a name written entirely in capitals ("RAJ KUMAR") is left alone.
  const lowerAfter = (idx: number) => tokens.slice(idx + 1).some((t) => /[a-z]/.test(t));
  while (j < tokens.length && isInitial(tokens[j]) && (tokens[j].includes(".") || lowerAfter(j))) j++;
  const initials = tokens.slice(i, j);
  const rest = tokens.slice(j);
  if (initials.length === 0 || rest.length === 0) return name;
  return [...honorifics, ...rest, ...initials].join(" ");
}
