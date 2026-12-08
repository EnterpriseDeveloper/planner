"use client";

import { useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import CalendarTimeline from "./CalendarTimeline";
import { calendarDate, readCalendarDate } from "./calendar-date";
import { SignOutButton } from "./SignOutButton";

type Appointment = {
  id: string;
  date: string;
  title: string;
  topic: string | null;
  notes: string | null;
  start_time: string;
  end_time: string;
  participant: { name: string } | null;
  room: { name: string } | null;
};
const label = new Intl.DateTimeFormat("de-DE", { dateStyle: "long" });

export function LecturerCalendar({ name, today, appointments }: { name: string; today: string; appointments: Appointment[] }) {
  const [day, setDay] = useState(today);
  const [week, setWeek] = useState(true);
  const [selected, setSelected] = useState<Appointment | null>(null);
  const date = readCalendarDate(day);
  const upcoming = appointments.filter((event) => event.date >= today).slice(0, 10);

  function move(direction: number) {
    const next = readCalendarDate(day);
    next.setDate(next.getDate() + direction * (week ? 7 : 1));
    setDay(calendarDate(next));
  }

  return <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-8">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <Image src="/bak-logo.png" alt="" width={38} height={48} />
        <div><h1 className="text-2xl font-bold">Meine Termine</h1><p>{name}</p></div>
      </div>
      <SignOutButton />
    </header>
    <div className="flex flex-wrap items-center gap-2">
      <button className="btn btn-ghost" onClick={() => move(-1)} aria-label="Vorheriger Zeitraum"><ChevronLeft size={18} /></button>
      <span>{label.format(date)}</span>
      <button className="btn btn-ghost" onClick={() => move(1)} aria-label="Nächster Zeitraum"><ChevronRight size={18} /></button>
      <button className="btn btn-secondary" onClick={() => setDay(today)}>Heute</button>
      <button className={`btn ${week ? "btn-primary" : "btn-secondary"}`} aria-pressed={week} onClick={() => setWeek(true)}>Woche</button>
      <button className={`btn ${week ? "btn-secondary" : "btn-primary"}`} aria-pressed={!week} onClick={() => setWeek(false)}>Tag</button>
    </div>
    <div className="calendar-grid-scroll">
      <CalendarTimeline events={appointments.map((event) => ({ ...event, room_name: event.room?.name }))}
        lecturers={[]} participants={[]} currentDate={date} week={week} readOnly today={today}
        onDateClick={(value: Date) => { setDay(calendarDate(value)); setWeek(false); }}
        onEventClick={setSelected} />
    </div>
    {selected && <section className="space-y-2 rounded-lg border border-border p-4" aria-label="Termindetails">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{selected.title}</h2>
        <button className="btn btn-secondary" onClick={() => setSelected(null)}>Schließen</button>
      </div>
      <p>{label.format(readCalendarDate(selected.date))} · {selected.start_time}–{selected.end_time}</p>
      <p>{[selected.participant?.name, selected.room?.name, selected.topic].filter(Boolean).join(" · ")}</p>
      {selected.notes && <p className="whitespace-pre-wrap">{selected.notes}</p>}
    </section>}
    <section aria-labelledby="upcoming-title">
      <h2 id="upcoming-title" className="mb-2 text-lg font-semibold">Kommende Termine</h2>
      {!upcoming.length && <p>Es sind keine kommenden Termine eingetragen.</p>}
      <ul className="divide-y rounded-lg border border-border">
        {upcoming.map((event) => <li key={event.id}>
          <button className="block w-full p-3 text-left hover:bg-accent" onClick={() => setSelected(event)}>
            <strong>{event.title}</strong>
            <span className="block text-sm">{label.format(readCalendarDate(event.date))} · {event.start_time}–{event.end_time}</span>
            {[event.participant?.name, event.room?.name].filter(Boolean).join(" · ")}
          </button>
        </li>)}
      </ul>
    </section>
  </main>;
}
