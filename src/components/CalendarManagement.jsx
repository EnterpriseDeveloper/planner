"use client";

import { useState } from "react";
import { BookOpen, Check, Copy } from "lucide-react";

export function SelectRecord({ label, value, options, onChange, empty = "Ohne Zuordnung", required = false }) {
  return (
    <label className="form-group block">
      <span className="form-label">{label}</span>
      <select className="form-input" value={value || ""} onChange={(event) => onChange(event.target.value)} required={required}>
        <option value="">{empty}</option>
        {options.map((item) => <option key={item.id} value={item.id}>{item.name}{item.capacity ? ` (${item.capacity} Plätze)` : ""}</option>)}
      </select>
    </label>
  );
}

const calendarColors = ["#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#EC4899"];
const roomColors = ["#8B5CF6", "#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#EC4899", "#6366F1", "#14B8A6"];
const curriculumPlaceholder = [
  "Fügen Sie hier den Lehrplan ein. Die KI extrahiert automatisch die Themen mit empfohlenen Unterrichtseinheiten. Beispiel:",
  "- Excel Grundlagen: Zellen, Formeln, Formatierung",
  "- Pivot-Tabellen erstellen und analysieren",
  "- Diagramme und Visualisierungen",
  "- Makros und VBA Einführung",
].join("\n");

const initial = {
  rooms: { name: "", capacity: "", description: "", color: roomColors[0] },
  calendars: { name: "", description: "", color: calendarColors[0], participant_id: "", is_active: true },
  programs: { name: "", description: "", content_text: "" },
  locations: { name: "", address: "", is_main: false },
  partners: { name: "", email: "", password: "", location_id: "", is_active: true },
};

const nameFields = {
  rooms: ["Raum-Name *", "z.B. Raum 101, Seminarraum A, EDV-Raum..."],
  calendars: ["Kalendername", "z.B. Interner Kalender, Coaching"],
  programs: ["Name der Maßnahme", "z.B. Excel Grundkurs, Bewerbungstraining..."],
  locations: ["Standort-Name *", "z.B. BAK Zentrale-Kiel, Standort Hamburg..."],
  partners: ["Partner-Name *", "z.B. Max Mustermann, Firma XY..."],
};

