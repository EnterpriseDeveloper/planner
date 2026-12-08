type Times = { start_time: string; end_time: string };
type Absence = Times & { date?: string | null; day_of_week?: number | null };
type WeeklyHours = Times & { day_of_week: number };
type Slot = Times & { date: string };

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function clock(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60]
    .map((part) => String(part).padStart(2, "0")).join(":");
}

export function suggestSlots({ startDate, endDate, duration, blocked, booked, participantHours = [], lecturerHours, earliestStart, latestEnd }: {
  startDate: string;
  endDate: string;
  duration: number;
  blocked: Absence[];
  booked: Slot[];
  participantHours?: WeeklyHours[];
  lecturerHours?: WeeklyHours[];
  earliestStart?: string;
  latestEnd?: string;
}): Slot[] {
  if (!Number.isInteger(duration) || duration < 1 || duration > 480) {
    throw new RangeError("Ungültige Termindauer");
  }

  const slots: Slot[] = [];
  const defaultHours = { start_time: earliestStart ?? "09:00", end_time: latestEnd ?? "18:00" };
  const workingHours = (hours: WeeklyHours[], weekday: number) => hours.length
    ? hours.find((item) => item.day_of_week === weekday)
    : (weekday < 5 ? defaultHours : undefined);
  const day = new Date(startDate + "T00:00:00Z");
  const end = new Date(endDate + "T00:00:00Z");
  while (day <= end) {
    const weekday = (day.getUTCDay() + 6) % 7;
    const date = day.toISOString().slice(0, 10);
    const participant = workingHours(participantHours, weekday);
    const lecturer = lecturerHours && workingHours(lecturerHours, weekday);
    if (participant && (!lecturerHours || lecturer)) {
      const unavailable = [
        ...blocked.filter((item) => item.date ? item.date === date : item.day_of_week === weekday),
        ...booked.filter((item) => item.date === date),
      ];
      const opening = Math.max(toMinutes(participant.start_time), lecturer ? toMinutes(lecturer.start_time) : 0, earliestStart ? toMinutes(earliestStart) : 0);
      const closing = Math.min(toMinutes(participant.end_time), lecturer ? toMinutes(lecturer.end_time) : 1440, latestEnd ? toMinutes(latestEnd) : 1440);
      for (let start = opening; start + duration <= closing;) {
        const finish = start + duration;
        if (unavailable.some((item) => start < toMinutes(item.end_time) && finish > toMinutes(item.start_time))) {
          start += 30;
        } else {
          slots.push({ date, start_time: clock(start), end_time: clock(finish) });
          start += 60;
        }
      }
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return slots;
}
