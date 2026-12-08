"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import Image from "next/image";
import CalendarManagement, { SelectRecord } from "./CalendarManagement";
import SeriesPlanner from "./SeriesPlanner";
import CalendarTimeline from "./CalendarTimeline";
import { calendarDate, readCalendarDate } from "./calendar-date";
import { SignOutButton } from "./SignOutButton";
import {
  Calendar as CalendarIcon,
  Copy,
  Users,
  GraduationCap,
  Plus,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Trash2,
  Edit,
  X,
  Check,
  Download,
  FileText,
  FileSpreadsheet,
  User,
  CalendarDays,
  LayoutGrid,
  List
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

// Modal Component
const Modal = ({ isOpen, onClose, title, children, wide }) => {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose} data-testid="modal-overlay">
      <div
        className={`modal-content ${wide ? 'max-w-3xl' : 'max-w-lg'}`}
        onClick={e => e.stopPropagation()}
        data-testid="modal-content"
      >
        <div className="flex justify-between items-center p-6 border-b border-border">
          <h2 className="text-xl font-heading font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Schließen" className="btn-ghost p-2 rounded-full" data-testid="modal-close-btn">
            <X size={20} />
          </button>
        </div>
        <div className="p-6 max-h-[80vh] overflow-y-auto">
          {children}
        </div>
      </div>
    </div>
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
const LecturerForm = ({ lecturer, onSave, onClose }) => {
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
        <label className="form-label">Name</label>
        <input
          type="text"
          value={form.name}
          onChange={e => setForm({ ...form, name: e.target.value })}
          className="form-input"
          placeholder="Name des Dozenten"
          required
          data-testid="lecturer-name-input"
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
      <div className="form-group">
        <label className="form-label">Bemerkungen</label>
        <textarea
          value={form.notes}
          onChange={e => setForm({ ...form, notes: e.target.value })}
          className="form-input min-h-[60px] resize-y"
          placeholder="Notizen zum Dozenten..."
        />
      </div>
      <fieldset className="space-y-3 rounded-lg border border-border p-3">
        <legend className="form-label">Dozentenzugang (optional)</legend>
        <label className="form-group">
          <span className="form-label">E-Mail</span>
          <input type="email" className="form-input" value={form.email} required={Boolean(form.password)}
            onChange={(event) => setForm({ ...form, email: event.target.value })} />
        </label>
        <label className="form-group">
          <span className="form-label">{lecturer?.user ? "Neues Passwort" : "Passwort (mind. 14 Zeichen)"}</span>
          <input type="password" autoComplete="new-password" minLength={14} maxLength={128}
            required={Boolean(form.email && !lecturer?.user)} className="form-input" value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })} />
        </label>
      </fieldset>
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    await onSave(form);
  };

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
      <div className="flex gap-3 pt-4">
        <button type="button" onClick={onClose} className="btn btn-secondary flex-1">Abbrechen</button>
        <button type="submit" className="btn btn-primary flex-1"><Check size={18} /> Speichern</button>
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

