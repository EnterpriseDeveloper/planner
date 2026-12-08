"use client";

import { calendarDate } from "./calendar-date";

function minuteOfDay(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function positionAppointments(appointments) {
  const groups = [];
  let group;
  for (const event of [...appointments].sort((a, b) => a.start_time.localeCompare(b.start_time))) {
    const start = minuteOfDay(event.start_time);
    const end = minuteOfDay(event.end_time);
    if (!group || start >= group.end) {
      group = { end: 0, lanes: [], entries: [] };
      groups.push(group);
    }
    const available = group.lanes.findIndex((finish) => finish <= start);
    const lane = available < 0 ? group.lanes.length : available;
    group.lanes[lane] = end;
    group.end = Math.max(group.end, end);
    group.entries.push({ event, start, end, lane });
  }
  return groups.flatMap(({ entries, lanes }) => entries.map((entry) => ({ ...entry, columns: lanes.length })));
}

export default function CalendarTimeline({ events, lecturers, participants, onEventClick, onDateClick, currentDate, today = calendarDate(new Date()), week = false, readOnly = false }) {
  const startOfPeriod = new Date(currentDate);
  if (week) startOfPeriod.setDate(startOfPeriod.getDate() - ((startOfPeriod.getDay() + 6) % 7));
  const days = Array.from({ length: week ? 7 : 1 }, (_, index) => {
    const value = new Date(startOfPeriod);
    value.setDate(value.getDate() + index);
    const day = calendarDate(value);
    return { day, value, appointments: positionAppointments(events.filter((event) => event.date === day)) };
  });
  const used = days.flatMap(({ appointments }) => appointments);
  const firstHour = Math.floor(used.reduce((minute, item) => Math.min(minute, item.start), 8 * 60) / 60);
  const lastHour = Math.ceil(used.reduce((minute, item) => Math.max(minute, item.end), 19 * 60) / 60);
  const hours = Array.from({ length: lastHour - firstHour }, (_, index) => firstHour + index);

  return <section className={`timeline rounded-xl border border-border bg-surface ${week ? "timeline-week" : ""}`}
    aria-label={week ? "Wochenkalender" : "Tageskalender"}
    style={{ gridTemplateColumns: `3.75rem repeat(${days.length}, minmax(0, 1fr))` }}>
    <div aria-hidden="true" />
    {days.map(({ day, value }) => <button type="button" className={`timeline-date ${day === today ? "text-primary" : ""}`}
      key={day} onClick={() => onDateClick(value)} aria-label={value.toLocaleDateString("de-DE", { dateStyle: "long" }) + (readOnly ? "" : " · Neuer Termin")}>
      {value.toLocaleDateString("de-DE", { weekday: week ? "short" : "long", day: "numeric", month: week ? "numeric" : "long" })}
    </button>)}
    <div aria-hidden="true">
      {hours.map((hour) => <div key={hour} className="timeline-hour text-muted-foreground text-xs text-right pr-2">
        {String(hour).padStart(2, "0")}:00
      </div>)}
    </div>
    {days.map(({ day, appointments }) => <div className="timeline-day" key={day}>
      {hours.map((hour) => <div key={hour} className="timeline-hour" aria-hidden="true" />)}
      {appointments.map(({ event, start, end, lane, columns }) => {
        const participant = event.participant ?? participants.find(({ id }) => id === event.participant_id);
        const lecturer = lecturers.find(({ id }) => id === event.lecturer_id);
        const color = lecturer?.color ?? participant?.color ?? "#64748B";
        return <button key={event.id} type="button" className="timeline-event"
          title={[event.title, participant?.name, lecturer?.name, event.room_name].filter(Boolean).join(" · ")}
          onClick={() => onEventClick(event)} style={{
            top: start - firstHour * 60,
            height: Math.max(4, end - start),
            left: `calc(${lane * 100 / columns}% + 2px)`,
            width: `calc(${100 / columns}% - 4px)`,
            backgroundColor: color + "29",
            borderInlineStartColor: color,
          }}>
          <span>{event.start_time}–{event.end_time}</span>
          <strong>{event.title}{event.room_name ? " · " + event.room_name : ""}</strong>
          {end - start >= 55 && <span>{[participant?.name, lecturer?.name].filter(Boolean).join(" · ")}</span>}
        </button>;
      })}
    </div>)}
  </section>;
}
