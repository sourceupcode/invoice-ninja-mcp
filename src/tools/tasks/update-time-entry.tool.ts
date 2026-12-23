import { z } from "zod";
import { createTool } from "../../helpers/create-tool.js";
import { apiGet, apiPut } from "../../client/api-client.js";
import { formatDuration, totalSeconds } from "../../helpers/task-time.js";
import { type EntryChanges, patchTimeLogEntry } from "../../helpers/time-log-patch.js";
import { buildUpdateTaskBody } from "./update-task.tool.js";

/**
 * Decide what a write's response proves. The tool's promise is proof-of-no-loss,
 * so every outcome must be one of these four — silence is not an option.
 *
 * - verified:         neighbours untouched AND the requested change is stored
 * - neighbour-changed: something outside the addressed entry moved (or entries
 *   were lost) — the write must be rolled back
 * - edit-not-applied:  neighbours are fine but the server did not store the
 *   requested change; report it, do not bless it
 * - unverifiable:      the response carries no readable log; roll back rather
 *   than claim an unproven success
 */
export type WriteVerdict =
  | { kind: "verified" }
  | { kind: "neighbour-changed"; detail: string }
  | { kind: "edit-not-applied"; requested: string; stored: string }
  | { kind: "unverifiable"; detail: string };

// The instance stores a running timer's end as 0 even when we wrote "",
// so treat those two as the same value when checking whether the edit landed.
function canonSlot(v: unknown): string {
  return v === "" || v === 0 ? "\u0000running" : JSON.stringify(v);
}

export function evaluateTimeEntryWrite(
  plannedJson: string,
  index: number,
  returnedLog: unknown,
): WriteVerdict {
  let parsed: unknown;
  try {
    parsed = typeof returnedLog === "string" ? JSON.parse(returnedLog) : undefined;
  } catch {
    return { kind: "unverifiable", detail: "response time_log could not be parsed" };
  }
  if (!Array.isArray(parsed)) {
    return { kind: "unverifiable", detail: "response carried no readable time_log array" };
  }

  const planned = JSON.parse(plannedJson) as unknown[];
  if (parsed.length !== planned.length) {
    return {
      kind: "neighbour-changed",
      detail: `expected ${planned.length} entr(ies), response has ${parsed.length}`,
    };
  }
  for (let i = 0; i < parsed.length; i++) {
    if (i === index) continue;
    if (JSON.stringify(parsed[i]) !== JSON.stringify(planned[i])) {
      return { kind: "neighbour-changed", detail: `entry ${i} differs from the plan` };
    }
  }

  const target = parsed[index];
  const want = Array.isArray(planned[index]) ? (planned[index] as unknown[]) : [planned[index]];
  if (
    !Array.isArray(target) ||
    target.length !== want.length ||
    target.some((slot, s) => canonSlot(slot) !== canonSlot(want[s]))
  ) {
    return {
      kind: "edit-not-applied",
      requested: JSON.stringify(planned[index]),
      stored: JSON.stringify(target),
    };
  }
  return { kind: "verified" };
}

/**
 * Decide whether an entry edit may proceed, without touching the network.
 *
 * Entries carry no identifier upstream — identity is their position in the
 * stored array — so a stale index would silently edit the wrong span. Callers
 * pass the start they observed as expect_start; a mismatch refuses instead of
 * guessing, and lists the current entries so the caller can re-address.
 */
