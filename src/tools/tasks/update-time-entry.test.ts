import { test } from "node:test";
import assert from "node:assert/strict";
import { planTimeEntryUpdate } from "./update-time-entry.tool.js";

const STORED = '[[100,200,"first",true],[300,400,"second",false]]';

test("happy path flips billable and reports before/after/changed", () => {
  const result = planTimeEntryUpdate({ index: 1, changes: { billable: true }, storedLog: STORED });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.json, '[[100,200,"first",true],[300,400,"second",true]]');
  assert.deepEqual(result.changed, ["billable"]);
  assert.deepEqual(result.before[1], [300, 400, "second", false]);
  assert.deepEqual(result.after[1], [300, 400, "second", true]);
});

test("a matching expect_start proceeds", () => {
  const result = planTimeEntryUpdate({
    index: 0,
    expect_start: 100,
    changes: { note: "renamed" },
    storedLog: STORED,
  });
  assert.equal(result.ok, true);
});

test("a mismatched expect_start refuses and lists the entries with their starts", () => {
  const result = planTimeEntryUpdate({
    index: 0,
    expect_start: 999,
    changes: { billable: true },
    storedLog: STORED,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /expected start 999 .*found/i);
  assert.match(result.entries!, /index 0 -> start 100/);
  assert.match(result.entries!, /index 1 -> start 300/);
});

test("empty changes refuse", () => {
  const result = planTimeEntryUpdate({ index: 0, changes: {}, storedLog: STORED });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /nothing to change/i);
});

test("an out-of-range index refuses", () => {
  const result = planTimeEntryUpdate({ index: 7, changes: { billable: true }, storedLog: STORED });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /out of range/);
  assert.match(result.entries!, /index 1 -> start 300/);
});

for (const bad of ["", "[]", "garbage"]) {
  test(`a missing or unreadable log (${JSON.stringify(bad)}) refuses`, () => {
    const result = planTimeEntryUpdate({ index: 0, changes: { billable: true }, storedLog: bad });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.error, /no readable time log/i);
  });
}