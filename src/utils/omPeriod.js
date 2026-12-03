/** Period helpers for O&M month / week filters */

export function getIsoWeekParts(dateInput = new Date()) {
  const d = dateInput instanceof Date ? new Date(dateInput) : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    return getIsoWeekParts(new Date());
  }
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  const year = utc.getUTCFullYear();

  const weekStart = new Date(d);
  const dow = (weekStart.getDay() + 6) % 7; // Mon=0
  weekStart.setDate(weekStart.getDate() - dow);
  weekStart.setHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  const toYmd = (x) => {
    const y = x.getFullYear();
    const m = String(x.getMonth() + 1).padStart(2, '0');
    const dayN = String(x.getDate()).padStart(2, '0');
    return `${y}-${m}-${dayN}`;
  };

  return {
    year,
    month: d.getMonth() + 1,
    week_of_year: week,
    week_start: toYmd(weekStart),
    week_end: toYmd(weekEnd),
    period_label: `${year}-W${String(week).padStart(2, '0')}`,
    date: toYmd(d),
  };
}

export function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
