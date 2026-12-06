import { addDays } from "../../public/js/lib/time.js";

const DAILY_RE = /^backups\/daily\/(\d{4}-\d{2}-\d{2})\.json$/;

export function keysToDelete(keys, today, keepDays = 30) {
  const cutoff = addDays(today, -keepDays);
  return keys.filter((k) => {
    const m = k.match(DAILY_RE);
    return m !== null && m[1] < cutoff;
  });
}
