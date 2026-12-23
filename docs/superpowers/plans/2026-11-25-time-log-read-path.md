# Time-log read path + surgical entry updates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a caller read the stored time-log entries verbatim (integer epochs, full notes, billable flags, entry indices) and change one field of one entry without resending or risking its neighbours.

**Architecture:** A pure patch function operates on the *raw* parsed JSON array so untouched entries keep their exact elements; a new `update-time-entry` tool reads the task server-side, patches by index, PUTs the rebuilt array through the existing carry-over rules in `buildUpdateTaskBody`, then re-reads and verifies only the addressed entry differs (restoring the original log if anything else moved). `get-task` gains a verbatim read block.

**Tech Stack:** TypeScript, Zod v4, MCP SDK, node:test (via `pnpm test`).

**Spec:** `docs/superpowers/specs/2026-11-25-time-log-read-path-design.md`

## Global Constraints

- Node >= 22; no new runtime dependencies. pnpm 9.15.9 (`packageManager` pinned; never rewrite the lockfile).
- Tests run with `pnpm test` (compiles `src/**` incl. tests to `dist-test/`, runs `node --test`).
- Conventional commits (`feat(tasks): …`) — release-please drives versions.
- No code path may alter a time-log entry it was not asked to touch. Byte equality is asserted on compact-JSON input, which is what the instance and web UI store.
- Never print or commit the API token. Secrets come from `kubectl -n invoiceninja get secret invoiceninja-mcp`; URL from ConfigMap `invoiceninja-globals`.
- Guard stays default-deny for every mutation, including the new one.

## Review Focus

- A task whose stored `time_log` is a two-element pair `[start, end]` — patching another entry must not expand it into four elements. Pinned in Task 2.
- A running timer (`end === ""`) — patching its `billable` must keep `""`, not turn it into `null`/`0`. Pinned in Task 2.
- An entry with an absent slot-3 (`billable`) — patching a neighbour must leave it absent, not materialise `true`. Pinned in Task 2.
- Non-compact stored JSON (whitespace/newlines) — the write is canonicalised; semantic equality must hold and the tool must not claim byte equality it cannot guarantee. Pinned in Task 2 (semantic test) and Task 3 (response wording).
- `expect_start` naming the wrong entry — must refuse rather than edit whatever sits at that index. Pinned in Tasks 2 and 3.
- Notes containing quotes, newlines and multi-byte characters — must survive the PUT byte-exactly. Pinned empirically in Task 5.
- An out-of-range index — must refuse with the real entry count, not throw or write an empty log. Pinned in Task 2.

---

### Task 1: Verbatim read path in `get-task`

**Files:**
- Modify: `src/helpers/task-time.ts` (add `formatStoredTimeLog`)
- Modify: `src/tools/tasks/get-task.tool.ts` (append the block to the rendered body)
- Create: `src/helpers/task-time.test.ts`

**Interfaces:**
- Consumes: existing `parseTimeLog(raw: unknown): TimeLogEntry[]`.
- Produces: `formatStoredTimeLog(raw: unknown): string` — used by `get-task` and referenced by later tasks' docs.

- [ ] **Step 1: Write the failing test** in `src/helpers/task-time.test.ts`:

```ts
test("formatStoredTimeLog prints the stored string verbatim plus an index map", () => {
  const raw = '[["a,b","c",{d},e],["f",{g},"h",[i]]]' // placeholders replaced below
});
```

Use these concrete cases instead of the placeholder above:

- `"[100,200,\"say \\\"hi\\\"\",false]"` → output contains the input string exactly (verbatim line), and a line `index 0 -> start 100, end 200`.
- `"[[100,200],[300,400,\"n\"]]"` (two-element pairs) → `index 0 -> start 100, end 200` and `index 1 -> start 300, end 400`; nothing invented for missing slots.
- `""`, `"[]"`, `"not json"` → `"none"`.
- A running entry `[100,"","x",true]` → `index 0 -> start 100, end (running)`.

Assertions: `assert.equal(lines[lineStartingWith("raw:")], "raw: " + input)` proves verbatim; index lines matched individually.