export function planTimeEntryUpdate(args: {
  index: number;
  expect_start?: number;
  changes: EntryChanges;
  storedLog: unknown;
}):
  | { ok: true; json: string; before: unknown[]; after: unknown[]; changed: string[] }
  | { ok: false; error: string; entries?: string } {
  const { index, expect_start, changes, storedLog } = args;

  const listEntries = (): string => {
    try {
      const parsed = JSON.parse(typeof storedLog === "string" ? storedLog : "");
      if (!Array.isArray(parsed)) return "";
      return parsed
        .map((item, i) => {
          if (!Array.isArray(item)) return `index ${i} -> unreadable`;
          const end = item[1] === "" || item[1] === undefined || item[1] === null ? "(running)" : item[1];
          return `index ${i} -> start ${item[0]}, end ${end}`;
        })
        .join("\n");
    } catch {
      return "";
    }
  };

  // Check staleness against the raw array BEFORE any change is validated, so a
  // wrong index never reaches the patch step even when its fields look valid.
  if (expect_start !== undefined) {
    let parsed: unknown;
    try {
      parsed = typeof storedLog === "string" ? JSON.parse(storedLog) : storedLog;
    } catch {
      parsed = undefined;
    }
    const entry = Array.isArray(parsed) ? parsed[index] : undefined;
    const found = Array.isArray(entry) ? Number(entry[0]) : NaN;
    if (found !== expect_start) {
      return {
        ok: false,
        error:
          `expected start ${expect_start} at index ${index}, found ${Number.isFinite(found) ? found : "nothing readable"} — ` +
          `the log shifted under you; re-read the task (get-task) and re-address`,
        entries: listEntries() || undefined,
      };
    }
  }

  const result = patchTimeLogEntry(storedLog, index, changes);
  if (!result.ok) {
    const entries = result.error.includes("out of range") ? listEntries() : undefined;
    return { ok: false, error: result.error, entries };
  }
  return result;
}

