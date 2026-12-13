import { isOpen, nextAt } from "../src/schedule.js";
import assert from "node:assert/strict";

const T = (s) => Date.parse(s + "+07:00");
const MIN = 60e3;
// 2026-12-14 is a Monday, 2026-12-18 a Friday
assert.ok(!isOpen(T("2026-12-14T07:29:00")));
assert.ok(isOpen(T("2026-12-14T07:30:00")));
assert.ok(!isOpen(T("2026-12-14T12:00:00")), "lunch break");
assert.ok(isOpen(T("2026-12-14T13:30:00")));
assert.ok(!isOpen(T("2026-12-14T20:00:00")));
assert.ok(isOpen(T("2026-12-18T11:59:00")));
assert.ok(!isOpen(T("2026-12-18T15:00:00")), "closed Friday afternoon");
assert.ok(isOpen(T("2026-12-19T15:00:00")), "Saturday afternoon open");

// open: every 30 min
assert.equal(nextAt(T("2026-12-14T09:00:00")), T("2026-12-14T09:30:00"));
assert.equal(nextAt(T("2026-12-14T11:45:00")), T("2026-12-14T12:15:00"), "one check just after closing catches late updates");
// closed: hourly, but never later than opening
assert.equal(nextAt(T("2026-12-14T02:00:00")), T("2026-12-14T03:00:00"));
assert.equal(nextAt(T("2026-12-14T07:00:00")), T("2026-12-14T07:30:00"));
assert.equal(nextAt(T("2026-12-14T12:50:00")), T("2026-12-14T13:30:00"));
assert.equal(nextAt(T("2026-12-14T23:45:00")), T("2026-12-15T00:45:00"));
// Friday afternoon: hourly
assert.equal(nextAt(T("2026-12-18T14:00:00")), T("2026-12-18T15:00:00"));
assert.equal(nextAt(T("2026-12-18T12:00:00")) - T("2026-12-18T12:00:00"), 60 * MIN);
console.log("schedule tests ok");
