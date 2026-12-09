/**
 * Duplicate-part check, run before a part is created (single form and bulk
 * upload). One part often fits many laptops and desktops; the right move is to
 * attach the existing part, not upload it again. The backend only refuses an
 * exact repeat of `partNumber`, so these rules catch the near misses:
 * spacing, case and dashes in the part number, and near-identical names.
 *
 * Pure, so it is tested directly. The lookups live in `parts.service.ts`.
 */

/** The fields a new part is compared on. */
export interface PartCandidate {
  name: string;
  partNumber: string;
}

/** The fields of an existing part the rules read. */
export interface ExistingPartLike {
  id: string;
  name: string;
  partNumber: string | null;
}

export type MatchReason = "partNumber" | "name";

export interface PartMatch<P extends ExistingPartLike = ExistingPartLike> {
  part: P;
  reason: MatchReason;
}

/** Most matches shown for one new part. */
export const MAX_MATCHES = 5;

/** Shortest part number worth a lookup: "A1" would match half the catalogue. */
const MIN_PART_NUMBER = 4;

/** Two names match when this share of the longer name's words is shared. */
const NAME_SIMILARITY = 0.75;

/** "st500-lm030 " → "ST500LM030". */
export function normalizePartNumber(value: string | null | undefined): string {
  return (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Lower-case words, punctuation dropped: "HP 15-da Keyboard" → hp, 15, da, keyboard. */
export function nameWords(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
}

/** Shared words over the longer name's word count, 0 to 1. */
export function nameSimilarity(a: string, b: string): number {
  const wa = nameWords(a);
  const wb = nameWords(b);
  const longest = Math.max(wa.size, wb.size);
  if (longest === 0) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / longest;
}

/** The part number to search on, or null when it is too short to mean much. */
export function searchablePartNumber(candidate: PartCandidate): string | null {
  const trimmed = candidate.partNumber.trim();
  return normalizePartNumber(trimmed).length >= MIN_PART_NUMBER ? trimmed : null;
}

/**
 * Why `existing` looks like the same part as `candidate`, or null.
 *
 * - partNumber: the normalized part numbers are equal, or the existing part's
 *   name carries the candidate's part number (older parts often have the
 *   number in the name and none in the field).
 * - name: at least 75% of the longer name's words are shared, and the names
 *   have 2 words or more.
 */
export function matchReason(
  candidate: PartCandidate,
  existing: ExistingPartLike,
): MatchReason | null {
  const pn = normalizePartNumber(candidate.partNumber);
  if (pn.length >= MIN_PART_NUMBER) {
    if (normalizePartNumber(existing.partNumber) === pn) return "partNumber";
    if (normalizePartNumber(existing.name).includes(pn)) return "partNumber";
  }
  const words = Math.min(nameWords(candidate.name).size, nameWords(existing.name).size);
  if (words >= 2 && nameSimilarity(candidate.name, existing.name) >= NAME_SIMILARITY) {
    return "name";
  }
  return null;
}

/**
 * The existing parts that look like `candidate`, part-number matches first,
 * each part once, at most `MAX_MATCHES`.
 */
export function findPartMatches<P extends ExistingPartLike>(
  candidate: PartCandidate,
  existing: readonly P[],
): PartMatch<P>[] {
  const byId = new Map<string, PartMatch<P>>();
  for (const part of existing) {
    if (byId.has(part.id)) continue;
    const reason = matchReason(candidate, part);
    if (reason) byId.set(part.id, { part, reason });
  }
  return [...byId.values()]
    .sort((a, b) => Number(b.reason === "partNumber") - Number(a.reason === "partNumber"))
    .slice(0, MAX_MATCHES);
}

/** What staff chose for one new part that looks like an existing one. */
export type DuplicateDecision =
  | { kind: "attach"; partId: string }
  | { kind: "skip" }
  | { kind: "upload" };