- [ ] **Step 2: Run test to verify it fails** — `pnpm test`, expect failure on missing export.
- [ ] **Step 3: Implement `formatStoredTimeLog`** in `src/helpers/task-time.ts`:

```ts
export function formatStoredTimeLog(raw: unknown): string
```

Returns `"none"` when `parseTimeLog` yields no entries; otherwise `index N -> start S, end E|(running)` lines followed by `raw: <the stored string, unaltered>`. Reuse the existing `stamp`-style clarity but emit **unix seconds**, not ISO — epochs are the point. Take `raw` as the exact string received; if it is not a string, fall back to `JSON.stringify(parseTimeLog(raw))` for the raw line.

- [ ] **Step 4: Wire into `get-task`**: after the existing human-readable `Time log (...)` block, append `"\nTime log stored values:\n  " + formatStoredTimeLog(t.time_log)` indented consistently with surrounding blocks. Extend the tool description: "…including the stored time_log verbatim (unix-second epochs, full notes, billable flags)."
- [ ] **Step 5: Run `pnpm test`** — all pass, including pre-existing suites.
- [ ] **Step 6: Commit** — `git add src/helpers/task-time.ts src/helpers/task-time.test.ts src/tools/tasks/get-task.tool.ts && git commit -m "feat(tasks): return stored time-log entries verbatim from get-task"`

---

### Task 2: Pure patch core with byte-preserving semantics

**Files:**
- Create: `src/helpers/time-log-patch.ts`
- Create: `src/helpers/time-log-patch.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks (works on raw strings; may import nothing from `task-time.ts` to stay independent of its normalising parser — this independence is the point).
- Produces:
  - `interface EntryChanges { start?: number; end?: number | null; note?: string; billable?: boolean }`
  - `type PatchResult = { ok: true; json: string; before: unknown[]; after: unknown[]; changed: string[] } | { ok: false; error: string }`
  - `function patchTimeLogEntry(raw: unknown, index: number, changes: EntryChanges): PatchResult`
  - `function onlyEntryDiffers(baselineJson: string, candidateJson: string, index: number): boolean`

- [ ] **Step 1: Write the failing tests** in `src/helpers/time-log-patch.test.ts`:

1. `flipping billable leaves every other byte identical`: baseline compact `[[100,200,"a",true],[300,400,"b",true]]`; patch index 1 `{billable:false}`; assert `result.json === '[[100,200,"a",true],[300,400,"b",false]]'` and `result.changed` is `["billable"]`.
2. `an untouched two-element pair stays two elements`: baseline `[[100,200],[300,400,"b",true]]`; patch index 1 `{billable:false}`; assert result parses to `[[100,200],[300,400,"b",false]]` and `JSON.stringify` shows no added `""`/`true` on entry 0.
3. `an absent billable slot on a neighbour stays absent`: baseline `[[100,200,"a"]]`; patch index 0 `{note:"a2"}`; assert entry stays length 1.
4. `a running timer keeps its empty end`: baseline `[[100,"","x",true]]`; patch `{billable:false}`; assert entry is `[100,"","x",false]`.
5. `setting end to null writes an empty string`: patch `{end:null}` → slot becomes `""`.
6. `changing start and end reports both fields`: `changed` is `["start","end"]`.
7. `an out-of-range index refuses and names the count`: index 5 on a 2-entry log → `ok:false`, error matches `/2 entr/`.
8. `an empty or unparseable log refuses`: `""`, `"[]"`, `"garbage"` → `ok:false`.
9. `no changes given refuses`: `{}` → `ok:false`, error matches `/nothing to change/i`.
10. `non-compact input is canonicalised but semantically identical`: baseline `'[\n  [100,200,"a",true]\n]'`; assert `result.json` is compact and `deepStrictEqual(JSON.parse(result.json)[0], [100,200,"a",true])`.
11. `notes with quotes, newlines and emoji survive`: note `'line1\n"quoted" é 🚀'`; assert `JSON.parse(result.json)[0][2]` deep-equals the original note.
12. `onlyEntryDiffers`: true when two logs differ solely at the given index; false when any other element differs, when lengths differ, or when the same index differs in a different slot. Cover a differing *slot* within the same index (e.g. note vs billable) as `true` — the index is the address, not the slot.

- [ ] **Step 2: Run tests to verify they fail** — `pnpm test`.
- [ ] **Step 3: Implement `src/helpers/time-log-patch.ts`.** Approach: `JSON.parse` the raw string; require an array of arrays; bound-check `index`; copy the target entry with `[...entry]` and assign only the supplied slots (`end === null` → `""`); replace the array element with the copy; `JSON.stringify` the whole array. Untouched elements are the same object references, so serialisation reproduces them exactly. Build `changed` in fixed order `start, end, note, billable`. `end` accepts a finite number or `null`; reject non-finite numbers.
- [ ] **Step 4: Run tests to verify they pass.**
- [ ] **Step 5: Commit** — `feat(tasks): add byte-preserving time-log entry patch core`

---

### Task 3: `update-time-entry` tool + guard

**Files:**
- Create: `src/tools/tasks/update-time-entry.tool.ts`
- Create: `src/tools/tasks/update-time-entry.test.ts`
- Modify: `src/tools/tasks/index.ts` (register)
- Modify: `src/helpers/guard.ts` (add to `DEFAULT_DENIED`)
- Modify: `src/helpers/guard.test.ts` (assert refusal by default and unblock by name)
- Modify: `src/tools/tasks/update-task.tool.ts` (schema text points single-entry edits at the new tool)

**Interfaces:**
- Consumes: `patchTimeLogEntry`, `EntryChanges`, `onlyEntryDiffers` (Task 2); `buildUpdateTaskBody` (existing, exported from `update-task.tool.ts`); `apiGet`/`apiPut`.
- Produces: tool named `update-time-entry`, args `{ id: string; index: number; expect_start?: number; start?: number; end?: number|null; note?: string; billable?: boolean }`. Registered in `TaskTools`.

- [ ] **Step 1: Write failing guard tests** — extend `guard.test.ts`: the default-denial loop includes `update-time-entry`; an `INVOICE_NINJA_ALLOWED_TOOLS="update-time-entry"` run allows it while `delete-task` stays refused.
- [ ] **Step 2: Run to verify failure**; add `"update-time-entry"` to `DEFAULT_DENIED` in `guard.ts` with a comment tying it to the task-mutation rationale (it rewrites the log, so it bills).
- [ ] **Step 3: Write failing tool-core tests** in `update-time-entry.test.ts`. Extract the pure decision into an exported function so it needs no instance:

```ts
export function planTimeEntryUpdate(args: {
  index: number;
  expect_start?: number;
  changes: EntryChanges;
  storedLog: unknown;
}): { ok: true; json: string; before: unknown[]; after: unknown[]; changed: string[] }
  | { ok: false; error: string; entries?: string }
