import { z } from "zod";
import { createTool } from "../../helpers/create-tool.js";
import { apiGet, apiPut } from "../../client/api-client.js";
import { formatDuration, totalSeconds } from "../../helpers/task-time.js";
import {
  type EntryChanges,
  patchTimeLogEntry,
  onlyEntryDiffers,
} from "../../helpers/time-log-patch.js";
import { buildUpdateTaskBody } from "./update-task.tool.js";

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
      .describe("Unix-second start you observed for this entry; refuses on mismatch"),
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

    const returnedLog = response.result.data.time_log;

    // Verification: prove the write touched only the addressed entry. If any
    // other element moved, put the original log back and say so — a silent
    // neighbour rewrite here would be unrecoverable data loss.
    if (typeof returnedLog === "string" && !onlyEntryDiffers(planned.json, returnedLog, index)) {
      const restore = await apiPut<{ data: Record<string, unknown> }>(`/tasks/${id}`, {
        ...buildUpdateTaskBody(existing, { time_log: originalLog }).body,
        time_log: originalLog,
      });      const restored = !restore.isError;
      return {
        content: [
          {
            type: "text" as const,
            text:
              `ABORTED: the written log differs from the plan outside entry ${index}. ` +
              (restored
                ? "The original time log was restored; nothing was lost. Re-read the task and investigate before retrying."
                : "RESTORE FAILED — READ THE TASK IMMEDIATELY (get-task) AND REPORT TO THE OPERATOR; do not retry blindly."),
          },
        ],
        isError: true,
      };
    }

    const afterEntry = parseReturnedEntry(returnedLog, index);
    const afterTotal = totalSeconds(returnedLog);
    const lines = [
      `Entry updated.\nTask: ${id}\nIndex: ${index}`,
      `Changed ${planned.changed.join(", ")}`,
      afterEntry ? `Now stored as: ${afterEntry}` : undefined,
      `Entries: ${parseCount(returnedLog)}`,
      `Logged total: ${formatDuration(afterTotal)} (${afterTotal}s${changedTimes(planned.changed) ? ", changed by this edit" : `, unchanged (was ${beforeTotal}s)`})`,
      "Neighbouring entries compared semantically; storage may canonicalise JSON spacing.",
    ].filter(Boolean) as string[];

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

function parseReturnedEntry(raw: unknown, index: number): string | undefined {
  try {
    const parsed = JSON.parse(typeof raw === "string" ? raw : "");
    if (Array.isArray(parsed) && Array.isArray(parsed[index])) return JSON.stringify(parsed[index]);
  } catch {
    /* reported below via counts */
  }
  return undefined;
}

function changedTimes(changed: string[]): boolean {
  return changed.includes("start") || changed.includes("end");
}

export default UpdateTimeEntryTool;