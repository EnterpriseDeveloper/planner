export function calendarDate(date) {
  const local = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return local.map((part) => String(part).padStart(2, "0")).join("-");
}

export function readCalendarDate(value) {
  return new Date(value + "T12:00:00");
}