```

Test cases: happy path flips `billable` and returns `json`/`before`/`after`/`changed`; `expect_start` matching proceeds; `expect_start` mismatch refuses with an error matching `/expected start .* found/` and an `entries` listing carrying each index with its start; empty `changes` refuses; out-of-range refuses; non-string/empty log refuses.
- [ ] **Step 4: Run to verify failure**, then implement `planTimeEntryUpdate` on top of `patchTimeLogEntry` (parse `storedLog` with a local strict parser — no normalisation — and feed the raw string to `patchTimeLogEntry`).
- [ ] **Step 5: Implement the tool handler** in `update-time-entry.tool.ts`:
  1. Collect change fields; if none present, return `isError` "nothing to change".
  2. `apiGet('/tasks/'+id)`; on error refuse (reuse the wording style of `update-task`).
  3. `planTimeEntryUpdate({ index, expect_start, changes, storedLog: current.result.data.time_log })`; on failure return the error plus the entry listing when present.
  4. `buildUpdateTaskBody(current.result.data, { time_log: planned.json })` — this supplies `number`, `rate` and the `client_id` borrow rule for free.
  5. `apiPut('/tasks/'+id, body)`.
  6. Verify: parse the PUT response's `time_log`; if `!onlyEntryDiffers(planned.json, returnedJson, index)` **and** the returned log is parseable, PUT the original `current.result.data.time_log` back and return an `isError` result stating that a neighbour changed unexpectedly and the original log was restored. Otherwise report success.
  7. Response text: task id, `entry N`, the diff `field: old → new`, `entries: M`, totals before/after in seconds via `totalSeconds`, and — because canonicalisation is possible — the line `neighbouring entries compared semantically; storage may canonicalise JSON spacing`. When `changed` includes `start` or `end`, state that totals therefore change.
- [ ] **Step 6: Register** the tool in `src/tools/tasks/index.ts` after `UpdateTaskTool`.
- [ ] **Step 7: Point `update-task` at it.** In `update-task.tool.ts`, extend the `time_log` description: changing one field of one existing entry should use `update-time-entry` instead of resending the array; note that a supplied log is stored as sent (no note filling).
- [ ] **Step 8: Run `pnpm test`** — green; `pnpm run build` succeeds.
- [ ] **Step 9: Commit** — `feat(tasks): add update-time-entry for surgical time-log edits`

---

### Task 4: Documentation

**Files:**
- Modify: `specs/tasks.md`
- Modify: `README.md` (tool list)
- Modify: `CLAUDE.md` (tool count/category line)

**Interfaces:** consumes the shipped behaviour from Tasks 1–3.

- [ ] **Step 1: Add a "Reading the ledger, exactly" subsection to `specs/tasks.md`** covering: `get-task` now returns stored entries verbatim with indices; `update-time-entry` is the way to change one field of one entry; index identity is positional and `expect_start` guards staleness; `time_log` on `update-task` remains whole-array replacement; canonicalisation caveat (semantics preserved, whitespace may normalise); the note-truncation finding filled in by Task 5.
- [ ] **Step 2: Document status-vs-billable**: task status changes neither set nor clear entry `billable` flags — verified observation, so fixing labels is a deliberate `update-time-entry` call.
- [ ] **Step 3: README/CLAUDE.md**: add `update-time-entry` to the tool list; correct the tool count in `CLAUDE.md` to the real registered count (`grep -c createTool src/tools/**/*.tool.ts`).
- [ ] **Step 4: Commit** — `docs(tasks): describe the time-log read path and surgical updates`

---

### Task 5: Live verification of the acceptance criteria (throwaway task, then teardown)

**Files:** none committed (findings recorded in Task 4's spec section; scratch script written under `/tmp`).

**Interfaces:** consumes the built `dist/` and the live instance credentials from the cluster.

- [ ] **Step 1: Load credentials without printing them.** `TOKEN=$(kubectl -n invoiceninja get secret invoiceninja-mcp -o jsonpath='{.data.INVOICE_NINJA_API_TOKEN}' | base64 -d)`; resolve `INVOICE_NINJA_URL` from ConfigMap `invoiceninja-globals`. Echo booleans, never values.
- [ ] **Step 2: `pnpm run build`**, then run a `/tmp` script that exercises the acceptance criterion end to end through the real tool handlers where practical:
  1. Create a task whose `time_log` holds three entries with known epochs, including a note containing `"\n` , quotes and an emoji, and one non-billable entry.
  2. `GET` it back; assert the returned epochs equal the created ones and the note is byte-equal (**this answers the truncation question** — record whether long notes round-trip intact, and at what length it breaks if it does).
  3. Flip only `billable` on entry 0 via `update-time-entry`; assert totals are unchanged and every other entry is semantically identical.
  4. Exercise refusals: out-of-range index, mismatched `expect_start`.
- [ ] **Step 3: Delete the throwaway task** (`DELETE /tasks/{id}` directly, as the guard'd tools are irrelevant here) and confirm it is gone.
- [ ] **Step 4: Record findings** in `specs/tasks.md` (truncation answer, verification date, outcome) and commit alongside any correction the live run forces.
- [ ] **Step 5: Report** the empirical result, including anything the report's author could not confirm from the client.

---

## Post-implementation (not part of code review)

Push `master`, let release-please cut the release and publish the image, then bump the pinned tag in `kubernetes/manifests/apps/invoiceninja/base/deployment-mcp.yml` (with its explanatory comment) and let ArgoCD converge. Confirm the pod runs the new build before calling it done.