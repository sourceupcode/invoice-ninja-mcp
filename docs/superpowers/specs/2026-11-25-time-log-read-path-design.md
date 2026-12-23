# Design: read path for stored time-log entries + surgical entry updates

## Intent

`update-task` accepts `time_log` as a whole-array replacement of `[start, end, note, billable]`
entries in unix seconds, but nothing the server returns contains those values. Every read surface
renders minute-rounded spans with no epochs (`describeTimeLog`) or an aggregate total only
(`list-tasks`, `list-invoice-tasks`). The write schema is therefore more precise than anything
readable back, so correcting one field of one existing entry means reconstructing the whole array
from renders that are lossy by construction.

A real record proves the loss is not cosmetic: task `xYRdG50aDz` reports a 38,943 s total while its
eight rendered spans sum to 38,940 s. Three seconds are invisible. Rebuilding from renders shifts
every boundary on a task attached to an issued invoice, and because `time_log` replaces the log
whole, there is no per-entry undo short of `delete-task`.

The consequence is that fixing an entry's `billable` flag — which does not follow task status, so
`Done` tasks keep entries labelled non-billable while their hours were billed through line items —
is not possible. Either fabricate timestamps or leave known-wrong data. That is the gap this closes.

Goal: a caller can read the true stored entries, change one field of one entry, and write it back
with every other byte identical.

Non-goals: `delete-invoice-item` (separate follow-up), changing what task status means for
`billable`, changing how totals are computed.

## Constraints

- **No data loss.** Any code path that writes a log must be provably unable to drop or alter an
  entry it was not asked to touch.
- Invoice Ninja v5 `PUT /tasks/{id}` treats omitted fields as "write the absence": omitting
  `time_log` empties the log. So every write still sends the full array. Safety comes from building
  that array from a fresh server-side read, not from partial payloads.
- Time-log entries carry **no identifier**. They are positional arrays; identity is index.
- The guard default-denies task mutations, and that stays: this adds capability, not permission.

## Approach

Three options were considered.

**A. Read-only passthrough (report item 1 alone).** Emit the stored entries verbatim and let
callers rebuild the array themselves. Rejected as the whole fix: it leaves every correction a
full-array rewrite by an LLM, which is exactly the shape that clobbers a neighbour. Necessary but
not sufficient — kept, as its output feeds the surgery tool.

**B. Surgical single-entry update tool (report item 2).** Chosen. A new tool takes a task id, an
entry index, and only the fields being changed. It reads the task itself, patches that one entry in
the parsed structure, re-serialises the *entire* array, and PUTs it. Callers never supply neighbour
data, so omission-by-accident cannot happen. Matches the precedent already set by `add-invoice-line`
and `update-invote-item`: read-modify-write inside the tool.

**C. Change the wire format / upstream API.** Out of reach; we do not control the instance.

### Byte preservation

Re-serialising from the typed `TimeLogEntry` shape would normalise what it did not read: absent
`billable` → `true`, `""` end → `null`, missing note slot → `""`. That silently rewrites neighbouring
entries' bytes and breaks the acceptance criterion. So the patcher works on the **raw parsed array**,
replacing only the addressed entry's slots and leaving every other element reference untouched.
Untouched entries round-trip byte-identically because they are the same objects.

Two consequences carried into the tests: a patch must not fill notes, and a patch must not expand
`[start, end]` pairs into four-element entries. Only the addressed entry changes shape.

### Stale index

Index identity is unsafe across a gap between reading and writing: if the log gains or loses an
entry in between, index N now names a different span. Mitigated by an optional `expect_start`
argument — pass the unix start you observed and the tool refuses rather than editing the wrong
entry. The refusal message lists current entries with their indices so the caller can re-address.

### Truncation of long notes

Independently unresolved: whether `note` survives a write byte-exactly at length. If it truncates,
even an epochs-only read makes naive rebuilds unsafe, and this needs saying in the schema text.
Rather than guess, verify empirically against the live instance with a throwaway task carrying a
long multi-byte note, compare on read-back, then delete it. Record the finding in `specs/tasks.md`
and state it in the tool description either way.

## What gets built

1. `get-task` gains a machine-readable block: each stored entry as `[start,end,note,billable]` with
   integer epochs, verbatim, alongside the existing human rendering. Totals stay as-is.
2. New `update-time-entry` tool: `{ id, index, expect_start?, start?, end?, note?, billable? }`.
   Pure core (patch function) tested without an instance; HTTP shell around it. Guarded by name.
3. `specs/tasks.md` documents the read path, the replacement semantics, and the truncation finding.
4. Live verification of the acceptance criteria on a throwaway task, then teardown.

## Verification bar

Acceptance: create a task with known epochs, read back identical start/end values, rewrite the log
changing only `billable`, and get a result byte-equal apart from that field with totals unchanged.
Plus: unit tests covering empty-note preservation, two-element-pair preservation, running-timer
preservation, out-of-range refusal, and stale-`expect_start` refusal. Plus: no existing test regresses.

## Labels

enhancement, data-loss-risk, api-parity