export function CalendarRecordForm({ section, item, locations, participants, api, onSaved, onClose, minPasswordLength }) {
  const [form, setForm] = useState({
    ...initial[section],
    ...Object.fromEntries(Object.keys(initial[section]).filter((key) => key in (item ?? {})).map((key) => [key, item[key]])),
    ...(section === "programs" ? { content_text: item?.raw_content ?? "" } : {}),
    ...(section === "partners" ? { password: "" } : {}),
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const expandedSave = !["calendars", "programs"].includes(section);
  const creatingProgram = section === "programs" && !item;
  const submitLabel = creatingProgram ? "Maßnahme erstellen" : item || expandedSave ? "Speichern" : "Erstellen";
  const swatches = section === "calendars" ? calendarColors : roomColors;

  function change(key, value) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = { ...form };
      if (section === "rooms") data.capacity = form.capacity ? Number(form.capacity) : null;
      if (section === "partners" && !data.password) delete data.password;
      if (item) await api.put(section + "/" + item.id, data);
      else await api.post(section, data);
      await onSaved();
    } catch (error) {
      setError(error.response?.data?.detail || "Änderung konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  function field(key, label, placeholder, type = "text", required = false) {
    return <label className="form-group block">
      <span className="form-label">{label}</span>
      <input className="form-input" type={type} required={required} value={form[key] ?? ""} placeholder={placeholder}
        min={type === "number" ? 1 : undefined} minLength={type === "password" ? minPasswordLength : undefined}
        autoComplete={type === "password" ? "new-password" : undefined}
        onChange={(event) => change(key, event.target.value)} />
    </label>;
  }
  function toggle(key, label) {
    return <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={Boolean(form[key])} onChange={(event) => change(key, event.target.checked)} />
      {label}
    </label>;
  }
  const optional = <span className="text-xs text-muted-foreground">(optional)</span>;

  return <form onSubmit={submit}>
    <fieldset disabled={busy} className="space-y-4">
      {field("name", ...nameFields[section], "text", true)}
      {section === "rooms" && <>
        {field("capacity", <>Kapazität {optional}</>, "Anzahl Plätze", "number")}
        {field("description", <>Beschreibung {optional}</>, "z.B. Mit Beamer, Whiteboard...")}
      </>}
      {section === "locations" && <>
        {field("address", <>Adresse {optional}</>, "Straße, PLZ Ort")}
        {item && toggle("is_main", "Hauptstandort")}
      </>}
      {section === "partners" && <>
        {field("email", "E-Mail (Login) *", "partner@example.de", "email", true)}
        {field("password", item ? "Neues Passwort (optional)" : "Passwort *", "********", "password", !item)}
        <SelectRecord label="Standort *" options={locations} value={form.location_id} required empty="Standort auswählen..."
          onChange={(value) => change("location_id", value)} />
      </>}
      {["rooms", "calendars"].includes(section) && <fieldset className="form-group">
        <legend className="form-label">Farbe</legend>
        <div className="flex flex-wrap gap-2">
          {[...new Set([...swatches, form.color])].map((color) => (
            <button type="button" className={`w-8 h-8 rounded-full ${form.color === color ? "ring-2 ring-offset-2 ring-primary" : ""}`}
              key={color} style={{ backgroundColor: color }} aria-label={`Farbe ${color}`}
              aria-pressed={form.color === color} onClick={() => change("color", color)} />
          ))}
        </div>
      </fieldset>}
      {section === "calendars" && item && <>
        {field("description", <>Beschreibung {optional}</>)}
        <SelectRecord label="Teilnehmer" value={form.participant_id} options={participants}
          onChange={(value) => change("participant_id", value)} />
      </>}
      {section === "programs" && <>
        {field("description", <>Beschreibung {optional}</>, "Kurze Beschreibung der Maßnahme")}
        <label className="form-group block">
          <span className="form-label">Lehrplan / Inhalte <small className="text-muted-foreground">(Die KI analysiert und erstellt Themen)</small></span>
          <textarea className="form-input min-h-[150px] resize-y" value={form.content_text} maxLength={30000}
            placeholder={curriculumPlaceholder}
            onChange={(event) => change("content_text", event.target.value)} />
        </label>
        <div className="bg-info/10 rounded-lg p-3 text-sm text-muted-foreground">
          <strong className="block text-info mb-1">Hinweis:</strong>
          Die KI analysiert den Lehrplan und erstellt automatisch eine strukturierte Liste der Themen mit empfohlenen UE (Unterrichtseinheiten). Dies kann bei der späteren Terminplanung verwendet werden.
        </div>
        {item?.topics?.length > 0 && <ul className="list-disc pl-5 text-sm">
          {item.topics.map((topic) => <li key={topic.order}>{topic.title} · {topic.suggested_ue} UE</li>)}
        </ul>}
      </>}
      {item && ["calendars", "partners"].includes(section) && toggle("is_active", "Aktiv")}
      {error && <p role="alert" className="text-error text-sm">{error}</p>}
      <div className={`flex gap-3 ${expandedSave ? "pt-4" : ""}`}>
        <button type="button" className={`btn btn-secondary ${expandedSave ? "order-last" : "flex-1"}`} onClick={onClose}>Abbrechen</button>
        <button type="submit" className="btn btn-primary flex-1">
          {creatingProgram ? <BookOpen size={18} /> : <Check size={18} />}
          {busy ? (creatingProgram ? "Analysiere..." : "Speichert...") : submitLabel}
        </button>
      </div>
    </fieldset>
  </form>;
}

export function CalendarCopyForm({ source, calendars, api, onCopied, onClose }) {
  const [options, setOptions] = useState({
    start_date: "", end_date: "", offset_days: 0,
    include_participant: false, include_lecturer: false, include_room: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const targets = calendars.filter((calendar) => calendar.id !== source.id);

  function change(key, value) {
    setOptions((previous) => ({ ...previous, [key]: value }));
  }

  async function copyTo(target) {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("calendars/copy", {
        ...options,
        source_calendar_id: source.id,
        target_calendar_id: target.id,
        start_date: options.start_date || null,
        end_date: options.end_date || null,
        include_participant: Boolean(options.offset_days && options.include_participant),
        include_lecturer: Boolean(options.offset_days && options.include_lecturer),
        include_room: Boolean(options.offset_days && options.include_room),
      });
      await onCopied(data.copied);
    } catch (error) {
      setError(error.response?.data?.detail || "Termine konnten nicht kopiert werden.");
    } finally {
      setBusy(false);
    }
  }

  return <fieldset disabled={busy} className="space-y-4">
    <p className="text-muted-foreground">Alle Termine aus <strong>{source.name}</strong> in einen anderen Kalender kopieren:</p>
    {targets.length ? <div className="space-y-2">
      {targets.map((target) => <button type="button" key={target.id} onClick={() => copyTo(target)}
        className="w-full p-3 rounded-lg border border-border hover:border-primary hover:bg-primary/5 flex items-center gap-3">
        <span className="w-4 h-4 rounded-full" style={{ backgroundColor: target.color }} />
        <span className="flex-1 text-left">{target.name}</span>
        <Copy size={16} className="text-muted-foreground" />
      </button>)}
    </div> : <p className="py-4 text-center text-muted-foreground">Keine anderen Kalender vorhanden. Erstellen Sie zuerst einen neuen Kalender.</p>}
    {targets.length > 0 && <details className="text-sm space-y-3">
      <summary className="cursor-pointer text-muted-foreground">Kopieroptionen</summary>
      <div className="grid gap-3 grid-cols-2">
        {[["start_date", "Von"], ["end_date", "Bis"]].map(([key, label]) => <label className="form-group" key={key}>
          <span className="form-label">{label}</span><input type="date" className="form-input" value={options[key]}
            onChange={(event) => change(key, event.target.value)} />
        </label>)}
      </div>
      <label className="form-group block">
        <span className="form-label">Termine um Tage verschieben</span>
        <input type="number" className="form-input" min={-366} max={366} value={options.offset_days}
          onChange={(event) => change("offset_days", Number(event.target.value))} />
      </label>
      {[["include_participant", "Teilnehmer"], ["include_lecturer", "Dozenten"], ["include_room", "Räume"]].map(([key, label]) => (
        <label key={key} className="flex items-center gap-2">
          <input type="checkbox" checked={options[key]} disabled={!options.offset_days} onChange={(event) => change(key, event.target.checked)} />
          {label} übernehmen
        </label>
      ))}
    </details>}
    {error && <p className="text-error" role="alert">{error}</p>}
    <button type="button" className="btn btn-secondary w-full" onClick={onClose}>Abbrechen</button>
  </fieldset>;
}
