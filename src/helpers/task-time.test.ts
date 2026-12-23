import { test } from "node:test";
import assert from "node:assert/strict";
import { formatStoredTimeLog } from "./task-time.js";

test("formatStoredTimeLog prints the stored string verbatim plus an index map", () => {
  const input = '[[100,200,"say \\"hi\\"",false]]';
  const out = formatStoredTimeLog(input);
  const rawLine = out.split("\n").find((l) => l.startsWith("raw:"));
  assert.equal(rawLine, `raw: ${input}`, "the stored string is reproduced unaltered");
  assert.match(out, /index 0 -> start 100, end 200/);
});

test("two-element pairs get index lines with nothing invented for missing slots", () => {
  const out = formatStoredTimeLog("[[100,200],[300,400,\"n\"]]");
  assert.match(out, /index 0 -> start 100, end 200/);
  assert.match(out, /index 1 -> start 300, end 400/);
  assert.doesNotMatch(out, /undefined|null/);
});

test("a running entry reports its empty end as (running)", () => {
  const out = formatStoredTimeLog('[[100,"","x",true]]');
  assert.match(out, /index 0 -> start 100, end \(running\)/);
});

for (const empty of ["", "[]", "not json"]) {
  test(`empty or unparseable log "${empty}" renders as none`, () => {
    assert.equal(formatStoredTimeLog(empty), "none");
  });
}
test("a stored running end of 0 renders as (running), matching what the instance stores", () => {
  const out = formatStoredTimeLog("[[100,0,\"x\",true]]");
  assert.match(out, /index 0 -> start 100, end \(running\)/);
});
