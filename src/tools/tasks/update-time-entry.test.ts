import { test } from "node:test";
import assert from "node:assert/strict";
import { planTimeEntryUpdate, evaluateTimeEntryWrite } from "./update-time-entry.tool.js";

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
// ---- post-write verdict (fix pass: unverified success was the gap) ----

test("a response matching the plan verifies", () => {
  const v = evaluateTimeEntryWrite('[[100,200,"a",false]]', 0, '[[100,200,"a",false]]');
  assert.equal(v.kind, "verified");
});

test("an end written as \"\" returning as 0 counts as applied (measured normalization)", () => {
  const v = evaluateTimeEntryWrite('[[100,"","a",true]]', 0, '[[100,0,"a",true]]');
  assert.equal(v.kind, "verified");
});

test("a moved neighbour is caught", () => {
  const v = evaluateTimeEntryWrite('[[100,200,"a",true],[300,400,"b",true]]', 0, '[[100,200,"a",false],[300,999,"b",true]]');
  assert.equal(v.kind, "neighbour-changed");
});

test("a dropped entry is caught as neighbour-changed", () => {
  const v = evaluateTimeEntryWrite('[[100,200,"a",true],[300,400,"b",true]]', 1, '[[100,200,"a",true]]');
  assert.equal(v.kind, "neighbour-changed");
});

test("an edit the server did not apply is reported, not blessed", () => {
  assert.equal(evaluateTimeEntryWrite('[[100,200,"a",false]]', 0, '[[100,200,"a",false]]').kind, "verified");
  const w = evaluateTimeEntryWrite('[[100,200,"a",true]]', 0, '[[100,200,"a",false]]');
  assert.equal(w.kind, "edit-not-applied");
  if (w.kind !== "edit-not-applied") return;
  assert.match(w.requested, /true/);
  assert.match(w.stored, /false/);
});

for (const bad of [undefined, null, "garbage", {}, 42]) {
  test(`a ${JSON.stringify(bad ?? "undefined")} response log is unverifiable, never silent success`, () => {
    const v = evaluateTimeEntryWrite('[[100,200,"a",true]]', 0, bad);
    assert.equal(v.kind, "unverifiable");
  });
}
