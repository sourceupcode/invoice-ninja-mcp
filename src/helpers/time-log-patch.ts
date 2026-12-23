// Surgical patches to a stored time_log, byte-preserving by construction.
//
// Why this does not reuse parseTimeLog from task-time.ts: that parser NORMALISES
// what it reads — absent billable becomes true, "" end becomes null, a missing
// note slot becomes "". Re-serialising through it would rewrite every entry's
// bytes, so "change one field" would silently touch all of them. This module
// works on the raw parsed array and replaces only the addressed entry's slots;
// untouched elements are the same object references and serialise identically.

export interface EntryChanges {
  start?: number;
  /** A number sets the boundary; null writes "" (the running-timer marker). */
  end?: number | null;
  note?: string;
  billable?: boolean;
}

export type PatchResult =
  | { ok: true; json: string; before: unknown[]; after: unknown[]; changed: string[] }
  | { ok: false; error: string };

const CHANGE_ORDER: Array<keyof EntryChanges> = ["start", "end", "note", "billable"];

/**
 * Patch entry `index` of the stored log with `changes`, returning the full
 * replacement array. Refuses an out-of-range index, an empty/unparseable log,
 * and a change set that changes nothing — never writes a partial log.
 */
export function patchTimeLogEntry(
  raw: unknown,
  index: number,
  changes: EntryChanges,
): PatchResult {
  const supplied = CHANGE_ORDER.filter((k) => changes[k] !== undefined);
  if (supplied.length === 0) {
    return { ok: false, error: "nothing to change: no fields were supplied" };
  }
  for (const key of ["start", "end"] as const) {
    const v = changes[key];
    if (v !== undefined && v !== null && !Number.isFinite(v)) {
      return { ok: false, error: `${key} must be a finite unix-second value or null` };
    }
  }

  if (typeof raw !== "string") return { ok: false, error: "no readable time log on this task" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "no readable time log on this task" };
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { ok: false, error: "no readable time log on this task" };
  }

  if (!Number.isInteger(index) || index < 0 || index >= parsed.length) {
    return {
      ok: false,
      error: `index ${index} is out of range: the task has ${parsed.length} entr(ies), numbered 0..${Math.max(0, parsed.length - 1)}`,
    };
  }

  const target = parsed[index];
  if (!Array.isArray(target)) {
    return { ok: false, error: `entry ${index} is not a readable [start, end, ...] array` };
  }

  const patched = [...target];
  for (const key of supplied) {
    if (key === "end" && changes.end === null) {
      patched[1] = "";
    } else {
      // Assign by slot position, keeping the element's existing length for any
      // slot we do not touch: a two-element pair stays a pair unless we were
      // asked to write past its end.
      const slot = key === "start" ? 0 : key === "end" ? 1 : key === "note" ? 2 : 3;
      // Extend short entries with empty strings rather than leaving holes:
      // JSON.stringify would turn a hole into null, and the API validates the
      // note slot as a string.
      while (patched.length < slot) patched.push("");
      patched[slot] = changes[key];
    }
  }

  const after = [...parsed];
  after[index] = patched;

  return {
    ok: true,
    json: JSON.stringify(after),
    before: parsed as unknown[],
    after,
    changed: supplied.map(String),
  };
}

/**
 * True when two logs differ only inside entry `index` — same length, every other
 * element deeply equal. Used to prove a surgical write touched nothing else.
 * Any parse failure is "differ": unprovable safety is unsafe.
 */
export function onlyEntryDiffers(baselineJson: string, candidateJson: string, index: number): boolean {
  let a: unknown;
  let b: unknown;
  try {
    a = JSON.parse(baselineJson);
    b = JSON.parse(candidateJson);
  } catch {
    return false;
  }
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (i === index) continue;
    if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) return false;
  }
  return true;
}