const UpdateTimeEntryTool = createTool(
  "update-time-entry",
  "Change one field of ONE existing time-log entry without resending the whole log. Reads the task, patches the entry at the given index (from get-task's 'Time log stored values' block), and writes back the full array built from live data — neighbouring entries are preserved byte-for-byte. Pass expect_start (the entry's start epoch as read) to refuse if the log shifted since you read it. Requires operator approval via INVOICE_NINJA_ALLOWED_TOOLS.",
  {
    id: z.string().describe("The hashed task ID"),
    index: z.number().int().min(0).describe("0-based entry index as shown by get-task"),
    expect_start: z
      .number()
      .int()
      .optional()
      .describe("Unix-second start you observed for this entry; refuses on mismatch. Cannot disambiguate entries sharing an identical start — check the listing when that is possible."),
    start: z.number().int().optional().describe("New start in unix seconds"),
    end: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe("New end in unix seconds; null marks the entry running again"),
    note: z.string().optional().describe("New note text for this entry"),
    billable: z.boolean().optional().describe("New billable flag for this entry"),
  },
  async ({ id, index, expect_start, ...changeFields }) => {
    const changes: EntryChanges = {};
    if (changeFields.start !== undefined) changes.start = changeFields.start;
    if (changeFields.end !== undefined) changes.end = changeFields.end;
    if (changeFields.note !== undefined) changes.note = changeFields.note;
    if (changeFields.billable !== undefined) changes.billable = changeFields.billable;

    if (Object.keys(changes).length === 0) {
      return {
        content: [
          { type: "text" as const, text: "Nothing to change: supply at least one of start, end, note, billable." },
        ],
        isError: true,
      };
    }

    const current = await apiGet<{ data: Record<string, unknown> }>(`/tasks/${id}`);
    if (current.isError) {
      return {
        content: [{ type: "text" as const, text: `Refusing to update: could not read the task (${current.error}).` }],
        isError: true,
      };
    }

    const existing = current.result.data;
    const planned = planTimeEntryUpdate({ index, expect_start, changes, storedLog: existing.time_log });
    if (!planned.ok) {
      const lines = [`Refusing to update: ${planned.error}.`];
      if (planned.entries) lines.push("", "Current entries:", `  ${planned.entries.split("\n").join("\n  ")}`);
      return { content: [{ type: "text" as const, text: lines.join("\n") }], isError: true };
    }

    // The carry-over rules (number, rate, client_id borrow, note policy for a
    // supplied log) are exactly update-task's, so reuse them rather than fork.
    const { body } = buildUpdateTaskBody(existing, { time_log: planned.json });
    const originalLog = typeof existing.time_log === "string" ? existing.time_log : "";

    const beforeTotal = totalSeconds(originalLog);
    const response = await apiPut<{ data: Record<string, unknown> }>(`/tasks/${id}`, body);
    if (response.isError) {
      return {
        content: [{ type: "text" as const, text: `Error updating task: ${response.error}` }],
        isError: true,
      };
    }

    const verdict = evaluateTimeEntryWrite(planned.json, index, response.result.data.time_log);

    // Anything that is not a proven-clean write rolls the original log back.
    // A silent neighbour rewrite or an unproven state here would be unrecoverable.
    if (verdict.kind === "neighbour-changed" || verdict.kind === "unverifiable") {
      const restoreBody = buildUpdateTaskBody(existing, { time_log: originalLog }).body;
      const restore = await apiPut<{ data: Record<string, unknown> }>(`/tasks/${id}`, restoreBody);
      let restoredConfirmed = false;
      if (!restore.isError) {
        const check = await apiGet<{ data: Record<string, unknown> }>(`/tasks/${id}`);
        if (!check.isError) {
          restoredConfirmed = canonicalEquals(String(check.result.data.time_log ?? ""), originalLog);
        }
      }
      const why =
        verdict.kind === "unverifiable"
          ? `the write could not be verified (${verdict.detail})`
          : `a neighbouring entry changed (${verdict.detail})`;
      return {
        content: [
          {
            type: "text" as const,
            text:
              `ABORTED: ${why}. ` +
              (restore.isError
                ? `RESTORE FAILED — READ THE TASK IMMEDIATELY (get-task) AND REPORT TO THE OPERATOR; do not retry blindly.`
                : restoredConfirmed
                  ? "The original time log was restored and read back equal; nothing was lost. Re-read the task and investigate before retrying."
                  : "A restore was sent and the API accepted it, but the read-back could not confirm it — VERIFY WITH get-task BEFORE ANY FURTHER WRITE."),
          },
        ],
        isError: true,
      };
    }

    if (verdict.kind === "edit-not-applied") {
      return {
        content: [
          {
            type: "text" as const,
            text:
              `WRITE REJECTED BY VERIFICATION: the request asked for entry ${index} to become ${verdict.requested}, ` +
              `but the task now stores ${verdict.stored}. Neighbouring entries are intact; the intended change did not land. ` +
              `Re-read the task (get-task) and inspect before retrying.`,
          },
        ],
        isError: true,
      };
    }

    // Verified: report the per-field diff plus totals from the plan's own arrays.
    const beforeEntry = Array.isArray(planned.before[index]) ? (planned.before[index] as unknown[]) : [];
    const afterEntry = Array.isArray(planned.after[index]) ? (planned.after[index] as unknown[]) : [];
    const slotOf: Record<string, number> = { start: 0, end: 1, note: 2, billable: 3 };
    const show = (v: unknown) => (v === "" ? '""' : String(v));
    const diffs = planned.changed.map((field) => {
      const slot = slotOf[field];
      const running = field === "end" && changes.end === null ? " (running)" : "";
      return `  ${field}: ${show(beforeEntry[slot])} -> ${show(afterEntry[slot])}${running}`;
    });
    const afterTotal = totalSeconds(response.result.data.time_log);
    const timesChanged = planned.changed.includes("start") || planned.changed.includes("end");
    const lines = [
      `Entry updated and verified.\nTask: ${id}\nIndex: ${index}\nChanged:`,
      ...diffs,
      `Entries: ${parseCount(response.result.data.time_log)}`,
      timesChanged
        ? `Logged total: ${formatDuration(afterTotal)} (${beforeTotal}s -> ${afterTotal}s, changed by this edit)`
        : `Logged total: ${formatDuration(afterTotal)} (${afterTotal}s, unchanged)`,
      "Neighbouring entries compared semantically; storage may canonicalise JSON spacing.",
    ];

    return { content: [{ type: "text" as const, text: lines.join("\n") }] };
  },
);

function parseCount(raw: unknown): number {
  try {
    const parsed = JSON.parse(typeof raw === "string" ? raw : "");
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

function canonicalEquals(a: string, b: string): boolean {
  try {
    const pa = JSON.parse(a) as unknown[];
    const pb = JSON.parse(b) as unknown[];
    if (!Array.isArray(pa) || !Array.isArray(pb) || pa.length !== pb.length) return false;
    return pa.every((entry, i) => {
      const ea = Array.isArray(entry) ? entry : [entry];
      const eb = Array.isArray(pb[i]) ? (pb[i] as unknown[]) : [pb[i]];
      return ea.length === eb.length && ea.every((slot, s) => canonSlot(slot) === canonSlot(eb[s]));
    });
  } catch {
    return false;
  }
}

export default UpdateTimeEntryTool;