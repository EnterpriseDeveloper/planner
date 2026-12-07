type Times = { start_time: string; end_time: string };
type Absence = Times & { date?: string | null; day_of_week?: number | null };
type Slot = Times & { date: string };

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function clock(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60]
    .map((part) => String(part).padStart(2, "0")).join(":");
}

export function suggestSlots({ startDate, endDate, duration, blocked, booked }: {
  startDate: string;
  endDate: string;
  duration: number;
  blocked: Absence[];
  booked: Slot[];
}): Slot[] {
  if (!Number.isInteger(duration) || duration < 1 || duration > 480) {
    throw new RangeError("Ungültige Termindauer");
  }

  const slots: Slot[] = [];
  const day = new Date(startDate + "T00:00:00Z");
  const end = new Date(endDate + "T00:00:00Z");
  while (day <= end) {
    const weekday = (day.getUTCDay() + 6) % 7;
    const date = day.toISOString().slice(0, 10);
    if (weekday < 5) {
      const unavailable = [
        ...blocked.filter((item) => item.date ? item.date === date : item.day_of_week === weekday),
        ...booked.filter((item) => item.date === date),
      ];
      for (let start = 9 * 60; start + duration <= 17 * 60; start += 60) {
        const finish = start + duration;
        if (!unavailable.some((item) => start < toMinutes(item.end_time) && finish > toMinutes(item.start_time))) {
          slots.push({ date, start_time: clock(start), end_time: clock(finish) });
        }
      }
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return slots;
}
