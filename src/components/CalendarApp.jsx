"use client";

import { useState, useEffect, useCallback, useMemo, useId, useRef } from "react";
import axios from "axios";
import { CalendarCopyForm, CalendarRecordForm, SelectRecord } from "./CalendarManagement";
import CalendarSidebar from "./CalendarSidebar";
import SeriesPlanner from "./SeriesPlanner";
import CalendarTimeline from "./CalendarTimeline";
import { calendarDate, readCalendarDate } from "./calendar-date";
import { SignOutButton } from "./SignOutButton";
import { planSessions } from "../server/approved-plan";
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Trash2,
  X,
  Check,
  Download,
  FileText,
  FileSpreadsheet,
  CalendarDays,
  LayoutGrid,
  List,
  Lock,
  MessageCircle,
  Repeat,
  Send
} from "lucide-react";

const API = "/api";

function apiError(error, fallback) {
  return error?.response?.data?.detail || fallback;
}

// Days of week in German
const DAYS_DE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const DAYS_FULL_DE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MONTHS_DE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

// 1 UE (Unterrichtseinheit) = 45 Minuten
const UE_MINUTES = 45;

// Color options
const COLORS = [
  '#4F46E5', '#6366F1', '#8B5CF6', '#A855F7',
  '#EC4899', '#F43F5E', '#EF4444', '#F97316',
  '#F59E0B', '#84CC16', '#22C55E', '#10B981',
  '#14B8A6', '#06B6D4', '#0EA5E9', '#3B82F6'
];

function makeApi(locationId) {
  return axios.create({ baseURL: API, params: locationId ? { location_id: locationId } : {} });
}

const Modal = ({ isOpen, onClose, title, children, wide }) => {
  const dialog = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!isOpen || !element) return;
    element.showModal();
    return () => element.close();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog ref={dialog} className={`modal-content ${wide ? "modal-wide" : ""}`}
      aria-labelledby={titleId} data-testid="modal-content"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="flex items-center justify-between p-6 border-b border-border">
        <h2 id={titleId} className="text-xl font-heading font-bold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Schließen" className="btn-ghost p-2 rounded-full" data-testid="modal-close-btn">
          <X size={20} />
        </button>
      </div>
      <div className="modal-body p-6 overflow-y-auto">{children}</div>
    </dialog>
  );
};

// Unavailability Editor - für Zeiten wo NICHT verfügbar
const UnavailabilityEditor = ({ unavailabilities, onChange }) => {
  const addSlot = () => {
    onChange([...unavailabilities, {
      date: calendarDate(new Date()),
      day_of_week: null,
      start_time: '09:00',
      end_time: '18:00',
      reason: ''
    }]);
  };

  const updateSlot = (index, field, value) => {
    const updated = [...unavailabilities];
    updated[index] = { ...updated[index], [field]: value };
    // If date is set, clear day_of_week and vice versa
    if (field === 'date' && value) {
      updated[index].day_of_week = null;
    }
    if (field === 'day_of_week' && value !== null) {
      updated[index].date = '';
    }
    onChange(updated);
  };

  const removeSlot = (index) => {
    onChange(unavailabilities.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <label className="form-label">Nicht-Verfügbarkeit <span className="text-xs text-muted-foreground">(Standard: Mo-Fr 9-17 Uhr verfügbar)</span></label>
        <button type="button" onClick={addSlot} className="btn btn-ghost text-sm" data-testid="add-unavailability-btn">
          <Plus size={16} /> Hinzufügen
        </button>
      </div>
      {unavailabilities.map((slot, index) => (
        <div key={index} className="p-3 bg-error/5 border border-error/20 rounded-lg space-y-2">
          <div className="flex gap-2 items-center">
            <select
              value={slot.day_of_week !== null ? 'weekly' : 'date'}
              onChange={e => {
                if (e.target.value === 'weekly') {
                  updateSlot(index, 'day_of_week', 0);
                } else {
                  updateSlot(index, 'date', calendarDate(new Date()));
                }
              }}
              className="form-input w-32"
            >
              <option value="date">Einmalig</option>
              <option value="weekly">Wöchentlich</option>
            </select>

            {slot.day_of_week !== null ? (
              <select
                value={slot.day_of_week}
                onChange={e => updateSlot(index, 'day_of_week', parseInt(e.target.value))}
                className="form-input flex-1"
              >
                {DAYS_FULL_DE.map((day, i) => (
                  <option key={i} value={i}>{day}</option>
                ))}
              </select>
            ) : (
              <input
                type="date"
                value={slot.date || ''}
                onChange={e => updateSlot(index, 'date', e.target.value)}
                className="form-input flex-1"
              />
            )}

            <button type="button" onClick={() => removeSlot(index)} className="btn-ghost p-2 text-error">
              <Trash2 size={16} />
            </button>
          </div>
          <div className="flex gap-2 items-center">
            <input
              type="time"
              value={slot.start_time}
              onChange={e => updateSlot(index, 'start_time', e.target.value)}
              className="form-input w-28"
            />
            <span className="text-muted-foreground">bis</span>
            <input
              type="time"
              value={slot.end_time}
              onChange={e => updateSlot(index, 'end_time', e.target.value)}
              className="form-input w-28"
            />
            <input
              type="text"
              value={slot.reason || ''}
              onChange={e => updateSlot(index, 'reason', e.target.value)}
              className="form-input flex-1"
              placeholder="Grund (optional)"
            />
          </div>
        </div>
      ))}
      {unavailabilities.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-2 bg-success/5 rounded-lg">
          Keine Einschränkungen - verfügbar Mo-Fr 9:00-18:00 Uhr
        </p>
      )}
    </div>
  );
};

