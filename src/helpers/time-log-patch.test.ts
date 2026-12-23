import { test } from "node:test";
import assert from "node:assert/strict";
import { patchTimeLogEntry, onlyEntryDiffers } from "./time-log-patch.js";

test("flipping billable leaves every other byte identical", () => {
  const baseline = '[[100,200,"a",true],[300,400,"b",true]]';
  const result = patchTimeLogEntry(baseline, 1, { billable: false });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.json, '[[100,200,"a",true],[300,400,"b",false]]');
  assert.deepEqual(result.changed, ["billable"]);
});

test("an untouched two-element pair stays two elements", () => {
  const baseline = "[[100,200],[300,400,\"b\",true]]";
  const result = patchTimeLogEntry(baseline, 1, { billable: false });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(JSON.parse(result.json), [[100, 200], [300, 400, "b", false]]);
  assert.doesNotMatch(result.json, /,\[\]|\[\d+,\d+,"",true\]/, "entry 0 gained no slots");
});

test("an absent billable slot on the patched entry is not materialised by an unrelated change", () => {
  const baseline = '[[100,200,"a"],[300,400,"b"]]';
  const result = patchTimeLogEntry(baseline, 0, { note: "a2" });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(JSON.parse(result.json), [[100, 200, "a2"], [300, 400, "b"]]);
  assert.equal((JSON.parse(result.json)[0] as unknown[]).length, 3, "no fourth slot invented");
});

test("a running timer keeps its empty end when only billable changes", () => {
  const result = patchTimeLogEntry('[[100,"","x",true]]', 0, { billable: false });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(JSON.parse(result.json), [[100, "", "x", false]]);
});

test("setting end to null writes an empty string", () => {
  const result = patchTimeLogEntry("[[100,200,\"x\",true]]", 0, { end: null });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(JSON.parse(result.json), [[100, "", "x", true]]);
});

test("changing start and end reports both fields in order", () => {
  const result = patchTimeLogEntry("[[100,200,\"x\",true]]", 0, { start: 150, end: 250 });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.changed, ["start", "end"]);
  assert.deepEqual(JSON.parse(result.json), [[150, 250, "x", true]]);
});

test("an out-of-range index refuses and names the count", () => {
  const result = patchTimeLogEntry("[[100,200],[300,400]]", 5, { billable: false });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /2 entr/);
});

for (const bad of ["", "[]", "garbage"]) {
  test(`an empty or unparseable log (${JSON.stringify(bad)}) refuses`, () => {
    const result = patchTimeLogEntry(bad, 0, { billable: false });
    assert.equal(result.ok, false);
  });
}

test("no changes given refuses", () => {
  const result = patchTimeLogEntry("[[100,200,\"x\",true]]", 0, {});
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /nothing to change/i);
});

test("non-compact input is canonicalised but semantically identical", () => {
  const result = patchTimeLogEntry('[\n  [100,200,"a",true]\n]', 0, { billable: false });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.json, "[[100,200,\"a\",false]]", "compact output");
  assert.deepEqual(JSON.parse(result.json)[0], [100, 200, "a", false]);
});

test("notes with quotes, newlines and emoji survive the patch", () => {
  const note = 'line1\n"quoted" é 🚀';
  const baseline = JSON.stringify([[100, 200, note, true]]);
  const result = patchTimeLogEntry(baseline, 0, { billable: false });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual((JSON.parse(result.json)[0] as unknown[])[2], note);
});

test("writing billable onto a two-element pair extends it with an empty note, not null", () => {
  const result = patchTimeLogEntry("[[100,200],[300,400,\"b\",true]]", 0, { billable: false });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(JSON.parse(result.json), [[100, 200, "", false], [300, 400, "b", true]]);
  assert.doesNotMatch(result.json, /null/);
});

test("before and after carry the raw entries around the change", () => {
  const baseline = '[[100,200,"a",true],[300,400,"b",true]]';
  const result = patchTimeLogEntry(baseline, 1, { billable: false });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.before, [[100, 200, "a", true], [300, 400, "b", true]]);
  assert.deepEqual(result.after, [[100, 200, "a", true], [300, 400, "b", false]]);
});

test("rejects a non-finite numeric change instead of writing NaN-ish junk", () => {
  const result = patchTimeLogEntry("[[100,200,\"x\",true]]", 0, { start: Number.NaN });
  assert.equal(result.ok, false);
});

test("onlyEntryDiffers: true when the logs differ solely at the given index", () => {
  const a = '[[100,200,"a",true],[300,400,"b",true]]';
  const b = '[[100,200,"a",true],[300,400,"b",false]]';
  assert.equal(onlyEntryDiffers(a, b, 1), true);
  assert.equal(onlyEntryDiffers(a, b, 0), false);
});

test("onlyEntryDiffers: any slot within the addressed index may differ", () => {
  const a = '[[100,200,"a",true]]';
  const b = '[[100,200,"renamed",true]]';
  assert.equal(onlyEntryDiffers(a, b, 0), true);
});

test("onlyEntryDiffers: false when another entry differs", () => {
  const a = '[[100,200,"a",true],[300,400,"b",true]]';
  const longer = '[[100,200,"a",true],[300,400,"b",true],[999,1000]]';
  assert.equal(onlyEntryDiffers(a, longer, 0), false, "length change is never ok");
  const otherChanged = '[[999,200,"a",true],[300,400,"b",true]]';
  assert.equal(onlyEntryDiffers(a, otherChanged, 1), false, "a diff at index 0 is not allowed");
});

test("onlyEntryDiffers: false when parsing fails", () => {
  assert.equal(onlyEntryDiffers("garbage", "[[100,200]]", 0), false);
});