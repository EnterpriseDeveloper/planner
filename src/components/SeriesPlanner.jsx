"use client";

import { useState } from "react";
import { Repeat } from "lucide-react";
import { calendarDate, readCalendarDate } from "./calendar-date";
import { SelectRecord } from "./CalendarManagement";

const days = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

export default function SeriesPlanner({ api, startDate, lecturers, participants, calendars, rooms, onSaved }) {
  const [form, setForm] = useState(() => {
    const end = readCalendarDate(startDate);
    end.setDate(end.getDate() + 30);
    return {
    title: "Unterricht", participant_id: "", lecturer_id: "", calendar_id: "", room_id: "",
    start_date: startDate, end_date: calendarDate(end), ue_count: 2, day_times: {}, notes: "",
    };
  });
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function change(key, value) {
    setForm({ ...form, [key]: value });
    setPreview(null);
  }
  function changeDay(day, time) {
    const times = { ...form.day_times };
    if (time) times[day] = time;
    else delete times[day];
    change("day_times", times);
  }
  async function perform(operation) {
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (error) {
      setError(error.response?.data?.detail || "Serientermine konnten nicht verarbeitet werden.");
    } finally {
      setBusy(false);
    }
  }
  function field(key, label, type = "text") {
    return <label className="form-group">
      <span className="form-label">{label}</span>
      <input className="form-input" type={type} value={form[key]} required={key !== "notes"}
        min={type === "number" ? 1 : undefined} max={type === "number" ? 10 : undefined}
        onChange={(event) => change(key, event.target.value)} />
    </label>;
  }

  return <div className="space-y-4">
    <div className="planner-intro">
      <h3><Repeat size={20} /> Wiederkehrende Termine planen</h3>
      <p>z.B. „Jeden Dienstag und Donnerstag um 14:00 Uhr von August bis September“</p>
    </div>
    {error && <p role="alert" className="text-error">{error}</p>}
    <form onSubmit={(event) => {
      event.preventDefault();
      void perform(async () => {
        const { data } = await api.post("series/generate", { ...form, ue_count: Number(form.ue_count) });
        setPreview(data);
        setSelected(data.generated_events.map((item) => item.date));
      });
    }}>
      <fieldset disabled={busy} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {field("start_date", "Von Datum *", "date")}
          {field("end_date", "Bis Datum *", "date")}
        </div>
        <fieldset className="space-y-2">
          <legend className="form-label">Wochentage &amp; Uhrzeiten *</legend>
          <p className="text-xs text-muted-foreground">Wählen Sie einen Wochentag und legen Sie die Startzeit fest.</p>
          {days.map((name, day) => <div key={name} className="grid grid-cols-2 gap-3 items-center rounded-lg bg-accent/50 px-3 min-h-12">
            <label className="flex gap-3 items-center min-h-12">
              <input type="checkbox" className="w-6 h-6 accent-primary" checked={Object.hasOwn(form.day_times, day)}
                onChange={(event) => changeDay(day, event.target.checked ? "14:00" : null)} />{name}
            </label>
            {Object.hasOwn(form.day_times, day) && <input type="time" aria-label={name + " Startzeit"}
              className="form-input" value={form.day_times[day]} required onChange={(event) => {
                change("day_times", { ...form.day_times, [day]: event.target.value });
              }} />}
          </div>)}
        </fieldset>
        {field("ue_count", "Dauer pro Termin (UE)", "number")}
        {field("title", "Titel")}
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["participant_id", "Teilnehmer *", participants], ["lecturer_id", "Dozent", lecturers],
            ["calendar_id", "Kalender", calendars], ["room_id", "Raum", rooms],
          ].map(([key, label, options]) => <SelectRecord key={key} label={label} value={form[key]} options={options}
            required={key === "participant_id"} onChange={(value) => change(key, value)} />)}
        </div>
        {field("notes", "Notizen")}
        <button type="submit" className="btn btn-primary" disabled={!Object.keys(form.day_times).length}>Vorschau prüfen</button>
      </fieldset>
    </form>
    {preview && <section className="space-y-3" aria-label="Vorschau">
      <p role="status">{preview.total_generated} freie Termine · {preview.total_conflicts} Konflikte</p>
      {preview.generated_events.length > 0 && <div className="flex gap-2">
        <button type="button" className="btn btn-secondary" disabled={busy}
          onClick={() => setSelected(preview.generated_events.map((item) => item.date))}>Alle auswählen</button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setSelected([])}>Auswahl aufheben</button>
      </div>}
      <ul className="space-y-2 max-h-64 overflow-auto">
        {preview.generated_events.map((item) => <li key={item.date}><label className="flex items-center gap-2">
          <input type="checkbox" checked={selected.includes(item.date)} disabled={busy} onChange={(event) => {
            setSelected(event.target.checked ? [...selected, item.date] : selected.filter((date) => date !== item.date));
          }} />{item.date} · {item.start_time}–{item.end_time}
        </label></li>)}
        {preview.conflicts.map((item) => <li key={item.date} className="text-error">
          {item.date} · {item.start_time} · {item.conflict_reasons.join(" ")}
        </li>)}
      </ul>
      <button className="btn btn-primary" disabled={!selected.length || busy} onClick={() => perform(async () => {
        await api.post("series/create", preview.generated_events.filter((item) => selected.includes(item.date)));
        await onSaved();
      })}>{selected.length} Termine speichern</button>
    </section>}
  </div>;
}
