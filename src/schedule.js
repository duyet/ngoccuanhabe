// Shop hours (ICT, GMT+7): 07:30–12:00 and 13:30–20:00, closed Friday afternoon.
// Poll every 30 min while open plus once 3 min before closing, hourly while closed, and always at opening time.
const MIN = 60e3;
const ICT = 7 * 60 * MIN;
const OPEN = 30 * MIN, CLOSED = 60 * MIN;

// [start, end) minutes of the ICT day; day 5 = Friday
const sessions = (day) => (day === 5 ? [[450, 720]] : [[450, 720], [810, 1200]]);

export function isOpen(ms) {
  const t = new Date(ms + ICT), m = t.getUTCHours() * 60 + t.getUTCMinutes();
  return sessions(t.getUTCDay()).some(([a, b]) => m >= a && m < b);
}

// next opening time strictly after ms
function nextOpening(ms) {
  const day0 = Math.floor((ms + ICT) / 864e5) * 864e5 - ICT; // 00:00 ICT today, as epoch ms
  for (let d = 0; d < 3; d++) {
    const start = day0 + d * 864e5;
    for (const [a] of sessions(new Date(start + ICT).getUTCDay())) if (start + a * MIN > ms) return start + a * MIN;
  }
}

// end of the session containing ms, as epoch ms (only called while open)
function sessionEnd(ms) {
  const day0 = Math.floor((ms + ICT) / 864e5) * 864e5 - ICT;
  const m = (ms - day0) / MIN;
  const [, b] = sessions(new Date(ms + ICT).getUTCDay()).find(([a, b]) => m >= a && m < b);
  return day0 + b * MIN;
}

// The shop hides its table at closing, so the last open check lands LAST_LEAD before the end.
const LAST_LEAD = 3 * MIN;

export const nextAt = (ms = Date.now()) => {
  if (!isOpen(ms)) return Math.min(ms + CLOSED, nextOpening(ms));
  const last = sessionEnd(ms) - LAST_LEAD;
  return last > ms ? Math.min(ms + OPEN, last) : ms + OPEN;
};
