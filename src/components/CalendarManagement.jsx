"use client";

import { useState } from "react";

export function SelectRecord({ label, value, options, onChange, empty = "Ohne Zuordnung", required = false }) {
  return (
    <label className="form-group">
      <span className="form-label">{label}</span>
      <select className="form-input" value={value || ""} onChange={(event) => onChange(event.target.value)} required={required}>
        <option value="">{empty}</option>
        {options.map((item) => <option key={item.id} value={item.id}>{item.name}{item.capacity ? ` (${item.capacity} Plätze)` : ""}</option>)}
      </select>
    </label>
  );
}

const initial = {
  rooms: { name: "", capacity: "", description: "", color: "#8B5CF6", is_active: true },
  calendars: { name: "", description: "", color: "#4F46E5", participant_id: "", is_active: true },
  programs: { name: "", description: "", content_text: "" },
  locations: { name: "", address: "", is_main: false },
  partners: { name: "", email: "", password: "", location_id: "", is_active: true },
};

const labels = {
  rooms: "Räume", calendars: "Kalender", programs: "Lehrpläne", locations: "Standorte", partners: "Partnerkonten",
};

export default function CalendarManagement({ api, catalogs, locations, participants, reload, initialSection = "rooms", sourceCalendar = "" }) {
  const [section, setSection] = useState(initialSection);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(initial[initialSection]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copy, setCopy] = useState({
    source_calendar_id: sourceCalendar, target_calendar_id: "", start_date: "", end_date: "",
    offset_days: 0, include_participant: false, include_lecturer: false, include_room: false,
  });

  function select(key, item = null) {
    setSection(key);
    setEditing(item?.id ?? null);
    setForm(item ? { ...initial[key], ...item, content_text: item.raw_content ?? "", password: "" } : initial[key]);
    setStatus("");
    setError("");
  }

  async function perform(action, message) {
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const result = await action();
      await reload();
      setStatus(typeof message === "function" ? message(result.data) : message);
    } catch (error) {
      setError(error.response?.data?.detail || "Änderung konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const data = { ...form };
    if (section === "rooms") data.capacity = form.capacity ? Number(form.capacity) : null;
    if (section === "partners" && !data.password) delete data.password;
    perform(async () => {
      const result = editing ? await api.put(section + "/" + editing, data) : await api.post(section, data);
      select(section);
      return result;
    }, "Gespeichert.");
  }

  function field(key, label, type = "text", required = false) {
    return <label className="form-group">
      <span className="form-label">{label}</span>
      <input className="form-input" type={type} required={required} value={form[key] ?? ""}
        min={type === "number" ? 1 : undefined} minLength={type === "password" ? 14 : undefined}
        autoComplete={type === "password" ? "new-password" : undefined}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
    </label>;
  }
  function toggle(key, label) {
    return <label className="flex items-center gap-2">
      <input type="checkbox" checked={Boolean(form[key])} onChange={(event) => setForm({ ...form, [key]: event.target.checked })} />
      {label}
    </label>;
  }

  return <div className="space-y-5">
    <nav className="flex flex-wrap gap-2" aria-label="Verwaltungsbereiche">
      {Object.keys(catalogs).map((key) => <button key={key} type="button" disabled={busy}
        className={`btn ${section === key ? "btn-primary" : "btn-secondary"}`} aria-pressed={section === key}
        onClick={() => select(key)}>{labels[key]}</button>)}
    </nav>
    {error && <p role="alert" className="text-error">{error}</p>}
    {status && <p role="status">{status}</p>}
    <ul className="space-y-2 max-h-60 overflow-y-auto">
      {catalogs[section].map((item) => <li className="list-item flex flex-wrap gap-2" key={item.id}>
        <span className="flex-1">{item.name}
          {item.is_main && <small className="ml-2">Hauptstandort</small>}
          {item.is_active === false && <small className="ml-2">Inaktiv</small>}
          {section === "partners" && <small className="ml-2">{locations.find((location) => location.id === item.location_id)?.name}</small>}
          {section === "programs" && <small className="ml-2">{item.total_ue} UE</small>}
        </span>
        {section === "calendars" && <button className="btn btn-ghost text-sm" disabled={busy}
          onClick={() => perform(() => api.patch("calendars/" + item.id + "/toggle"), "Sichtbarkeit aktualisiert.")}>
          {item.is_active ? "Ausblenden" : "Einblenden"}
        </button>}
        <button className="btn btn-secondary text-sm" disabled={busy} onClick={() => select(section, item)}>Bearbeiten</button>
        <button className="btn btn-ghost text-error text-sm" disabled={busy}
          onClick={() => {
            if (window.confirm(item.name + " löschen?")) {
              void perform(async () => {
                const result = await api.delete(section + "/" + item.id);
                if (editing === item.id) select(section);
                return result;
              }, "Gelöscht.");
            }
          }}>Löschen</button>
      </li>)}
    </ul>
    <form className="space-y-3 rounded-lg border border-border p-4" onSubmit={submit}>
      <h3 className="font-semibold">{editing ? "Eintrag bearbeiten" : "Neuer Eintrag"}</h3>
      {field("name", "Name", "text", true)}
      {section === "locations" && <>{field("address", "Adresse")}{toggle("is_main", "Hauptstandort")}</>}
      {section === "rooms" && <>{field("capacity", "Kapazität", "number")}{field("color", "Farbe", "color")}</>}
      {["rooms", "calendars", "programs"].includes(section) && field("description", "Beschreibung")}
      {section === "programs" && <>
        <label className="form-group">
          <span className="form-label">Lehrplantext</span>
          <textarea className="form-input min-h-24" value={form.content_text} maxLength={30000}
            onChange={(event) => setForm({ ...form, content_text: event.target.value })} />
        </label>
        {editing && form.topics?.length > 0 && <ul className="list-disc pl-5 text-sm">
          {form.topics.map((topic) => <li key={topic.order}>{topic.title} · {topic.suggested_ue} UE</li>)}
        </ul>}
      </>}
      {section === "calendars" && <>{field("color", "Farbe", "color")}
        <SelectRecord label="Teilnehmer" value={form.participant_id} options={participants}
          onChange={(participant_id) => setForm({ ...form, participant_id })} />
      </>}
      {section === "partners" && <>
        {field("email", "E-Mail", "email", true)}
        {field("password", editing ? "Neues Passwort (optional)" : "Passwort (mind. 14 Zeichen)", "password", !editing)}
        <SelectRecord label="Standort" options={locations} value={form.location_id} required empty="Auswählen"
          onChange={(location_id) => setForm({ ...form, location_id })} />
      </>}
      {["rooms", "calendars", "partners"].includes(section) && toggle("is_active", "Aktiv")}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>Speichern</button>
        {editing && <button type="button" className="btn btn-secondary" onClick={() => select(section)}>Abbrechen</button>}
      </div>
    </form>
    {section === "locations" && <button className="btn btn-secondary" disabled={busy}
      onClick={() => {
        if (window.confirm("Alle Einträge ohne Standort dem Hauptstandort zuordnen?")) {
          void perform(() => api.post("locations/migrate", {}), ({ migrated }) => migrated + " Einträge zugeordnet.");
        }
      }}>Bestehende Einträge dem Hauptstandort zuordnen</button>}
    {section === "calendars" && catalogs.calendars.length > 0 &&
      <form className="space-y-3 rounded-lg border border-border p-4" ref={sourceCalendar ? (element) => {
        element?.scrollIntoView({ block: "nearest" });
      } : undefined} onSubmit={(event) => {
        event.preventDefault();
        void perform(() => api.post("calendars/copy", {
          ...copy, source_calendar_id: copy.source_calendar_id || null,
          start_date: copy.start_date || null, end_date: copy.end_date || null,
          include_participant: Boolean(copy.offset_days && copy.include_participant),
          include_lecturer: Boolean(copy.offset_days && copy.include_lecturer),
          include_room: Boolean(copy.offset_days && copy.include_room),
        }), ({ copied }) => copied + " Termine kopiert.");
      }}>
        <h3 className="font-semibold">Termine kopieren</h3>
        <SelectRecord label="Quellkalender" options={catalogs.calendars} empty="Alle Kalender"
          value={copy.source_calendar_id} onChange={(source_calendar_id) => setCopy({ ...copy, source_calendar_id })} />
        <SelectRecord label="Zielkalender" options={catalogs.calendars.filter((item) => item.id !== copy.source_calendar_id)} required
          value={copy.target_calendar_id} onChange={(target_calendar_id) => setCopy({ ...copy, target_calendar_id })} />
        <div className="grid gap-3 sm:grid-cols-2">
          {[["start_date", "Von"], ["end_date", "Bis"]].map(([key, label]) => <label className="form-group" key={key}>
            <span className="form-label">{label}</span><input type="date" className="form-input" value={copy[key]}
              onChange={(event) => setCopy({ ...copy, [key]: event.target.value })} />
          </label>)}
        </div>
        <label className="form-group">
          <span className="form-label">Termine um Tage verschieben</span>
          <input type="number" className="form-input" min={-366} max={366} value={copy.offset_days}
            onChange={(event) => setCopy({ ...copy, offset_days: Number(event.target.value) })} />
        </label>
        <div className="flex flex-wrap gap-3">
          {[
            ["include_participant", "Teilnehmer übernehmen"], ["include_lecturer", "Dozenten übernehmen"],
            ["include_room", "Räume übernehmen"],
          ].map(([key, label]) => <label key={key} className="flex items-center gap-2">
            <input type="checkbox" checked={copy[key]} disabled={!copy.offset_days}
              onChange={(event) => setCopy({ ...copy, [key]: event.target.checked })} />{label}
          </label>)}
        </div>
        <p className="text-sm text-muted-foreground">Mit einer Datumsverschiebung können Zuordnungen übernommen werden. Bei belegten Zeiten wird die Kopie abgebrochen.</p>
        <button className="btn btn-primary" disabled={busy}>Kopieren</button>
      </form>}
  </div>;
}