// Lecturer Form
const LecturerForm = ({ lecturer, onSave, onClose, minPasswordLength }) => {
  const [form, setForm] = useState({
    name: lecturer?.name || '',
    color: lecturer?.color || COLORS[0],
    unavailabilities: lecturer?.unavailabilities || [],
    notes: lecturer?.notes || '',
    email: lecturer?.user?.email || '',
    password: ''
  });

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave({ ...form, email: form.email || null, password: form.password || undefined });
    } catch (error) {
      setError(apiError(error, "Dozent konnte nicht gespeichert werden."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="form-group">
        <label htmlFor="lecturer-name" className="form-label">Name *</label>
        <input id="lecturer-name"
          type="text"
          value={form.name}
          onChange={e => setForm({ ...form, name: e.target.value })}
          className="form-input"
          placeholder="Name des Dozenten"
          required
          data-testid="lecturer-name-input"
        />
      </div>
      <div className="border border-border rounded-lg p-4 bg-accent/30">
        <h3 className="font-medium mb-3 flex items-center gap-2"><Lock size={16} /> Zugangsdaten (optional)</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="form-label">E-Mail</span>
            <input type="email" className="form-input" placeholder="dozent@email.de" value={form.email} required={Boolean(form.password)}
              onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </label>
          <label>
            <span className="form-label">{lecturer?.user ? "Neues Passwort" : "Passwort"}</span>
            <input type="password" autoComplete="new-password" minLength={minPasswordLength} maxLength={128}
              placeholder={lecturer?.user ? "(unverändert)" : "Passwort setzen"}
              required={Boolean(form.email && !lecturer?.user)} className="form-input" value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })} />
          </label>
        </div>
        <p className="text-xs text-muted-foreground mt-2">Mit diesen Daten kann sich der Dozent einloggen und seine Termine sehen.</p>
      </div>
      <div className="form-group">
        <label className="form-label">Farbe</label>
        <div className="flex flex-wrap gap-2">
          {COLORS.map(color => (
            <button
              key={color}
              type="button"
              onClick={() => setForm({ ...form, color })}
              className={`w-8 h-8 rounded-full transition-transform ${form.color === color ? 'ring-2 ring-offset-2 ring-primary scale-110' : ''}`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">Bemerkungen</label>
        <textarea
          value={form.notes}
          onChange={e => setForm({ ...form, notes: e.target.value })}
          className="form-input min-h-[60px] resize-y"
          placeholder="Notizen zum Dozenten..."
        />
      </div>
      {error && <p role="alert" className="text-error">{error}</p>}
      <UnavailabilityEditor
        unavailabilities={form.unavailabilities}
        onChange={unavailabilities => setForm({ ...form, unavailabilities })}
      />
      <div className="flex gap-3 pt-4">
        <button type="button" onClick={onClose} className="btn btn-secondary flex-1">Abbrechen</button>
        <button type="submit" disabled={saving} className="btn btn-primary flex-1"><Check size={18} /> Speichern</button>
      </div>
    </form>
  );
};

// Participant Form
const ParticipantForm = ({ participant, onSave, onClose }) => {
  const [form, setForm] = useState({
    name: participant?.name || '',
    color: participant?.color || COLORS[4],
    unavailabilities: participant?.unavailabilities || [],
    program_start: participant?.program_start || '',
    program_end: participant?.program_end || '',
    notes: participant?.notes || ''
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave(form);
    } catch (error) {
      setError(apiError(error, "Teilnehmer konnte nicht gespeichert werden."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="form-group">
        <label className="form-label">Name</label>
        <input
          type="text"
          value={form.name}
          onChange={e => setForm({ ...form, name: e.target.value })}
          className="form-input"
          placeholder="Name des Teilnehmers"
          required
          data-testid="participant-name-input"
        />
      </div>
      <div className="form-group">
        <label className="form-label">Farbe</label>
        <div className="flex flex-wrap gap-2">
          {COLORS.map(color => (
            <button
              key={color}
              type="button"
              onClick={() => setForm({ ...form, color })}
              className={`w-8 h-8 rounded-full transition-transform ${form.color === color ? 'ring-2 ring-offset-2 ring-primary scale-110' : ''}`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="form-group">
          <label className="form-label">Maßnahme Start</label>
          <input
            type="date"
            value={form.program_start}
            onChange={e => setForm({ ...form, program_start: e.target.value })}
            className="form-input"
          />
        </div>
        <div className="form-group">
          <label className="form-label">Maßnahme Ende</label>
          <input
            type="date"
            value={form.program_end}
            onChange={e => setForm({ ...form, program_end: e.target.value })}
            className="form-input"
          />
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">Bemerkungen / Akte</label>
        <textarea
          value={form.notes}
          onChange={e => setForm({ ...form, notes: e.target.value })}
          className="form-input min-h-[80px] resize-y"
          placeholder="Wichtige Informationen zum Teilnehmer, Besonderheiten, Kontaktdaten..."
          data-testid="participant-notes-input"
        />
      </div>
      <UnavailabilityEditor
        unavailabilities={form.unavailabilities}
        onChange={unavailabilities => setForm({ ...form, unavailabilities })}
      />
      {error && <p role="alert" className="text-error">{error}</p>}
      <div className="flex gap-3 pt-4">
        <button type="button" onClick={onClose} className="btn btn-secondary flex-1">Abbrechen</button>
        <button type="submit" disabled={saving} className="btn btn-primary flex-1"><Check size={18} /> Speichern</button>
      </div>
    </form>
  );
};

// Participant Detail View (Akte)
const ParticipantDetailView = ({ participant, onClose, api, locationId }) => {
  const [events, setEvents] = useState([]);
  const [stats, setStats] = useState(null);
  const [dateFilter, setDateFilter] = useState({ start: '', end: '' });
  const [loading, setLoading] = useState(true);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`participants/${participant.id}/events`, { params: {
        start_date: dateFilter.start || undefined,
        end_date: dateFilter.end || undefined
      } });
      setEvents(res.data.events);
      setStats(res.data.statistics);
    } catch (e) {
      console.error('Error loading events:', e);
    }
    setLoading(false);
  }, [api, participant.id, dateFilter]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleExport = (format) => {
    const params = new URLSearchParams();
    params.append('participant_id', participant.id);
    if (locationId) params.set('location_id', locationId);
    if (dateFilter.start) params.append('start_date', dateFilter.start);
    if (dateFilter.end) params.append('end_date', dateFilter.end);
    window.open(`${API}/export/${format}?${params.toString()}`, '_blank');
  };

  return (
    <div className="space-y-6">
      {/* Participant Info */}
      <div className="flex items-start gap-4">
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center text-white text-2xl font-bold"
          style={{ backgroundColor: participant.color }}
        >
          {participant.name.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1">
          <h3 className="text-xl font-bold">{participant.name}</h3>
          {participant.program_start && participant.program_end && (
            <p className="text-sm text-muted-foreground">
              Maßnahme: {readCalendarDate(participant.program_start).toLocaleDateString('de-DE')} - {readCalendarDate(participant.program_end).toLocaleDateString('de-DE')}
            </p>
          )}
          {participant.notes && (
            <div className="mt-2 p-3 bg-accent rounded-lg text-sm">
              <strong>Bemerkungen:</strong> {participant.notes}
            </div>
          )}
        </div>
      </div>

      {/* Statistics */}
      {stats && (
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-primary/5 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-primary">{stats.total_events}</div>
            <div className="text-sm text-muted-foreground">Termine</div>
          </div>
          <div className="bg-success/5 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-success">{stats.total_ue}</div>
            <div className="text-sm text-muted-foreground">UE gesamt</div>
          </div>
          <div className="bg-info/5 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-info">{Math.round(stats.total_minutes / 60)}</div>
            <div className="text-sm text-muted-foreground">Stunden</div>
          </div>
        </div>
      )}

      {/* Filter & Export */}
      <div className="flex flex-wrap gap-4 items-end">
        <div className="form-group mb-0">
          <label className="form-label text-xs">Von</label>
          <input
            type="date"
            value={dateFilter.start}
            onChange={e => setDateFilter({ ...dateFilter, start: e.target.value })}
            className="form-input h-9"
          />
        </div>
        <div className="form-group mb-0">
          <label className="form-label text-xs">Bis</label>
          <input
            type="date"
            value={dateFilter.end}
            onChange={e => setDateFilter({ ...dateFilter, end: e.target.value })}
            className="form-input h-9"
          />
        </div>
        <button onClick={() => handleExport('pdf')} className="btn btn-secondary h-9">
          <FileText size={16} /> PDF
        </button>
        <button onClick={() => handleExport('excel')} className="btn btn-secondary h-9">
          <FileSpreadsheet size={16} /> Excel
        </button>
      </div>

      {/* Events List */}
      <div className="space-y-2 max-h-64 overflow-y-auto">
        {loading ? (
          <p className="text-center py-4 text-muted-foreground">Lädt...</p>
        ) : events.length === 0 ? (
          <p className="text-center py-4 text-muted-foreground">Keine Termine gefunden</p>
        ) : (
          events.map(event => (
            <div key={event.id} className="flex items-center gap-3 p-3 bg-accent/50 rounded-lg">
              <div className="text-sm font-mono w-24">
                {readCalendarDate(event.date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })}
              </div>
              <div className="text-sm w-24">
                {event.start_time} - {event.end_time}
              </div>
              <div className="flex-1">
                <div className="font-medium">{event.title}{event.room_name && <span className="ml-1 text-xs">· {event.room_name}</span>}</div>
                {event.topic && <div className="text-xs text-primary">{event.topic}</div>}
              </div>
              <div className="text-sm text-muted-foreground">{event.lecturer_name}</div>
            </div>
          ))
        )}
      </div>

      <button onClick={onClose} className="btn btn-secondary w-full">Schließen</button>
    </div>
  );
};

// Event Form
const EventForm = ({ event, lecturers, participants, calendars, rooms, onSave, onClose, onDelete }) => {
  const isExistingEvent = event && event.id;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const [form, setForm] = useState({
    title: event?.title || 'Termin',
    date: event?.date || calendarDate(new Date()),
    start_time: event?.start_time || '09:00',
    end_time: event?.end_time || '10:00',
    lecturer_id: event?.lecturer_id || '',
    participant_id: event?.participant_id || '',
    calendar_id: event?.calendar_id || '',
    room_id: event?.room_id || '',
    notes: event?.notes || '',
    topic: event?.topic || ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveError("");
    try {
      await onSave(form);
    } catch (error) {
      setSaveError(apiError(error, "Termin konnte nicht gespeichert werden."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    if (isExistingEvent && onDelete) {
      setIsDeleting(true);
      try {
        await onDelete(event.id);
      } catch (error) {
        setSaveError(apiError(error, "Termin konnte nicht gelöscht werden."));
      } finally {
        setIsDeleting(false);
      }
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {saveError && <p role="alert" className="text-error">{saveError}</p>}
      <div className="form-group">
        <label className="form-label">Titel</label>
        <input
          type="text"
          value={form.title}
          onChange={e => setForm({ ...form, title: e.target.value })}
          className="form-input"
          placeholder="Terminbezeichnung"
          required
        />
      </div>
      <div className="form-group">
        <label className="form-label">Datum</label>
        <input
          type="date"
          value={form.date}
          onChange={e => setForm({ ...form, date: e.target.value })}
          className="form-input"
          required
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="form-group">
          <label className="form-label">Von</label>
          <input
            type="time"
            value={form.start_time}
            onChange={e => setForm({ ...form, start_time: e.target.value })}
            className="form-input"
            required
          />
        </div>
        <div className="form-group">
          <label className="form-label">Bis</label>
          <input
            type="time"
            value={form.end_time}
            onChange={e => setForm({ ...form, end_time: e.target.value })}
            className="form-input"
            required
          />
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">Dozent <span className="text-xs text-muted-foreground">(optional)</span></label>
        <select
          value={form.lecturer_id || ''}
          onChange={e => setForm({ ...form, lecturer_id: e.target.value || null })}
          className="form-input"
        >
          <option value="">Kein Dozent</option>
          {lecturers.map(l => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label">Teilnehmer <span className="text-xs text-muted-foreground">(optional)</span></label>
        <select
          value={form.participant_id || ''}
          onChange={e => setForm({ ...form, participant_id: e.target.value || null })}
          className="form-input"
        >
          <option value="">Kein Teilnehmer</option>
          {participants.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>
      <SelectRecord label="Kalender" value={form.calendar_id} options={calendars}
        onChange={(calendar_id) => setForm({ ...form, calendar_id })} />
      <SelectRecord label="Raum" value={form.room_id} options={rooms.filter((room) => room.is_active || room.id === form.room_id)}
        onChange={(room_id) => setForm({ ...form, room_id })} />
      {form.topic && (
        <div className="form-group">
          <label className="form-label">Thema</label>
          <input
            type="text"
            value={form.topic}
            onChange={e => setForm({ ...form, topic: e.target.value })}
            className="form-input bg-primary/5"
          />
        </div>
      )}
      <div className="form-group">
        <label className="form-label">Notizen</label>
        <textarea
          value={form.notes}
          onChange={e => setForm({ ...form, notes: e.target.value })}
          className="form-input min-h-[60px] resize-y"
          placeholder="Notizen zum Termin..."
        />
      </div>
      <div className="flex gap-3 pt-4">
        {isExistingEvent && (
          <button
            type="button"
            onClick={handleDelete}
            className={`btn ${confirmDelete ? 'btn-danger animate-pulse' : 'btn-secondary text-error'}`}
            disabled={isDeleting}
          >
            <Trash2 size={18} /> {isDeleting ? 'Löscht...' : confirmDelete ? 'Bestätigen' : 'Löschen'}
          </button>
        )}
        <button type="button" onClick={onClose} className="btn btn-secondary flex-1">Abbrechen</button>
        <button type="submit" disabled={isSaving} className="btn btn-primary flex-1"><Check size={18} /> Speichern</button>
      </div>
    </form>
  );
};

const AISuggestionsModal = ({ isOpen, onClose, lecturers, participants, calendars, rooms, programs, api, onCreateEvents, today, onSeriesSaved }) => {
  const [mode, setMode] = useState("chat");
  const [hasOpenedSeries, setHasOpenedSeries] = useState(false);
  const [form, setForm] = useState(() => {
    const end = readCalendarDate(today);
    end.setDate(end.getDate() + 60);
    return {
    participant_id: '',
    program_id: '',
    approved_ue: '',
    curriculum_text: '',
    calendar_id: '',
    room_id: '',
    earliest_start: '',
    latest_end: '',
    sessions_count: '',
    sessions_per_week: 2,
    lecturer_ids: [],
    no_lecturer: false,
    ue_per_session: 2,
    start_date: today,
    end_date: calendarDate(end),
    };
  });
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedSuggestions, setSelectedSuggestions] = useState([]);
  const [suggestionError, setSuggestionError] = useState("");
  const [command, setCommand] = useState("");
  const [commandSummary, setCommandSummary] = useState("");

  async function interpretCommand() {
    setLoading(true);
    setSuggestionError("");
    setCommandSummary("");
    try {
      const { data } = await api.post("ai/interpret-chat", {
        message: command, participant_id: form.participant_id, lecturer_id: form.lecturer_ids[0],
        calendar_id: form.calendar_id, room_id: form.room_id,
      });
      if (!data.understood) {
        setSuggestionError(data.error_message);
        return;
      }
      setForm({
        ...form, participant_id: data.participant_id ?? form.participant_id,
        lecturer_ids: data.lecturer_id && !form.lecturer_ids.includes(data.lecturer_id)
          ? [data.lecturer_id] : form.lecturer_ids,
        no_lecturer: !data.lecturer_id && form.lecturer_ids.length === 0,
        calendar_id: data.calendar_id ?? form.calendar_id, room_id: data.room_id ?? form.room_id,
        earliest_start: data.earliest_start ?? form.earliest_start, latest_end: data.latest_end ?? form.latest_end,
        ue_per_session: data.duration_minutes / UE_MINUTES, sessions_count: data.sessions_count,
        start_date: data.start_date, end_date: data.end_date,
      });
      setSuggestions([]);
      setSelectedSuggestions([]);
      setCommandSummary(data.summary);
    } catch (error) {
      setSuggestionError(apiError(error, "Befehl konnte nicht gelesen werden."));
    } finally {
      setLoading(false);
    }
  }

  const handleClose = () => {
    setSuggestionError("");
    setSuggestions([]);
    setSelectedSuggestions([]);
    onClose();
  };

  const days = (new Date(form.end_date) - new Date(form.start_date)) / 86400000 + 1;
  const weeks = Math.max(0, Math.ceil(days / 7)) || 0;
  const durationMinutes = Math.round(form.ue_per_session * UE_MINUTES);
  const selectedProgram = programs.find((program) => program.id === form.program_id);
  const approvedUnits = form.approved_ue === "" ? undefined : Number(form.approved_ue);
  const invalidUnits = approvedUnits !== undefined &&
    (!Number.isInteger(approvedUnits) || approvedUnits < 1 || approvedUnits > 2500);
  const plan = planSessions({
    approvedUnits: invalidUnits ? undefined : approvedUnits,
    programUnits: selectedProgram?.total_ue,
    duration: durationMinutes,
    fallbackCount: Math.min(250, Math.max(1, Number(form.sessions_count) || weeks * form.sessions_per_week)),
    topics: selectedProgram?.topics ?? [],
  });
  const budgetError = invalidUnits ? "Genehmigte UE müssen eine ganze Zahl zwischen 1 und 2500 sein."
    : plan.count === 0 ? "Die genehmigten UE reichen für keinen vollständigen Termin."
    : plan.count > 250 ? "Pro Planung sind höchstens 250 Termine möglich." : "";
  const totalSessions = weeks > 0 && !budgetError ? plan.count : 0;
  const canGenerate = totalSessions > 0 && form.participant_id && (form.no_lecturer || form.lecturer_ids.length);

  const updateForm = (next) => {
    setForm(next);
    setSuggestions([]);
    setSelectedSuggestions([]);
    setSuggestionError("");
  };

  const getSuggestions = async () => {
    if (!canGenerate) return;
    setLoading(true);
    setSuggestionError("");
    setSuggestions([]);
    setSelectedSuggestions([]);

    try {
      const { data } = await api.post("ai/schedule-suggestions", {
        participant_id: form.participant_id,
        lecturer_ids: form.no_lecturer ? [] : form.lecturer_ids,
        program_id: form.program_id || undefined,
        approved_ue: approvedUnits,
        curriculum_text: form.curriculum_text.trim() || undefined,
        calendar_id: form.calendar_id || undefined,
        room_id: form.room_id || undefined,
        earliest_start: form.earliest_start || undefined,
        latest_end: form.latest_end || undefined,
        duration_minutes: durationMinutes,
        sessions_count: totalSessions,
        start_date: form.start_date,
        end_date: form.end_date,
      });
      setSuggestions(data.suggestions ?? []);
      if (data.message) setSuggestionError(data.message);
      setSelectedSuggestions([]);
    } catch (e) {
      setSuggestionError(apiError(e, 'Terminvorschläge konnten nicht geladen werden.'));
    }
    setLoading(false);
  };

  const toggleSuggestion = (index) => {
    setSuggestionError("");
    const slot = suggestions[index];
    if (!selectedSuggestions.includes(index) && selectedSuggestions.some((selected) => {
      const current = suggestions[selected];
      return slot.date === current.date &&
        slot.start_time < current.end_time && slot.end_time > current.start_time;
    })) {
      setSuggestionError("Die Auswahl enthält einen überschneidenden Termin.");
      return;
    }
    if (selectedSuggestions.includes(index)) {
      setSelectedSuggestions(selectedSuggestions.filter(i => i !== index));
    } else {
      setSelectedSuggestions([...selectedSuggestions, index]);
    }
  };

  const createSelected = async () => {
    if (selectedSuggestions.length === 0) return;

    const eventsToCreate = selectedSuggestions.map(i => ({
      title: suggestions[i].topic || `Termin (${suggestions[i].ue_count ?? form.ue_per_session} UE)`,
      date: suggestions[i].date,
      start_time: suggestions[i].start_time,
      end_time: suggestions[i].end_time,
      lecturer_id: suggestions[i].lecturer_id,
      participant_id: suggestions[i].participant_id,
      calendar_id: suggestions[i].calendar_id,
      room_id: suggestions[i].room_id,
      topic: suggestions[i].topic || null,
      notes: ''
    }));
    setSuggestionError("");
    setLoading(true);
    try {
      await onCreateEvents(eventsToCreate);
      setSuggestions([]);
      setSelectedSuggestions([]);
      handleClose();
    } catch (error) {
      setSuggestionError(apiError(error, "Termine konnten nicht gespeichert werden."));
    } finally {
      setLoading(false);
    }
  };

  const getLecturerById = (id) => lecturers.find(l => l.id === id);

  const update = (key, value) => updateForm({ ...form, [key]: value });

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="KI-Terminplanung">
      <nav className="planner-tabs flex bg-accent rounded-lg p-1 mb-4" aria-label="Planungsmodus">
        {[["chat", "Chat-Befehl", MessageCircle], ["manual", "Manuelle Eingabe", Sparkles], ["series", "Serienplanung", Repeat]]
          .map(([key, label, Icon]) => <button key={key} type="button" className={`planner-tab ${key === mode ? "bg-surface shadow-sm" : "text-muted-foreground"}`}
            aria-pressed={key === mode} disabled={loading} onClick={() => { setMode(key); if (key === "series") setHasOpenedSeries(true); }}>
            <Icon size={16} className="shrink-0" /> {label}
          </button>)}
      </nav>
      <div hidden={mode !== "series"}>
        {hasOpenedSeries && <SeriesPlanner api={api} startDate={today} lecturers={lecturers}
          participants={participants} calendars={calendars} rooms={rooms} onSaved={onSeriesSaved} />}
      </div>
      {mode !== "series" && <fieldset className="space-y-4" disabled={loading}>
        {suggestionError && <p role="alert" className="text-error text-sm">{suggestionError}</p>}
        {mode === "chat" ? <>
          <div className="planner-intro">
            <h3><MessageCircle size={20} /> Beschreiben Sie Ihre Terminwünsche</h3>
            <p>z.B. „Mach 10 Termine ab nächster Woche, 2 UE pro Termin, nur nachmittags“</p>
          </div>
          <SelectRecord label="Teilnehmer (optional vorab wählen)" options={participants} value={form.participant_id}
            empty="Im Chat-Befehl angeben..." onChange={(value) => {
              update("participant_id", value);
              setCommandSummary("");
            }} />
          <form className="flex items-center gap-2" onSubmit={(event) => {
            event.preventDefault();
            if (command.trim()) void interpretCommand();
          }}>
            <input id="planning-command" aria-label="Terminwunsch" className="form-input" value={command} maxLength={2000}
              placeholder="Schreiben Sie Ihren Terminwunsch..." onChange={(event) => {
                setCommand(event.target.value);
                setCommandSummary("");
                setSuggestions([]);
                setSelectedSuggestions([]);
                setSuggestionError("");
              }} />
            <button type="submit" className="btn btn-primary shrink-0" disabled={!command.trim()} aria-label="Terminwunsch senden">
              <Send size={18} />
            </button>
          </form>
          {commandSummary && <>
            <p className="text-sm" role="status">{commandSummary}</p>
            <button type="button" className="btn btn-secondary" onClick={() => setMode("manual")}>Angaben prüfen</button>
          </>}
        </> : <>
          <div className="planner-intro">
            <h3><Sparkles size={20} /> Intelligente Terminplanung</h3>
            <p>Die KI berücksichtigt automatisch <strong>Verhinderungen, geblockte Termine, Dozenten-Verfügbarkeit</strong>.</p>
          </div>
          <SelectRecord label="Teilnehmer *" options={participants} value={form.participant_id} empty="Auswählen..."
            onChange={(value) => update("participant_id", value)} />
          <fieldset className="space-y-2">
            <legend className="form-label">Dozenten</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.no_lecturer}
                onChange={(event) => updateForm({ ...form, no_lecturer: event.target.checked, lecturer_ids: [] })} />
              Kein Dozent
            </label>
            {!form.no_lecturer && lecturers.length > 0 && <div className="max-h-32 overflow-y-auto space-y-2">
              {lecturers.map((lecturer) => {
                const checked = form.lecturer_ids.includes(lecturer.id);
                return <label key={lecturer.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={checked} disabled={!checked && form.lecturer_ids.length >= 25}
                    onChange={(event) => update("lecturer_ids", event.target.checked
                      ? [...form.lecturer_ids, lecturer.id]
                      : form.lecturer_ids.filter((id) => id !== lecturer.id))} />
                  {lecturer.name}
                </label>;
              })}
            </div>}
          </fieldset>
          <SelectRecord label="Raum (optional)" options={rooms} value={form.room_id} empty="Kein Raum"
            onChange={(value) => update("room_id", value)} />
          <div className="grid grid-cols-2 gap-4">
            {[["start_date", "Zeitraum Start *"], ["end_date", "Zeitraum Ende *"]].map(([key, label]) => (
              <label className="form-group" key={key}>
                <span className="form-label">{label}</span>
                <input type="date" className="form-input" value={form[key]} onChange={(event) => update(key, event.target.value)} />
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="form-group"><span className="form-label">Termine pro Woche</span>
              <select className="form-input" value={form.sessions_per_week} disabled={plan.budget !== undefined}
                onChange={(event) => updateForm({ ...form, sessions_count: "", sessions_per_week: Number(event.target.value) })}>
                {[1, 2, 3, 4, 5].map((count) => <option key={count} value={count}>{count} {count === 1 ? "Termin" : "Termine"}/Woche</option>)}
              </select>
            </label>
            <label className="form-group"><span className="form-label">UE pro Termin</span>
              <select className="form-input" value={form.ue_per_session} onChange={(event) => update("ue_per_session", Number(event.target.value))}>
                {[1, 2, 3, 4].map((count) => <option key={count} value={count}>{count} UE ({count * UE_MINUTES} Min)</option>)}
                {![1, 2, 3, 4].includes(form.ue_per_session) && <option value={form.ue_per_session}>{Math.round(form.ue_per_session * UE_MINUTES)} Min</option>}
              </select>
            </label>
          </div>
          <details className="space-y-3">
            <summary className="cursor-pointer font-medium">Lehrplan und genehmigte UE</summary>
            <SelectRecord label="Maßnahme" options={programs} value={form.program_id} empty="Keine Maßnahme"
              onChange={(value) => update("program_id", value)} />
            <label className="form-group block">
              <span className="form-label">Genehmigte UE</span>
              <input className="form-input" type="number" min={1} max={2500} value={form.approved_ue}
                aria-invalid={invalidUnits}
                placeholder={selectedProgram?.total_ue ? String(selectedProgram.total_ue) : "Optional"}
                onChange={(event) => update("approved_ue", event.target.value)} />
            </label>
            <label className="form-group block">
              <span className="form-label">Lehrplantext (optional)</span>
              <textarea className="form-input min-h-24 resize-y" value={form.curriculum_text} maxLength={30000}
                onChange={(event) => update("curriculum_text", event.target.value)} />
            </label>
          </details>
          {budgetError && <p role="alert" className="text-error text-sm">{budgetError}</p>}
          <div className="bg-accent/50 rounded-lg p-3 text-sm">
            <h3 className="font-medium mb-2">Planungsübersicht:</h3>
            <dl className="grid grid-cols-2 gap-2">
              <dt className="text-muted-foreground">Zeitraum:</dt><dd>{weeks} Wochen</dd>
              {plan.budget === undefined
                ? <><dt className="text-muted-foreground">Termine pro Woche:</dt><dd>{form.sessions_per_week}</dd></>
                : <><dt className="text-muted-foreground">UE-Budget:</dt><dd>{plan.budget} UE</dd></>}
              <dt className="text-muted-foreground">UE pro Termin:</dt><dd>{form.ue_per_session} UE ({durationMinutes} Min)</dd>
              <dt className="text-muted-foreground">Gesamt Termine:</dt><dd>{totalSessions ? `ca. ${totalSessions}` : "–"}</dd>
              <dt className="text-muted-foreground">Gesamt UE:</dt>
              <dd className="font-medium text-primary">
                {totalSessions ? `${(totalSessions * durationMinutes / UE_MINUTES).toLocaleString("de-DE", { maximumFractionDigits: 2 })} UE` : "–"}
              </dd>
            </dl>
          </div>
          <div className="bg-info/10 rounded-lg p-3 text-xs text-muted-foreground">
            <strong>Automatisch berücksichtigt:</strong>
            <ul className="list-disc ml-4 mt-1 space-y-1">
              <li>Verhinderungen des Teilnehmers (sonst 9-18 Uhr)</li>
              <li>Bereits gebuchte Termine des Teilnehmers</li>
              <li>Verhinderungen und Termine des Dozenten</li>
              <li>Dozent wird nicht doppelt eingesetzt</li>
            </ul>
          </div>
        </>}
        {(mode === "manual" || commandSummary) && <button type="button" onClick={getSuggestions}
          className="btn btn-primary w-full" disabled={!canGenerate || loading}>
          {loading ? "Analysiere..." : <><Sparkles size={18} /> Vorschläge generieren</>}
        </button>}

        {suggestions.length > 0 && (
          <div className="space-y-3 border-t pt-4">
            <div className="flex justify-between items-center">
              <h3 className="font-medium">
                Vorschläge <span className="text-muted-foreground">({selectedSuggestions.length} ausgewählt)</span>
              </h3>
              <div className="flex gap-2">
                <button onClick={() => setSelectedSuggestions(suggestions.map((_, i) => i))} className="text-xs text-primary hover:underline">Alle</button>
                <button onClick={() => setSelectedSuggestions([])} className="text-xs text-muted-foreground hover:underline">Keine</button>
                <button onClick={getSuggestions} className="text-xs text-primary hover:underline">Neue Vorschläge</button>
              </div>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-2">
              {suggestions.map((s, i) => {
                const lecturer = getLecturerById(s.lecturer_id);
                const isSelected = selectedSuggestions.includes(i);
                return (
                  <div
                    key={i}
                    className={`p-3 rounded-lg cursor-pointer transition-all ${isSelected ? 'bg-primary/10 ring-2 ring-primary' : 'bg-accent/50 hover:bg-accent'}`}
                    onClick={() => toggleSuggestion(i)}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="font-medium">
                          {readCalendarDate(s.date).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}
                          <span className="text-muted-foreground ml-2">{s.start_time} - {s.end_time}</span>
                        </div>
                        {s.topic && <div className="text-sm text-primary mt-1">{s.topic}</div>}
                        {lecturer && <div className="text-xs text-muted-foreground mt-1">{lecturer.name}</div>}
                      </div>
                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center ${isSelected ? 'bg-primary border-primary text-white' : 'border-muted-foreground'}`}>
                        {isSelected && <Check size={12} />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              onClick={createSelected}
              className="btn btn-primary w-full"
              disabled={loading || selectedSuggestions.length === 0}
            >
              <Check size={18} /> {selectedSuggestions.length} Termine übernehmen
            </button>
          </div>
        )}
      </fieldset>}
    </Modal>
  );
};

// Month Calendar View
const MonthCalendarView = ({ events, lecturers, participants, onEventClick, onDateClick, currentDate, today }) => {
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDate = new Date(firstDay);
  startDate.setDate(startDate.getDate() - ((firstDay.getDay() + 6) % 7));

  const days = [];
  const current = new Date(startDate);
  while (current <= lastDay || days.length % 7 !== 0) {
    days.push(new Date(current));
    current.setDate(current.getDate() + 1);
  }


  const getEventsForDate = (date) => {
    const dateStr = calendarDate(date);
    return events.filter(e => e.date === dateStr);
  };

  const getLecturerById = (id) => lecturers.find(l => l.id === id);
  const getParticipantById = (id) => participants.find(p => p.id === id);

  return (
    <div className="bg-surface rounded-xl border border-border shadow-sm">
      <div className="p-4">
        <div className="grid grid-cols-7 mb-2">
          {DAYS_DE.map(day => (
            <div key={day} className="text-center text-sm font-medium text-muted-foreground py-2">{day}</div>
          ))}
        </div>
        <div className="calendar-grid">
          {days.map((day, i) => {
            const dateStr = calendarDate(day);
            const dayEvents = getEventsForDate(day);
            const isCurrentMonth = day.getMonth() === month;
            const isToday = dateStr === today;

            return (
              <div
                key={i}
                className={`calendar-cell ${!isCurrentMonth ? 'other-month' : ''} ${isToday ? 'today' : ''}`}
                onClick={() => onDateClick(day)}
              >
                <div className={`text-sm font-medium mb-1 ${isToday ? 'text-primary' : ''}`}>{day.getDate()}</div>
                <div className="space-y-1">
                  {dayEvents.slice(0, 3).map(event => {
                    const lecturer = getLecturerById(event.lecturer_id);
                    const participant = getParticipantById(event.participant_id);
                    const eventColor = lecturer?.color || participant?.color || '#6B7280';
                    const displayText = event.topic || participant?.name || event.title || 'Termin';
                    return (
                      <div
                        key={event.id}
                        className="event-chip"
                        style={{ backgroundColor: `${eventColor}20`, borderLeft: `3px solid ${eventColor}` }}
                        onClick={e => { e.stopPropagation(); onEventClick(event); }}
                      >
                        <span className="font-mono text-xs">{event.start_time}</span> {displayText}{event.room_name ? ` · ${event.room_name}` : ''}
                      </div>
                    );
                  })}
                  {dayEvents.length > 3 && (
                    <div className="text-xs text-muted-foreground text-center">+{dayEvents.length - 3}</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const recordTitles = {
  rooms: ["Neuer Raum", "Raum bearbeiten"],
  calendars: ["Neuer Kalender", "Kalender bearbeiten"],
  programs: ["Neue Maßnahme erstellen", "Maßnahme bearbeiten"],
  locations: ["Neuer Standort", "Standort bearbeiten"],
  partners: ["Neuer Partner", "Partner bearbeiten"],
};

function Workspace({ role, locationId, locations, setLocationId, onLocationsChange, locationName, today, activeTab, setActiveTab, minPasswordLength }) {
  const api = useMemo(() => makeApi(locationId), [locationId]);
  const [rooms, setRooms] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [partners, setPartners] = useState([]);
  const [roomFilter, setRoomFilter] = useState("");
  const [calendarFilter, setCalendarFilter] = useState("");
  const [management, setManagement] = useState(null);
  const [copySource, setCopySource] = useState(null);
  const [status, setStatus] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [error, setError] = useState("");
  const [lecturers, setLecturers] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [calendars, setCalendars] = useState([]);
  const [events, setEvents] = useState([]);
  const [currentDate, setCurrentDate] = useState(() => readCalendarDate(today));
  const [viewMode, setViewMode] = useState('month'); // month, week, day

  const [activeParticipants, setActiveParticipants] = useState([]);

  const [lecturerModal, setLecturerModal] = useState({ open: false, data: null });
  const [participantModal, setParticipantModal] = useState({ open: false, data: null });
  const [participantDetailModal, setParticipantDetailModal] = useState({ open: false, data: null });
  const [eventModal, setEventModal] = useState({ open: false, data: null });
  const [aiModal, setAiModal] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [lecRes, partRes, calRes, evRes, roomRes, programRes] = await Promise.all(
        ["lecturers", "participants", "calendars", "events", "rooms", "programs"].map((key) => api.get(key)),
      );
      setLecturers(lecRes.data);
      setParticipants(partRes.data);
      setCalendars(calRes.data);
      setCalendarFilter((selected) => calRes.data.some(({ id }) => id === selected) ? selected : "");
      setRoomFilter((selected) => roomRes.data.some(({ id }) => id === selected) ? selected : "");
      setEvents(evRes.data);
      setRooms(roomRes.data);
      setPrograms(programRes.data);
    } catch (error) {
      setError(apiError(error, "Kalenderdaten konnten nicht geladen werden."));
    }
  }, [api]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadPartners = useCallback(async () => {
    if (role !== "admin") return;
    try {
      const { data } = await api.get("partners");
      setPartners(data);
    } catch (error) {
      setError(apiError(error, "Partner konnten nicht geladen werden."));
    }
  }, [api, role]);

  useEffect(() => {
    if (activeTab === "locations") void loadPartners();
  }, [activeTab, loadPartners]);

  async function reloadRecords(section) {
    if (section === "locations") onLocationsChange((await api.get("locations")).data);
    if (section === "partners" || section === "locations") await loadPartners();
    await loadData();
  }

  function openRecord(section, item = null) {
    if (section === "participants") setParticipantModal({ open: true, data: item });
    else if (section === "lecturers") setLecturerModal({ open: true, data: item });
    else setManagement({ section, item });
  }

  async function deleteRecord(section, item) {
    if (!window.confirm(item.name + " löschen?")) return;
    try {
      await api.delete(section + "/" + item.id);
      if (section === "participants") setActiveParticipants((selected) => selected.filter((id) => id !== item.id));
      await reloadRecords(section);
    } catch (error) {
      setError(apiError(error, "Eintrag konnte nicht gelöscht werden."));
    }
  }

  async function migrateLocations() {
    if (!window.confirm("Alle Einträge ohne Standort dem Hauptstandort zuordnen?")) return;
    try {
      const { data } = await api.post("locations/migrate", {});
      setStatus(data.migrated + " Einträge zugeordnet.");
      await loadData();
    } catch (error) {
      setError(apiError(error, "Einträge konnten nicht zugeordnet werden."));
    }
  }

  const activeCalendars = new Set(calendars.filter((calendar) => calendar.is_active).map((calendar) => calendar.id));
  const filteredEvents = events.filter((event) =>
    (calendarFilter || !event.calendar_id || activeCalendars.has(event.calendar_id)) &&
    (!calendarFilter || event.calendar_id === calendarFilter) &&
    (!roomFilter || event.room_id === roomFilter) &&
    (!activeParticipants.length || activeParticipants.includes(event.participant_id)),
  ).map((event) => ({
    ...event,
    room_name: rooms.find((room) => room.id === event.room_id)?.name,
  }));

  const handleSaveLecturer = async (data) => {
    if (lecturerModal.data) await api.put("lecturers/" + lecturerModal.data.id, data);
    else await api.post("lecturers", data);
    await loadData();
    setLecturerModal({ open: false, data: null });
  };

  const handleSaveParticipant = async (data) => {
    if (participantModal.data) await api.put("participants/" + participantModal.data.id, data);
    else await api.post("participants", data);
    await loadData();
    setParticipantModal({ open: false, data: null });
  };

  const handleSaveEvent = async (data) => {
    if (eventModal.data?.id) await api.put("events/" + eventModal.data.id, data);
    else await api.post("events", data);
    await loadData();
    setEventModal({ open: false, data: null });
  };

  const handleDeleteEvent = async (id) => {
    await api.delete("events/" + id);
    await loadData();
    setEventModal({ open: false, data: null });
  };

  const handleBulkCreateEvents = async (eventsData) => {
    await api.post("ai/bulk-create-events", eventsData);
    await loadData();
  };

  const handleDateClick = (date) => {
    setEventModal({
      open: true,
      data: { date: calendarDate(date), calendar_id: calendarFilter, room_id: roomFilter }
    });
  };

  const handleExport = (format) => {
    const params = new URLSearchParams();
    if (locationId) params.set('location_id', locationId);
    if (calendarFilter) params.set('calendar_id', calendarFilter);
    if (roomFilter) params.set('room_id', roomFilter);
    if (activeParticipants.length === 1) {
      params.append('participant_id', activeParticipants[0]);
    }
    window.open(`${API}/export/${format}?${params.toString()}`, '_blank');
    setShowExportMenu(false);
  };

  const prevPeriod = () => {
    const newDate = new Date(currentDate);
    if (viewMode === 'month') newDate.setMonth(newDate.getMonth() - 1, 1);
    else if (viewMode === 'week') newDate.setDate(newDate.getDate() - 7);
    else newDate.setDate(newDate.getDate() - 1);
    setCurrentDate(newDate);
  };

  const nextPeriod = () => {
    const newDate = new Date(currentDate);
    if (viewMode === 'month') newDate.setMonth(newDate.getMonth() + 1, 1);
    else if (viewMode === 'week') newDate.setDate(newDate.getDate() + 7);
    else newDate.setDate(newDate.getDate() + 1);
    setCurrentDate(newDate);
  };

  const getHeaderTitle = () => {
    if (viewMode === 'month') return `${MONTHS_DE[currentDate.getMonth()]} ${currentDate.getFullYear()}`;
    if (viewMode === 'week') {
      const start = new Date(currentDate);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      return `${start.getDate()}.${start.getMonth()+1}. - ${end.getDate()}.${end.getMonth()+1}.${end.getFullYear()}`;
    }
    return currentDate.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };

  return (
    <div className="App flex">
      <CalendarSidebar
        role={role} locationName={locationName} activeTab={activeTab} setActiveTab={setActiveTab} mobileOpen={sidebarOpen}
        catalogs={{ participants, lecturers, programs, rooms, calendars, locations, partners }}
        open={openRecord} remove={deleteRecord} copy={setCopySource} migrate={migrateLocations}
        viewParticipant={(data) => setParticipantDetailModal({ open: true, data })}
        activeParticipants={activeParticipants} setActiveParticipants={setActiveParticipants}
        calendarFilter={calendarFilter} selectCalendar={(id) => { setCalendarFilter(id); setSidebarOpen(false); }}
        roomFilter={roomFilter} selectRoom={(id) => { setRoomFilter(id); setSidebarOpen(false); }}
        locationId={locationId} selectLocation={setLocationId}
      />

      <main className="calendar-workspace flex-1 min-w-0 p-4 lg:p-6 overflow-y-auto h-screen">
        <div className="max-w-6xl mx-auto">
          <button type="button" className="mobile-sidebar-button btn btn-secondary mb-3" aria-controls="calendar-sidebar"
            aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(!sidebarOpen)}>Navigation</button>
          {error && <p role="alert" className="text-error mb-4">{error}</p>}
          {status && <p role="status" className="text-muted-foreground mb-4">{status}</p>}
          <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
            <div className="flex flex-wrap items-center gap-2 sm:gap-4">
              <button onClick={prevPeriod} aria-label="Vorheriger Zeitraum" className="btn btn-ghost p-2"><ChevronLeft size={20} /></button>
              <h1 className="text-lg sm:text-2xl font-heading font-bold text-center">{getHeaderTitle()}</h1>
              <button onClick={nextPeriod} aria-label="Nächster Zeitraum" className="btn btn-ghost p-2"><ChevronRight size={20} /></button>
              <button onClick={() => setCurrentDate(readCalendarDate(today))} className="btn btn-secondary text-sm">Heute</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {/* View Mode Toggle */}
              <div className="flex bg-accent rounded-lg p-1">
                <button onClick={() => setViewMode('month')} className={`p-2 rounded ${viewMode === 'month' ? 'bg-surface shadow-sm' : ''}`} title="Monat" aria-label="Monat" aria-pressed={viewMode === 'month'}>
                  <LayoutGrid size={18} />
                </button>
                <button onClick={() => setViewMode('week')} className={`p-2 rounded ${viewMode === 'week' ? 'bg-surface shadow-sm' : ''}`} title="Woche" aria-label="Woche" aria-pressed={viewMode === 'week'}>
                  <CalendarDays size={18} />
                </button>
                <button onClick={() => setViewMode('day')} className={`p-2 rounded ${viewMode === 'day' ? 'bg-surface shadow-sm' : ''}`} title="Tag" aria-label="Tag" aria-pressed={viewMode === 'day'}>
                  <List size={18} />
                </button>
              </div>

              {/* Export */}
              <div className="relative">
                <button onClick={() => setShowExportMenu(!showExportMenu)} className="btn btn-secondary">
                  <Download size={18} /> Export
                </button>
                {showExportMenu && (
                  <div className="absolute right-0 mt-2 w-48 bg-surface rounded-lg shadow-lg border border-border z-50">
                    <button onClick={() => handleExport('pdf')} className="flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-accent rounded-t-lg">
                      <FileText size={18} className="text-error" /> PDF
                    </button>
                    <button onClick={() => handleExport('excel')} className="flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-accent rounded-b-lg">
                      <FileSpreadsheet size={18} className="text-success" /> Excel
                    </button>
                  </div>
                )}
              </div>

              <button onClick={() => setAiModal(true)} className="btn btn-secondary">
                <Sparkles size={18} /> KI-Planung
              </button>
              <button onClick={() => setEventModal({ open: true, data: { calendar_id: calendarFilter, room_id: roomFilter } })} className="btn btn-primary">
                <Plus size={18} /> Neuer Termin
              </button>
              <SignOutButton ghost />
            </div>
          </div>

          <div className="calendar-grid-scroll">
          {viewMode === 'month' && (
            <MonthCalendarView
              events={filteredEvents}
              lecturers={lecturers}
              participants={participants}
              onEventClick={(e) => setEventModal({ open: true, data: e })}
              onDateClick={handleDateClick}
              currentDate={currentDate} today={today}
            />
          )}
          {viewMode === 'week' && (
            <CalendarTimeline week
              events={filteredEvents}
              lecturers={lecturers}
              participants={participants}
              onEventClick={(e) => setEventModal({ open: true, data: e })}
              onDateClick={handleDateClick}
              currentDate={currentDate} today={today}
            />
          )}
          {viewMode === 'day' && (
            <CalendarTimeline
              events={filteredEvents}
              lecturers={lecturers}
              participants={participants}
              onEventClick={(e) => setEventModal({ open: true, data: e })}
              currentDate={currentDate} today={today}
              onDateClick={handleDateClick}
            />
          )}

          </div>
          <p className="text-sm text-muted-foreground mt-4 text-center">
            {filteredEvents.length} Termine {activeParticipants.length > 0 ? '(gefiltert)' : ''}
          </p>
        </div>
      </main>

      {/* Modals */}
      <Modal isOpen={lecturerModal.open} onClose={() => setLecturerModal({ open: false, data: null })} title={lecturerModal.data ? 'Dozent bearbeiten' : 'Neuer Dozent'}>
        <LecturerForm lecturer={lecturerModal.data} minPasswordLength={minPasswordLength} onSave={handleSaveLecturer} onClose={() => setLecturerModal({ open: false, data: null })} />
      </Modal>

      <Modal isOpen={participantModal.open} onClose={() => setParticipantModal({ open: false, data: null })} title={participantModal.data ? 'Teilnehmer bearbeiten' : 'Neuer Teilnehmer'}>
        <ParticipantForm participant={participantModal.data} onSave={handleSaveParticipant} onClose={() => setParticipantModal({ open: false, data: null })} />
      </Modal>

      <Modal isOpen={participantDetailModal.open} onClose={() => setParticipantDetailModal({ open: false, data: null })} title="Teilnehmer-Akte" wide>
        {participantDetailModal.data && (
          <ParticipantDetailView api={api} locationId={locationId} participant={participantDetailModal.data} onClose={() => setParticipantDetailModal({ open: false, data: null })} />
        )}
      </Modal>

      <Modal isOpen={eventModal.open} onClose={() => setEventModal({ open: false, data: null })} title={eventModal.data?.id ? 'Termin bearbeiten' : 'Neuer Termin'}>
        <EventForm
          key={eventModal.data?.id ?? eventModal.data?.date ?? "new"}
          event={eventModal.data}
          calendars={calendars}
          rooms={rooms}
          lecturers={lecturers}
          participants={participants}
          onSave={handleSaveEvent}
          onClose={() => setEventModal({ open: false, data: null })}
          onDelete={handleDeleteEvent}
        />
      </Modal>

      {management && <Modal isOpen onClose={() => setManagement(null)}
        title={recordTitles[management.section][management.item ? 1 : 0]}>
        <CalendarRecordForm minPasswordLength={minPasswordLength} section={management.section} item={management.item} locations={locations}
          participants={participants} api={api} onClose={() => setManagement(null)}
          onSaved={async () => { await reloadRecords(management.section); setManagement(null); }} />
      </Modal>}

      {copySource && <Modal isOpen onClose={() => setCopySource(null)} title="Termine kopieren">
        <CalendarCopyForm source={copySource} calendars={calendars} api={api} onClose={() => setCopySource(null)}
          onCopied={async (count) => { await loadData(); setCopySource(null); setStatus(count + " Termine kopiert."); }} />
      </Modal>}

      {aiModal && <AISuggestionsModal
        api={api}
        calendars={calendars.filter((item) => item.is_active)}
        rooms={rooms.filter((item) => item.is_active)}
        isOpen
        today={today}
        onClose={() => setAiModal(false)}
        lecturers={lecturers}
        participants={participants}
        programs={programs}
        onCreateEvents={handleBulkCreateEvents}
        onSeriesSaved={async () => { await loadData(); setAiModal(false); }}
      />}
    </div>
  );
}

export default function CalendarApp({ role, initialLocations, locationName, today, minPasswordLength }) {
  const [locations, setLocations] = useState(initialLocations);
  const [locationId, setLocationId] = useState("");
  const [activeTab, setActiveTab] = useState("participants");

  function onLocationsChange(next) {
    setLocations(next);
    if (locationId && !next.some((item) => item.id === locationId)) setLocationId("");
  }

  return <Workspace key={locationId} role={role} locationId={locationId} setLocationId={setLocationId}
    locations={locations} locationName={locationName} today={today} onLocationsChange={onLocationsChange}
    activeTab={activeTab} setActiveTab={setActiveTab} minPasswordLength={minPasswordLength} />;
}
