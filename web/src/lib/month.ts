/** Month ids are "yyyy-MM", as in the Flutter app. */
export function monthIdOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(monthId: string, delta: number): string {
  const [y, m] = monthId.split("-").map(Number) as [number, number];
  return monthIdOf(new Date(y, m - 1 + delta, 1));
}

export function daysInMonth(monthId: string): number {
  const [y, m] = monthId.split("-").map(Number) as [number, number];
  return new Date(y, m, 0).getDate();
}

/** Days left in the month including today; 0 for past months, full length for future ones. */
export function daysLeft(monthId: string, today: Date): number {
  const current = monthIdOf(today);
  if (monthId < current) return 0;
  if (monthId > current) return daysInMonth(monthId);
  return daysInMonth(monthId) - today.getDate() + 1;
}

export function monthLabel(monthId: string, locale: string): string {
  const [y, m] = monthId.split("-").map(Number) as [number, number];
  const s = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(new Date(y, m - 1, 1));
  // Russian gives "декабрь 2026 г." — capitalise and drop the year suffix.
  return (s.charAt(0).toUpperCase() + s.slice(1)).replace(/\s*г\.$/, "");
}
