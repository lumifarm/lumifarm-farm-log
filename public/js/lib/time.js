const taipeiDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });

export function todayInTaipei(now = new Date()) {
  return taipeiDate.format(now);
}

export function hoursToMinutes(h) {
  return Math.round((Number(h) * 60) / 15) * 15;
}

export function minutesToHours(m) {
  return m / 60;
}

export function monthKey(date) {
  return date.slice(0, 7);
}

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