// AI Suggestions Modal - NUR mit Datei-Upload
const AISuggestionsModal = ({ isOpen, onClose, lecturers, participants, calendars, rooms, api, onCreateEvents }) => {
  const [form, setForm] = useState({
    participant_id: '',
    program_id: '',
    calendar_id: '',
    room_id: '',
    earliest_start: '',
    latest_end: '',
    sessions_count: '',
    sessions_per_week: 2,
    approved_ue: '',
    lecturer_ids: [],
    no_lecturer: false,
    ue_per_session: 1,
    start_date: calendarDate(new Date()),
    end_date: calendarDate(new Date(Date.now() + 60*24*60*60*1000)),
    curriculum_text: ''
  });
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedSuggestions, setSelectedSuggestions] = useState([]);
  const [suggestionError, setSuggestionError] = useState("");
  const [programs, setPrograms] = useState([]);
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
        lecturer_ids: data.lecturer_id ? [data.lecturer_id] : form.lecturer_ids,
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

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    api.get("programs")
      .then(({ data }) => { if (active) setPrograms(data); })
      .catch((error) => { if (active) setSuggestionError(apiError(error, "Maßnahmen konnten nicht geladen werden.")); });
    return () => { active = false; };
  }, [api, isOpen]);

  const selectedProgram = programs.find((program) => program.id === form.program_id);
  const approvedUnits = form.approved_ue === "" ? undefined : Number(form.approved_ue);
  const invalidUnits = approvedUnits !== undefined &&
    (!Number.isInteger(approvedUnits) || approvedUnits < 1 || approvedUnits > 2500);

  const handleClose = () => {
    setSuggestionError("");
    setSuggestions([]);
    setSelectedSuggestions([]);
    onClose();
  };

  const calculateSessions = () => {
    const budget = approvedUnits ?? (selectedProgram?.total_ue || undefined);
    if (budget !== undefined && !invalidUnits) return Math.floor(budget / form.ue_per_session);
    if (form.sessions_count) return Number(form.sessions_count);
    const start = new Date(form.start_date);
    const end = new Date(form.end_date);
    const weeks = Math.ceil((end - start) / (7 * 24 * 60 * 60 * 1000));
    return Math.max(1, weeks * form.sessions_per_week);
  };

  const updateForm = (next) => {
    setForm(next);
    setSuggestions([]);
    setSelectedSuggestions([]);
    setSuggestionError("");
  };

  const toggleLecturer = (id) => {
    if (form.lecturer_ids.includes(id)) {
      updateForm({ ...form, lecturer_ids: form.lecturer_ids.filter(l => l !== id), no_lecturer: false });
    } else {
      updateForm({ ...form, lecturer_ids: [...form.lecturer_ids, id], no_lecturer: false });
    }
  };

  const getSuggestions = async () => {
    if (invalidUnits || !form.participant_id || (!form.no_lecturer && form.lecturer_ids.length === 0)) return;
    setLoading(true);
    setSuggestionError("");
    setSuggestions([]);
    setSelectedSuggestions([]);

    try {
      const { data } = await api.post("ai/schedule-suggestions", {
        participant_id: form.participant_id,
        lecturer_ids: form.no_lecturer ? [] : form.lecturer_ids,
        program_id: form.program_id || undefined,
        calendar_id: form.calendar_id || undefined,
        room_id: form.room_id || undefined,
        earliest_start: form.earliest_start || undefined,
        latest_end: form.latest_end || undefined,
        approved_ue: approvedUnits,
        duration_minutes: Math.round(form.ue_per_session * UE_MINUTES),
        sessions_count: Math.min(250, Math.max(1, calculateSessions())),
        start_date: form.start_date,
        end_date: form.end_date,
        curriculum_text: form.curriculum_text.trim() || null,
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

  const getDateRangeInfo = () => {
    const start = new Date(form.start_date);
    const end = new Date(form.end_date);
    const days = Math.ceil((end - start) / (24 * 60 * 60 * 1000));
    const weeks = Math.ceil(days / 7);
    return { days, weeks };
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="KI-Terminplanung" wide>
      {suggestionError && <p role="alert" className="text-error">{suggestionError}</p>}
      <fieldset className="space-y-4" disabled={loading}>
        <div className="space-y-2 rounded-lg border border-border p-4">
          <label className="form-label" htmlFor="planning-command">Planung per Freitext</label>
          <textarea id="planning-command" className="form-input" value={command} maxLength={2000}
            placeholder="Zum Beispiel: Drei Termine à 2 UE ab nächster Woche, nur nachmittags"
            onChange={(event) => setCommand(event.target.value)} />
          <button type="button" className="btn btn-secondary" disabled={loading || !command.trim()} onClick={interpretCommand}>
            Befehl übernehmen
          </button>
          {commandSummary && <p role="status">{commandSummary}</p>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <SelectRecord label="Kalender" options={calendars} value={form.calendar_id}
            onChange={(calendar_id) => updateForm({ ...form, calendar_id })} />
          <SelectRecord label="Raum" options={rooms.filter((room) => room.is_active)} value={form.room_id}
            onChange={(room_id) => updateForm({ ...form, room_id })} />
          {[["earliest_start", "Frühestens ab"], ["latest_end", "Spätestens bis"]].map(([key, label]) => (
            <label key={key} className="form-group"><span className="form-label">{label}</span>
              <input type="time" className="form-input" value={form[key]}
                onChange={(event) => updateForm({ ...form, [key]: event.target.value })} />
            </label>
          ))}
          <label className="form-group"><span className="form-label">Termine pro Woche</span>
            <select className="form-input" value={form.sessions_per_week}
              onChange={(event) => updateForm({ ...form, sessions_count: "", sessions_per_week: Number(event.target.value) })}>
              {[1, 2, 3, 4, 5].map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
          <label className="form-group"><span className="form-label">Anzahl Termine (optional)</span>
            <input type="number" min={1} max={250} className="form-input" value={form.sessions_count}
              onChange={(event) => updateForm({ ...form, sessions_count: event.target.value })} />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label">Teilnehmer</label>
            <select
              value={form.participant_id}
              onChange={e => updateForm({ ...form, participant_id: e.target.value })}
              className="form-input"
            >
              <option value="">Auswählen...</option>
              {participants.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">UE pro Termin</label>
            <select
              value={form.ue_per_session}
              onChange={e => updateForm({ ...form, ue_per_session: parseInt(e.target.value) })}
              className="form-input"
            >
              <option value={1}>1 UE (45 Min)</option>
              <option value={2}>2 UE (90 Min)</option>
              <option value={3}>3 UE (135 Min)</option>
              <option value={4}>4 UE (180 Min)</option>
              {![1, 2, 3, 4].includes(form.ue_per_session) && (
                <option value={form.ue_per_session}>{Math.round(form.ue_per_session * UE_MINUTES)} Min</option>
              )}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label htmlFor="planning-program" className="form-label">Maßnahme</label>
            <select id="planning-program" className="form-input" value={form.program_id}
              onChange={event => updateForm({ ...form, program_id: event.target.value })}>
              <option value="">Keine Maßnahme</option>
              {programs.map(program => <option key={program.id} value={program.id}>{program.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="planning-approved-ue" className="form-label">Genehmigte UE</label>
            <input id="planning-approved-ue" className="form-input" type="number" min="1" max="2500"
              value={form.approved_ue} placeholder={selectedProgram?.total_ue ? String(selectedProgram.total_ue) : "Optional"}
              onChange={event => updateForm({ ...form, approved_ue: event.target.value })} />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Dozent(en) <span className="text-xs text-muted-foreground">(optional)</span></label>
          <div className="space-y-1 max-h-32 overflow-y-auto border border-border rounded-lg p-2">
            <label className={`flex items-center gap-3 p-2 rounded-md cursor-pointer transition-colors ${form.no_lecturer ? 'bg-muted' : 'hover:bg-accent'}`}>
              <input
                type="checkbox"
                checked={form.no_lecturer}
                onChange={() => updateForm({ ...form, no_lecturer: !form.no_lecturer, lecturer_ids: [] })}
                className="w-4 h-4"
              />
              <span className="text-muted-foreground">Kein Dozent</span>
            </label>
            {!form.no_lecturer && lecturers.map(l => (
              <label key={l.id} className={`flex items-center gap-3 p-2 rounded-md cursor-pointer transition-colors ${form.lecturer_ids.includes(l.id) ? 'bg-primary/10' : 'hover:bg-accent'}`}>
                <input
                  type="checkbox"
                  checked={form.lecturer_ids.includes(l.id)}
                  onChange={() => toggleLecturer(l.id)}
                  className="w-4 h-4"
                />
                <div className="w-4 h-4 rounded-full" style={{ backgroundColor: l.color }} />
                <span>{l.name}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label">Von Datum</label>
            <input
              type="date"
              value={form.start_date}
              onChange={e => updateForm({ ...form, start_date: e.target.value })}
              className="form-input"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Bis Datum</label>
            <input
              type="date"
              value={form.end_date}
              onChange={e => updateForm({ ...form, end_date: e.target.value })}
              className="form-input"
            />
          </div>
        </div>

        <label className="form-group">
          <span className="form-label">Lehrplantext (optional)</span>
          <textarea value={form.curriculum_text} maxLength={30000} onChange={(event) => {
            updateForm({ ...form, curriculum_text: event.target.value });
          }} className="form-input min-h-24 resize-y" />
        </label>

        <div className="bg-accent/50 rounded-lg p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Zeitraum:</span>
            <span className="font-medium">{getDateRangeInfo().weeks} Wochen</span>
          </div>
          <div className="flex justify-between mt-1">
            <span className="text-muted-foreground">Ca. Termine:</span>
            <span className="font-medium">{calculateSessions()}</span>
          </div>
        </div>

        <button
          onClick={getSuggestions}
          className="btn btn-primary w-full"
          disabled={invalidUnits || !form.participant_id || (!form.no_lecturer && form.lecturer_ids.length === 0) || loading}
        >
          {loading ? 'Analysiere...' : <><Sparkles size={18} /> Vorschläge generieren</>}
        </button>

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
      </fieldset>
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

// Sidebar Component
const Sidebar = ({
  lecturers, participants, calendars,
  onAddLecturer, onEditLecturer, onDeleteLecturer,
  onAddParticipant, onEditParticipant, onDeleteParticipant, onViewParticipant,
  onAddCalendar, onSelectCalendar, onCopyCalendar, onDeleteCalendar, calendarFilter, locationName, mobileOpen,
  activeParticipants, setActiveParticipants
}) => {
  const [activeTab, setActiveTab] = useState('participants');

  const toggleParticipantFilter = (id) => {
    if (activeParticipants.includes(id)) {
      setActiveParticipants(activeParticipants.filter(p => p !== id));
    } else {
      setActiveParticipants([...activeParticipants, id]);
    }
  };

  return (
    <aside className={`sidebar h-screen overflow-y-auto ${mobileOpen ? "sidebar-open" : ""}`} id="calendar-sidebar">
      <div className="p-4 border-b border-border">
        <div className="flex items-center gap-3">
          <Image src="/bak-logo.png" alt="" width={48} height={48} className="w-12 h-12 object-contain" />
          <div>
            <h1 className="text-lg font-heading font-bold text-foreground">Bildungsakademie Kiel</h1>
            <p className="text-xs text-muted-foreground">{locationName || "Terminkalender"}</p>
          </div>
        </div>
      </div>

      <div className="p-4">
        <div className="flex bg-accent rounded-lg p-1 mb-4">
          {[
            { id: 'participants', label: 'Teilnehmer', icon: Users },
            { id: 'lecturers', label: 'Dozenten', icon: GraduationCap },
            { id: 'calendars', label: 'Kalender', icon: CalendarIcon }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 flex items-center justify-center gap-1 py-2 px-2 rounded-md text-xs font-medium transition-all ${
                activeTab === tab.id ? 'bg-surface shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <tab.icon size={14} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {activeTab === 'participants' && (
          <div className="space-y-2 animate-fade-in">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">
                Teilnehmer ({participants.length})
              </h3>
              <button onClick={onAddParticipant} className="btn btn-ghost p-1">
                <Plus size={18} />
              </button>
            </div>

            <div
              className={`list-item cursor-pointer mb-2 ${activeParticipants.length === 0 ? 'bg-primary/10' : ''}`}
              onClick={() => setActiveParticipants([])}
            >
              <Users size={14} className="mr-2 text-muted-foreground" />
              <span className="flex-1 text-sm">Alle anzeigen</span>
              {activeParticipants.length === 0 && <Check size={14} className="text-primary" />}
            </div>

            {participants.map(p => (
              <div key={p.id} className="card p-3 mb-2">
                <div className="flex items-center gap-2">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-bold cursor-pointer hover:ring-2 ring-primary"
                    style={{ backgroundColor: p.color }}
                    onClick={() => toggleParticipantFilter(p.id)}
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{p.name}</div>
                    {p.program_start && (
                      <div className="text-xs text-muted-foreground">
                        {readCalendarDate(p.program_start).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}
                      </div>
                    )}
                  </div>
                  <button onClick={() => onViewParticipant(p)} className="btn-ghost p-1" title="Akte">
                    <User size={14} />
                  </button>
                  <button onClick={() => onEditParticipant(p)} className="btn-ghost p-1">
                    <Edit size={14} />
                  </button>
                  <button onClick={() => onDeleteParticipant(p.id)} className="btn-ghost p-1 text-error">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'lecturers' && (
          <div className="space-y-2 animate-fade-in">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">
                Dozenten ({lecturers.length})
              </h3>
              <button onClick={onAddLecturer} className="btn btn-ghost p-1">
                <Plus size={18} />
              </button>
            </div>
            {lecturers.map(l => (
              <div key={l.id} className="card p-3 mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-bold" style={{ backgroundColor: l.color }}>
                    {l.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{l.name}</div>
                  </div>
                  <button onClick={() => onEditLecturer(l)} className="btn-ghost p-1">
                    <Edit size={14} />
                  </button>
                  <button onClick={() => onDeleteLecturer(l.id)} className="btn-ghost p-1 text-error">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'calendars' && (
          <div className="space-y-2 animate-fade-in">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">Kalender</h3>
              <button onClick={onAddCalendar} aria-label="Kalender erstellen" className="btn btn-ghost p-1">
                <Plus size={18} />
              </button>
            </div>
            <button type="button" className="list-item w-full" aria-pressed={!calendarFilter}
              onClick={() => onSelectCalendar("")}>Alle Kalender</button>
            {calendars.map((calendar) => (
              <div key={calendar.id} className="list-item gap-1">
                <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: calendar.color }} />
                <button type="button" className="flex-1 min-w-0 truncate text-left text-sm"
                  aria-pressed={calendarFilter === calendar.id} onClick={() => onSelectCalendar(calendar.id)}>
                  {calendar.name}{!calendar.is_active && <span className="text-xs"> · Inaktiv</span>}
                </button>
                <button type="button" className="btn-ghost p-1" aria-label={"Termine kopieren aus " + calendar.name}
                  onClick={() => onCopyCalendar(calendar.id)}><Copy size={16} /></button>
                <button type="button" className="btn-ghost p-1 text-error" aria-label={calendar.name + " löschen"}
                  onClick={() => onDeleteCalendar(calendar)}><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};

// Main App
function Workspace({ role, locationId, locations, setLocationId, onLocationsChange, locationName, today }) {
  const api = useMemo(() => makeApi(locationId), [locationId]);
  const [rooms, setRooms] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [partners, setPartners] = useState([]);
  const [roomFilter, setRoomFilter] = useState("");
  const [calendarFilter, setCalendarFilter] = useState("");
  const [management, setManagement] = useState(null);
  const [series, setSeries] = useState(false);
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

  async function loadManagement() {
    await loadData();
    if (role === "admin") {
      const [locations, partners] = await Promise.all([api.get("locations"), api.get("partners")]);
      onLocationsChange(locations.data);
      setPartners(partners.data);
    }
  }

  async function openManagement(section = "rooms", source = "") {
    setManagement({ section, source });
    setSidebarOpen(false);
    try {
      await loadManagement();
    } catch (error) {
      setError(apiError(error, "Verwaltungsdaten konnten nicht geladen werden."));
    }
  }

  async function deleteCalendar(calendar) {
    if (!window.confirm(calendar.name + " löschen?")) return;
    try {
      await api.delete("calendars/" + calendar.id);
      if (calendarFilter === calendar.id) setCalendarFilter("");
      await loadData();
    } catch (error) {
      setError(apiError(error, "Kalender konnte nicht gelöscht werden."));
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

  const handleDeleteLecturer = async (id) => {
    try {
      await api.delete("lecturers/" + id);
      await loadData();
    } catch (error) {
      setError(apiError(error, "Dozent konnte nicht gelöscht werden."));
    }
  };

  const handleSaveParticipant = async (data) => {
    try {
      if (participantModal.data) await api.put("participants/" + participantModal.data.id, data);
      else await api.post("participants", data);
      await loadData();
      setParticipantModal({ open: false, data: null });
    } catch (error) {
      setError(apiError(error, "Teilnehmer konnte nicht gespeichert werden."));
    }
  };

  const handleDeleteParticipant = async (id) => {
    try {
      await api.delete("participants/" + id);
      await loadData();
    } catch (error) {
      setError(apiError(error, "Teilnehmer konnte nicht gelöscht werden."));
    }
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
      <Sidebar
        mobileOpen={sidebarOpen}
        lecturers={lecturers}
        participants={participants}
        calendars={calendars}
        onAddLecturer={() => setLecturerModal({ open: true, data: null })}
        onEditLecturer={(l) => setLecturerModal({ open: true, data: l })}
        onDeleteLecturer={handleDeleteLecturer}
        onAddParticipant={() => setParticipantModal({ open: true, data: null })}
        onEditParticipant={(p) => setParticipantModal({ open: true, data: p })}
        onDeleteParticipant={handleDeleteParticipant}
        onViewParticipant={(p) => setParticipantDetailModal({ open: true, data: p })}
        onAddCalendar={() => openManagement("calendars")}
        onSelectCalendar={(id) => { setCalendarFilter(id); setSidebarOpen(false); }}
        onCopyCalendar={(id) => openManagement("calendars", id)}
        onDeleteCalendar={deleteCalendar}
        calendarFilter={calendarFilter}
        locationName={locationName}
        activeParticipants={activeParticipants}
        setActiveParticipants={setActiveParticipants}
      />

      <main className="calendar-workspace flex-1 min-w-0 p-4 sm:p-6 overflow-y-auto h-screen">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-wrap gap-3 items-center mb-4">
            <button type="button" className="mobile-sidebar-button btn btn-secondary" aria-controls="calendar-sidebar"
              aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(!sidebarOpen)}>Navigation</button>
            {role === "admin" && locations.length > 0 && <SelectRecord label="Standort" options={locations} value={locationId}
              empty="Alle Standorte" onChange={setLocationId} />}
            {locationName && role === "partner" && <span className="font-semibold">{locationName}</span>}
            <SelectRecord label="Kalender" options={calendars}
              value={calendarFilter} empty="Alle Kalender" onChange={setCalendarFilter} />
            <SelectRecord label="Raum" options={rooms} value={roomFilter} empty="Alle Räume" onChange={setRoomFilter} />
            <button className="btn btn-secondary" onClick={() => openManagement()}>Verwaltung</button>
          </div>
          {error && <p role="alert" className="text-error mb-4">{error}</p>}
          <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
            <div className="flex items-center gap-2 sm:gap-4">
              <button onClick={prevPeriod} aria-label="Vorheriger Zeitraum" className="btn btn-ghost p-2"><ChevronLeft size={20} /></button>
              <h1 className="text-2xl font-heading font-bold sm:min-w-[180px] text-center">{getHeaderTitle()}</h1>
              <button onClick={nextPeriod} aria-label="Nächster Zeitraum" className="btn btn-ghost p-2"><ChevronRight size={20} /></button>
              <button onClick={() => setCurrentDate(new Date())} className="btn btn-secondary text-sm">Heute</button>
            </div>
            <div className="flex flex-wrap gap-2 justify-end">
              <SignOutButton />
              {/* View Mode Toggle */}
              <div className="flex bg-accent rounded-lg p-1">
                <button onClick={() => setViewMode('month')} className={`p-2 rounded ${viewMode === 'month' ? 'bg-surface shadow-sm' : ''}`} title="Monat">
                  <LayoutGrid size={18} />
                </button>
                <button onClick={() => setViewMode('week')} className={`p-2 rounded ${viewMode === 'week' ? 'bg-surface shadow-sm' : ''}`} title="Woche">
                  <CalendarDays size={18} />
                </button>
                <button onClick={() => setViewMode('day')} className={`p-2 rounded ${viewMode === 'day' ? 'bg-surface shadow-sm' : ''}`} title="Tag">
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

              <button onClick={() => setSeries(true)} className="btn btn-secondary">Serientermine</button>
              <button onClick={() => setAiModal(true)} className="btn btn-secondary">
                <Sparkles size={18} /> KI-Planung
              </button>
              <button onClick={() => setEventModal({ open: true, data: { calendar_id: calendarFilter, room_id: roomFilter } })} className="btn btn-primary">
                <Plus size={18} /> Neuer Termin
              </button>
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
        <LecturerForm lecturer={lecturerModal.data} onSave={handleSaveLecturer} onClose={() => setLecturerModal({ open: false, data: null })} />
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

      <Modal isOpen={Boolean(management)} onClose={() => setManagement(null)} title="Verwaltung" wide>
        <CalendarManagement key={management?.section + ":" + management?.source} initialSection={management?.section} sourceCalendar={management?.source} api={api} reload={loadManagement} participants={participants} locations={locations}
          catalogs={{ rooms, calendars, programs, ...(role === "admin" ? { locations, partners } : {}) }} />
      </Modal>

      <Modal isOpen={series} onClose={() => setSeries(false)} title="Serientermine planen" wide>
        <SeriesPlanner api={api} startDate={calendarDate(currentDate)} participants={participants} lecturers={lecturers}
          calendars={calendars.filter((item) => item.is_active)} rooms={rooms.filter((item) => item.is_active)}
          onSaved={async () => { await loadData(); setSeries(false); }} />
      </Modal>

      <AISuggestionsModal
        api={api}
        calendars={calendars.filter((item) => item.is_active)}
        rooms={rooms}
        isOpen={aiModal}
        onClose={() => setAiModal(false)}
        lecturers={lecturers}
        participants={participants}
        onCreateEvents={handleBulkCreateEvents}
      />
    </div>
  );
}

export default function CalendarApp({ role, initialLocations, locationName, today }) {
  const [locations, setLocations] = useState(initialLocations);
  const [locationId, setLocationId] = useState("");

  function onLocationsChange(next) {
    setLocations(next);
    if (locationId && !next.some((item) => item.id === locationId)) setLocationId("");
  }

  return <Workspace key={locationId} role={role} locationId={locationId} setLocationId={setLocationId}
    locations={locations} locationName={locationName} today={today} onLocationsChange={onLocationsChange} />;
}
