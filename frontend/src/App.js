import { useState, useEffect, useCallback } from "react";
import "./App.css";
import axios from "axios";
import { 
  Calendar as CalendarIcon, 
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
  Clock,
  Filter,
  Eye,
  EyeOff,
  Download,
  FileText,
  FileSpreadsheet
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Logo URL
const LOGO_URL = "https://customer-assets.emergentagent.com/job_deutsch-coach-5/artifacts/j2lnfdcn_logo%20NN.JPG";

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

// API functions
const api = {
  // Lecturers
  getLecturers: () => axios.get(`${API}/lecturers`),
  createLecturer: (data) => axios.post(`${API}/lecturers`, data),
  updateLecturer: (id, data) => axios.put(`${API}/lecturers/${id}`, data),
  deleteLecturer: (id) => axios.delete(`${API}/lecturers/${id}`),
  
  // Participants
  getParticipants: () => axios.get(`${API}/participants`),
  createParticipant: (data) => axios.post(`${API}/participants`, data),
  updateParticipant: (id, data) => axios.put(`${API}/participants/${id}`, data),
  deleteParticipant: (id) => axios.delete(`${API}/participants/${id}`),
  
  // Calendars
  getCalendars: () => axios.get(`${API}/calendars`),
  createCalendar: (data) => axios.post(`${API}/calendars`, data),
  updateCalendar: (id, data) => axios.put(`${API}/calendars/${id}`, data),
  deleteCalendar: (id) => axios.delete(`${API}/calendars/${id}`),
  toggleCalendar: (id) => axios.patch(`${API}/calendars/${id}/toggle`),
  
  // Events
  getEvents: (params) => axios.get(`${API}/events`, { params }),
  createEvent: (data) => axios.post(`${API}/events`, data),
  updateEvent: (id, data) => axios.put(`${API}/events/${id}`, data),
  deleteEvent: (id) => axios.delete(`${API}/events/${id}`),
  
  // AI
  getAISuggestions: (data) => axios.post(`${API}/ai/schedule-suggestions`, data),
  bulkCreateEvents: (data) => axios.post(`${API}/ai/bulk-create-events`, data),
};

// Modal Component
const Modal = ({ isOpen, onClose, title, children }) => {
  if (!isOpen) return null;
  
  return (
    <div className="modal-overlay" onClick={onClose} data-testid="modal-overlay">
      <div className="modal-content" onClick={e => e.stopPropagation()} data-testid="modal-content">
        <div className="flex justify-between items-center p-6 border-b border-border">
          <h2 className="text-xl font-heading font-bold">{title}</h2>
          <button onClick={onClose} className="btn-ghost p-2 rounded-full" data-testid="modal-close-btn">
            <X size={20} />
          </button>
        </div>
        <div className="p-6">
          {children}
        </div>
      </div>
    </div>
  );
};

// Availability Editor Component
const AvailabilityEditor = ({ availabilities, onChange }) => {
  const addSlot = () => {
    onChange([...availabilities, { day_of_week: 0, start_time: '09:00', end_time: '17:00' }]);
  };
  
  const updateSlot = (index, field, value) => {
    const updated = [...availabilities];
    updated[index] = { ...updated[index], [field]: value };
    onChange(updated);
  };
  
  const removeSlot = (index) => {
    onChange(availabilities.filter((_, i) => i !== index));
  };
  
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <label className="form-label">Verfügbarkeiten</label>
        <button 
          type="button" 
          onClick={addSlot} 
          className="btn btn-ghost text-sm"
          data-testid="add-availability-btn"
        >
          <Plus size={16} /> Hinzufügen
        </button>
      </div>
      {availabilities.map((slot, index) => (
        <div key={index} className="flex items-center gap-2 p-3 bg-accent rounded-lg">
          <select
            value={slot.day_of_week}
            onChange={e => updateSlot(index, 'day_of_week', parseInt(e.target.value))}
            className="form-input flex-1"
            data-testid={`availability-day-${index}`}
          >
            {DAYS_FULL_DE.map((day, i) => (
              <option key={i} value={i}>{day}</option>
            ))}
          </select>
          <input
            type="time"
            value={slot.start_time}
            onChange={e => updateSlot(index, 'start_time', e.target.value)}
            className="form-input w-28"
            data-testid={`availability-start-${index}`}
          />
          <span className="text-muted-foreground">bis</span>
          <input
            type="time"
            value={slot.end_time}
            onChange={e => updateSlot(index, 'end_time', e.target.value)}
            className="form-input w-28"
            data-testid={`availability-end-${index}`}
          />
          <button 
            type="button" 
            onClick={() => removeSlot(index)} 
            className="btn-ghost p-2 text-error"
            data-testid={`remove-availability-${index}`}
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {availabilities.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-4">
          Keine Verfügbarkeiten definiert
        </p>
      )}
    </div>
  );
};

// Lecturer Form
const LecturerForm = ({ lecturer, onSave, onClose }) => {
  const [form, setForm] = useState(lecturer || {
    name: '',
    color: COLORS[0],
    availabilities: []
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
              data-testid={`lecturer-color-${color}`}
            />
          ))}
        </div>
      </div>
      <AvailabilityEditor
        availabilities={form.availabilities}
        onChange={availabilities => setForm({ ...form, availabilities })}
      />
      <div className="flex gap-3 pt-4">
        <button type="button" onClick={onClose} className="btn btn-secondary flex-1" data-testid="lecturer-cancel-btn">
          Abbrechen
        </button>
        <button type="submit" className="btn btn-primary flex-1" data-testid="lecturer-save-btn">
          <Check size={18} /> Speichern
        </button>
      </div>
    </form>
  );
};

// Participant Form
const ParticipantForm = ({ participant, onSave, onClose }) => {
  const [form, setForm] = useState(participant || {
    name: '',
    color: COLORS[4],
    availabilities: [],
    program_start: '',
    program_end: ''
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
              data-testid={`participant-color-${color}`}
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
            data-testid="participant-start-input"
          />
        </div>
        <div className="form-group">
          <label className="form-label">Maßnahme Ende</label>
          <input
            type="date"
            value={form.program_end}
            onChange={e => setForm({ ...form, program_end: e.target.value })}
            className="form-input"
            data-testid="participant-end-input"
          />
        </div>
      </div>
      <AvailabilityEditor
        availabilities={form.availabilities}
        onChange={availabilities => setForm({ ...form, availabilities })}
      />
      <div className="flex gap-3 pt-4">
        <button type="button" onClick={onClose} className="btn btn-secondary flex-1" data-testid="participant-cancel-btn">
          Abbrechen
        </button>
        <button type="submit" className="btn btn-primary flex-1" data-testid="participant-save-btn">
          <Check size={18} /> Speichern
        </button>
      </div>
    </form>
  );
};

// Event Form
const EventForm = ({ event, lecturers, participants, calendars, onSave, onClose, onDelete }) => {
  // Prüfe ob es ein existierendes Event ist (hat eine id)
  const isExistingEvent = event && event.id;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  
  const [form, setForm] = useState({
    title: event?.title || 'Einzelcoaching',
    date: event?.date || new Date().toISOString().split('T')[0],
    start_time: event?.start_time || '09:00',
    end_time: event?.end_time || '10:00',
    lecturer_id: event?.lecturer_id || lecturers[0]?.id || '',
    participant_id: event?.participant_id || participants[0]?.id || '',
    calendar_id: event?.calendar_id || '',
    notes: event?.notes || '',
    topic: event?.topic || ''
  });
  
  const handleSubmit = async (e) => {
    e.preventDefault();
    await onSave(form);
  };
  
  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    
    if (isExistingEvent && onDelete) {
      setIsDeleting(true);
      await onDelete(event.id);
    }
  };
  
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="form-group">
        <label className="form-label">Titel</label>
        <input
          type="text"
          value={form.title}
          onChange={e => setForm({ ...form, title: e.target.value })}
          className="form-input"
          placeholder="Terminbezeichnung"
          required
          data-testid="event-title-input"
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
          data-testid="event-date-input"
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
            data-testid="event-start-input"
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
            data-testid="event-end-input"
          />
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">Dozent <span className="text-muted-foreground text-xs">(optional für interne Termine)</span></label>
        <select
          value={form.lecturer_id || ''}
          onChange={e => setForm({ ...form, lecturer_id: e.target.value || null })}
          className="form-input"
          data-testid="event-lecturer-select"
        >
          <option value="">Kein Dozent (interner Termin)</option>
          {lecturers.map(l => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label">Teilnehmer <span className="text-muted-foreground text-xs">(optional)</span></label>
        <select
          value={form.participant_id || ''}
          onChange={e => setForm({ ...form, participant_id: e.target.value || null })}
          className="form-input"
          data-testid="event-participant-select"
        >
          <option value="">Kein Teilnehmer (interner Termin)</option>
          {participants.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label">Kalender <span className="text-muted-foreground text-xs">(optional)</span></label>
        <select
          value={form.calendar_id || ''}
          onChange={e => setForm({ ...form, calendar_id: e.target.value || null })}
          className="form-input"
          data-testid="event-calendar-select"
        >
          <option value="">Kein spezieller Kalender</option>
          {calendars.map(c => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      {form.topic && (
        <div className="form-group">
          <label className="form-label">Thema (KI-generiert)</label>
          <input
            type="text"
            value={form.topic}
            onChange={e => setForm({ ...form, topic: e.target.value })}
            className="form-input bg-primary/5 border-primary/20"
            placeholder="Thema für diesen Termin"
            data-testid="event-topic-input"
          />
        </div>
      )}
      <div className="form-group">
        <label className="form-label">Notizen & Bemerkungen</label>
        <textarea
          value={form.notes}
          onChange={e => setForm({ ...form, notes: e.target.value })}
          className="form-input min-h-[80px] resize-y"
          placeholder="Hier können Sie Notizen zum Termin eintragen..."
          data-testid="event-notes-input"
        />
      </div>
      <div className="flex gap-3 pt-4">
        {isExistingEvent && (
          <button 
            type="button" 
            onClick={handleDelete} 
            className={`btn ${confirmDelete ? 'btn-danger animate-pulse' : 'btn-secondary text-error'}`}
            disabled={isDeleting}
            data-testid="event-delete-btn"
          >
            <Trash2 size={18} /> {isDeleting ? 'Löscht...' : confirmDelete ? 'Wirklich löschen?' : 'Löschen'}
          </button>
        )}
        <button type="button" onClick={onClose} className="btn btn-secondary flex-1" data-testid="event-cancel-btn">
          Abbrechen
        </button>
        <button type="submit" className="btn btn-primary flex-1" data-testid="event-save-btn">
          <Check size={18} /> Speichern
        </button>
      </div>
    </form>
  );
};

// AI Suggestions Modal
const AISuggestionsModal = ({ isOpen, onClose, lecturers, participants, onCreateEvents }) => {
  const [form, setForm] = useState({
    participant_id: '',
    lecturer_ids: [], // Multiple lecturers
    no_lecturer: false, // Option for no lecturer
    ue_per_session: 1, // UE per session (1 UE = 45 min)
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date(Date.now() + 60*24*60*60*1000).toISOString().split('T')[0], // +60 days
    curriculum_text: '' // Lehrplan/Beschreibung Freitext
  });
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedSuggestions, setSelectedSuggestions] = useState([]);
  
  // Reset suggestions when modal closes
  const handleClose = () => {
    setSuggestions([]);
    setSelectedSuggestions([]);
    onClose();
  };
  
  // Calculate number of sessions based on date range and UE
  const calculateSessions = () => {
    const start = new Date(form.start_date);
    const end = new Date(form.end_date);
    const weeks = Math.ceil((end - start) / (7 * 24 * 60 * 60 * 1000));
    // Assume 2 sessions per week as default
    return Math.max(1, weeks * 2);
  };
  
  // Toggle lecturer selection
  const toggleLecturer = (id) => {
    if (form.lecturer_ids.includes(id)) {
      setForm({ ...form, lecturer_ids: form.lecturer_ids.filter(l => l !== id), no_lecturer: false });
    } else {
      setForm({ ...form, lecturer_ids: [...form.lecturer_ids, id], no_lecturer: false });
    }
  };
  
  const getSuggestions = async () => {
    // Allow either lecturers selected OR no_lecturer checked
    if (!form.participant_id || (!form.no_lecturer && form.lecturer_ids.length === 0)) return;
    setLoading(true);
    setSuggestions([]);
    
    try {
      const totalSessions = calculateSessions();
      const durationMinutes = form.ue_per_session * UE_MINUTES;
      
      const allSuggestions = [];
      
      if (form.no_lecturer) {
        // Generate suggestions without lecturer
        const res = await api.getAISuggestions({
          participant_id: form.participant_id,
          lecturer_id: null,
          duration_minutes: durationMinutes,
          sessions_count: totalSessions,
          start_date: form.start_date,
          end_date: form.end_date,
          curriculum_text: form.curriculum_text || null
        });
        if (res.data.suggestions) {
          allSuggestions.push(...res.data.suggestions);
        }
      } else {
        // Get suggestions for each lecturer
        for (const lecturerId of form.lecturer_ids) {
          const res = await api.getAISuggestions({
            participant_id: form.participant_id,
            lecturer_id: lecturerId,
            duration_minutes: durationMinutes,
            sessions_count: Math.ceil(totalSessions / form.lecturer_ids.length),
            start_date: form.start_date,
            end_date: form.end_date,
            curriculum_text: form.curriculum_text || null
          });
          if (res.data.suggestions) {
            allSuggestions.push(...res.data.suggestions);
          }
        }
      }
      
      // Sort by date
      allSuggestions.sort((a, b) => {
        if (a.date === b.date) return a.start_time.localeCompare(b.start_time);
        return a.date.localeCompare(b.date);
      });
      
      setSuggestions(allSuggestions);
      setSelectedSuggestions(allSuggestions.map((_, i) => i));
    } catch (e) {
      console.error('Error getting suggestions:', e);
    }
    setLoading(false);
  };
  
  const toggleSuggestion = (index) => {
    if (selectedSuggestions.includes(index)) {
      setSelectedSuggestions(selectedSuggestions.filter(i => i !== index));
    } else {
      setSelectedSuggestions([...selectedSuggestions, index]);
    }
  };
  
  const createSelected = async () => {
    const eventsToCreate = selectedSuggestions.map(i => ({
      title: suggestions[i].topic || `Coaching (${form.ue_per_session} UE)`,
      date: suggestions[i].date,
      start_time: suggestions[i].start_time,
      end_time: suggestions[i].end_time,
      lecturer_id: suggestions[i].lecturer_id,
      participant_id: suggestions[i].participant_id,
      topic: suggestions[i].topic || null,
      notes: suggestions[i].reason || null
    }));
    await onCreateEvents(eventsToCreate);
    setSuggestions([]);
    setSelectedSuggestions([]);
    onClose();
  };
  
  const getLecturerById = (id) => lecturers.find(l => l.id === id);
  
  // Calculate date range info
  const getDateRangeInfo = () => {
    const start = new Date(form.start_date);
    const end = new Date(form.end_date);
    const days = Math.ceil((end - start) / (24 * 60 * 60 * 1000));
    const weeks = Math.ceil(days / 7);
    return { days, weeks };
  };
  
  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="KI-Terminvorschläge">
      <div className="ai-glow rounded-lg p-4 mb-6">
        <div className="flex items-center gap-2 text-primary mb-2">
          <Sparkles size={20} />
          <span className="font-medium">Intelligente Planung mit Lehrplan</span>
        </div>
        <p className="text-sm text-muted-foreground">
          Beschreibe den Lehrplan oder die Maßnahme - die KI erstellt passende Termine mit Themen.
        </p>
      </div>
      
      <div className="space-y-4 mb-6 max-h-[60vh] overflow-y-auto">
        <div className="form-group">
          <label className="form-label">Teilnehmer</label>
          <select
            value={form.participant_id}
            onChange={e => setForm({ ...form, participant_id: e.target.value })}
            className="form-input"
            data-testid="ai-participant-select"
          >
            <option value="">Auswählen...</option>
            {participants.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        
        <div className="form-group">
          <label className="form-label">Dozent(en) auswählen <span className="text-muted-foreground text-xs">(optional)</span></label>
          <div className="space-y-2 max-h-40 overflow-y-auto border border-border rounded-lg p-2">
            {/* Option for no lecturer */}
            <label 
              className={`flex items-center gap-3 p-2 rounded-md cursor-pointer transition-colors ${
                form.no_lecturer ? 'bg-muted border border-muted-foreground/30' : 'hover:bg-accent'
              }`}
              data-testid="ai-no-lecturer"
            >
              <input
                type="checkbox"
                checked={form.no_lecturer || false}
                onChange={() => setForm({ ...form, no_lecturer: !form.no_lecturer, lecturer_ids: [] })}
                className="w-4 h-4 text-muted-foreground rounded"
              />
              <div className="w-6 h-6 rounded-full bg-muted-foreground/30 flex items-center justify-center text-xs">—</div>
              <span className="font-medium text-muted-foreground">Kein Dozent (interner Termin)</span>
            </label>
            
            {!form.no_lecturer && lecturers.map(l => (
              <label 
                key={l.id} 
                className={`flex items-center gap-3 p-2 rounded-md cursor-pointer transition-colors ${
                  form.lecturer_ids.includes(l.id) ? 'bg-primary/10 border border-primary/30' : 'hover:bg-accent'
                }`}
                data-testid={`ai-lecturer-${l.id}`}
              >
                <input
                  type="checkbox"
                  checked={form.lecturer_ids.includes(l.id)}
                  onChange={() => toggleLecturer(l.id)}
                  className="w-4 h-4 text-primary rounded"
                />
                <div className="w-6 h-6 rounded-full" style={{ backgroundColor: l.color }} />
                <span className="font-medium">{l.name}</span>
              </label>
            ))}
            {!form.no_lecturer && lecturers.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-2">Keine Dozenten vorhanden</p>
            )}
          </div>
          {!form.no_lecturer && form.lecturer_ids.length > 0 && (
            <p className="text-xs text-muted-foreground mt-1">
              {form.lecturer_ids.length} Dozent(en) ausgewählt
            </p>
          )}
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label">UE pro Termin</label>
            <select
              value={form.ue_per_session}
              onChange={e => setForm({ ...form, ue_per_session: parseInt(e.target.value) })}
              className="form-input"
              data-testid="ai-ue-session-input"
            >
              <option value={1}>1 UE (45 Min)</option>
              <option value={2}>2 UE (90 Min)</option>
              <option value={3}>3 UE (135 Min)</option>
              <option value={4}>4 UE (180 Min)</option>
            </select>
          </div>
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label">Von Datum</label>
            <input
              type="date"
              value={form.start_date}
              onChange={e => setForm({ ...form, start_date: e.target.value })}
              className="form-input"
              data-testid="ai-start-date-input"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Bis Datum</label>
            <input
              type="date"
              value={form.end_date}
              onChange={e => setForm({ ...form, end_date: e.target.value })}
              className="form-input"
              data-testid="ai-end-date-input"
            />
          </div>
        </div>
        
        <div className="form-group">
          <label className="form-label">
            Lehrplan / Maßnahme-Beschreibung <span className="text-muted-foreground text-xs">(optional)</span>
          </label>
          <textarea
            value={form.curriculum_text}
            onChange={e => setForm({ ...form, curriculum_text: e.target.value })}
            className="form-input min-h-[120px] resize-y"
            placeholder="Beschreiben Sie hier den Lehrplan oder die Maßnahme. Die KI wird passende Themen für jeden Termin erstellen.

Beispiel:
- Woche 1-2: Excel Grundlagen (Zellen, Formeln, Formatierung)
- Woche 3-4: Excel Fortgeschritten (Pivot-Tabellen, Diagramme)
- Woche 5-6: Word Grundlagen (Textformatierung, Vorlagen)
..."
            data-testid="ai-curriculum-input"
          />
          <p className="text-xs text-muted-foreground mt-1">
            Die KI analysiert den Lehrplan und erstellt Termine mit passenden Themen.
          </p>
        </div>
        
        <div className="bg-accent/50 rounded-lg p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Zeitraum:</span>
            <span className="font-medium">{getDateRangeInfo().weeks} Wochen ({getDateRangeInfo().days} Tage)</span>
          </div>
          <div className="flex justify-between mt-1">
            <span className="text-muted-foreground">Ca. Termine:</span>
            <span className="font-medium">{calculateSessions()} Termine</span>
          </div>
          <div className="flex justify-between mt-1">
            <span className="text-muted-foreground">Gesamt UE:</span>
            <span className="font-medium">{calculateSessions() * form.ue_per_session} UE ({(calculateSessions() * form.ue_per_session * UE_MINUTES / 60).toFixed(1)} Std)</span>
          </div>
        </div>
        
        <button 
          onClick={getSuggestions} 
          className="btn btn-primary w-full"
          disabled={!form.participant_id || (!form.no_lecturer && form.lecturer_ids.length === 0) || loading}
          data-testid="ai-generate-btn"
        >
          {loading ? 'Analysiere...' : <><Sparkles size={18} /> Vorschläge generieren</>}
        </button>
      </div>
      
      {suggestions.length > 0 && (
        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">
              Vorschläge ({selectedSuggestions.length}/{suggestions.length} ausgewählt)
            </h3>
            <div className="flex gap-2">
              <button 
                onClick={() => setSelectedSuggestions(selectedSuggestions.length === suggestions.length ? [] : suggestions.map((_, i) => i))}
                className="text-xs text-primary hover:underline"
              >
                {selectedSuggestions.length === suggestions.length ? 'Keine' : 'Alle'}
              </button>
            </div>
          </div>
          <div className="max-h-64 overflow-y-auto space-y-2">
            {suggestions.map((s, i) => {
              const lecturer = getLecturerById(s.lecturer_id);
              return (
                <div 
                  key={i}
                  className={`ai-suggestion-card cursor-pointer ${selectedSuggestions.includes(i) ? 'ring-2 ring-primary' : ''}`}
                  onClick={() => toggleSuggestion(i)}
                  data-testid={`ai-suggestion-${i}`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">
                          {new Date(s.date).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {s.start_time} - {s.end_time}
                        </span>
                      </div>
                      {s.topic && (
                        <div className="mt-1 text-sm font-medium text-primary">
                          {s.topic}
                        </div>
                      )}
                      {lecturer && (
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: `${lecturer?.color}20`, color: lecturer?.color }}>
                            {lecturer?.name}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${selectedSuggestions.includes(i) ? 'bg-primary border-primary text-white' : 'border-border'}`}>
                      {selectedSuggestions.includes(i) && <Check size={14} />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex gap-2 mt-4">
            <button 
              onClick={getSuggestions}
              className="btn btn-secondary flex-1"
              disabled={loading}
              data-testid="ai-regenerate-btn"
            >
              <Sparkles size={18} /> Andere Termine
            </button>
            <button 
              onClick={createSelected}
              className="btn btn-primary flex-1"
              disabled={selectedSuggestions.length === 0}
              data-testid="ai-create-events-btn"
            >
              <Check size={18} /> {selectedSuggestions.length} übernehmen
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

// Calendar Component
const CalendarView = ({ events, lecturers, participants, calendars, onEventClick, onDateClick, currentDate, setCurrentDate }) => {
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
  
  const today = new Date().toISOString().split('T')[0];
  
  const getEventsForDate = (date) => {
    const dateStr = date.toISOString().split('T')[0];
    return events.filter(e => e.date === dateStr);
  };
  
  const getLecturerById = (id) => lecturers.find(l => l.id === id);
  const getParticipantById = (id) => participants.find(p => p.id === id);
  
  const prevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };
  
  const nextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };
  
  const goToToday = () => {
    setCurrentDate(new Date());
  };
  
  return (
    <div className="bg-surface rounded-xl border border-border shadow-sm animate-fade-in">
      <div className="flex justify-between items-center p-6 border-b border-border">
        <div className="flex items-center gap-4">
          <button onClick={prevMonth} className="btn btn-ghost p-2" data-testid="calendar-prev-btn">
            <ChevronLeft size={20} />
          </button>
          <h2 className="text-2xl font-heading font-bold">
            {MONTHS_DE[month]} {year}
          </h2>
          <button onClick={nextMonth} className="btn btn-ghost p-2" data-testid="calendar-next-btn">
            <ChevronRight size={20} />
          </button>
        </div>
        <button onClick={goToToday} className="btn btn-secondary" data-testid="calendar-today-btn">
          Heute
        </button>
      </div>
      
      <div className="p-4">
        <div className="grid grid-cols-7 mb-2">
          {DAYS_DE.map(day => (
            <div key={day} className="text-center text-sm font-medium text-muted-foreground py-2">
              {day}
            </div>
          ))}
        </div>
        
        <div className="calendar-grid">
          {days.map((day, i) => {
            const dateStr = day.toISOString().split('T')[0];
            const dayEvents = getEventsForDate(day);
            const isCurrentMonth = day.getMonth() === month;
            const isToday = dateStr === today;
            
            return (
              <div
                key={i}
                className={`calendar-cell ${!isCurrentMonth ? 'other-month' : ''} ${isToday ? 'today' : ''}`}
                onClick={() => onDateClick(day)}
                data-testid={`calendar-cell-${dateStr}`}
              >
                <div className={`text-sm font-medium mb-2 ${isToday ? 'text-primary' : ''}`}>
                  {day.getDate()}
                </div>
                <div className="space-y-1">
                  {dayEvents.slice(0, 3).map(event => {
                    const lecturer = getLecturerById(event.lecturer_id);
                    const participant = getParticipantById(event.participant_id);
                    // Use lecturer color, or participant color, or default
                    const eventColor = lecturer?.color || participant?.color || '#6B7280';
                    // Display title or participant name or "Interner Termin"
                    const displayText = event.topic || participant?.name || event.title || 'Interner Termin';
                    return (
                      <div
                        key={event.id}
                        className="event-chip"
                        style={{ 
                          backgroundColor: `${eventColor}20`,
                          borderLeft: `3px solid ${eventColor}`
                        }}
                        onClick={e => { e.stopPropagation(); onEventClick(event); }}
                        data-testid={`event-chip-${event.id}`}
                      >
                        <span className="font-mono text-xs">{event.start_time}</span>
                        {' '}
                        <span className="truncate">{displayText}</span>
                      </div>
                    );
                  })}
                  {dayEvents.length > 3 && (
                    <div className="text-xs text-muted-foreground text-center">
                      +{dayEvents.length - 3} weitere
                    </div>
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
  onAddParticipant, onEditParticipant, onDeleteParticipant,
  onAddCalendar, onToggleCalendar,
  activeCalendars, setActiveCalendars,
  activeParticipants, setActiveParticipants
}) => {
  const [activeTab, setActiveTab] = useState('calendars');
  
  const toggleParticipantFilter = (id) => {
    if (activeParticipants.includes(id)) {
      setActiveParticipants(activeParticipants.filter(p => p !== id));
    } else {
      setActiveParticipants([...activeParticipants, id]);
    }
  };
  
  const toggleCalendarFilter = (id) => {
    if (activeCalendars.includes(id)) {
      setActiveCalendars(activeCalendars.filter(c => c !== id));
    } else {
      setActiveCalendars([...activeCalendars, id]);
    }
  };
  
  return (
    <div className="sidebar h-screen overflow-y-auto">
      <div className="p-4 border-b border-border">
        <div className="flex items-center gap-3">
          <img src={LOGO_URL} alt="BAK Logo" className="w-14 h-14 object-contain" />
          <div>
            <h1 className="text-lg font-heading font-bold text-foreground">
              Bildungsakademie Kiel
            </h1>
            <p className="text-xs text-muted-foreground">Terminkalender</p>
          </div>
        </div>
      </div>
      
      <div className="p-4">
        <div className="flex bg-accent rounded-lg p-1 mb-4">
          {[
            { id: 'calendars', label: 'Kalender', icon: CalendarIcon },
            { id: 'lecturers', label: 'Dozenten', icon: GraduationCap },
            { id: 'participants', label: 'Teilnehmer', icon: Users }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 flex items-center justify-center gap-1 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                activeTab === tab.id ? 'bg-surface shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
              data-testid={`sidebar-tab-${tab.id}`}
            >
              <tab.icon size={16} />
              <span className="hidden lg:inline">{tab.label}</span>
            </button>
          ))}
        </div>
        
        {activeTab === 'calendars' && (
          <div className="space-y-2 animate-fade-in">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">
                Kalender
              </h3>
              <button onClick={onAddCalendar} className="btn btn-ghost p-1" data-testid="add-calendar-btn">
                <Plus size={18} />
              </button>
            </div>
            
            <div className="list-item cursor-pointer" onClick={() => setActiveCalendars([])}>
              <div className="w-3 h-3 rounded-full bg-primary mr-3" />
              <span className="flex-1 font-medium">Alle anzeigen</span>
              {activeCalendars.length === 0 && <Check size={16} className="text-primary" />}
            </div>
            
            {calendars.map(cal => (
              <div 
                key={cal.id} 
                className="list-item cursor-pointer"
                onClick={() => toggleCalendarFilter(cal.id)}
                data-testid={`calendar-filter-${cal.id}`}
              >
                <div className="w-3 h-3 rounded-full mr-3" style={{ backgroundColor: cal.color }} />
                <span className="flex-1">{cal.name}</span>
                {activeCalendars.includes(cal.id) ? (
                  <Eye size={16} className="text-primary" />
                ) : (
                  <EyeOff size={16} className="text-muted-foreground" />
                )}
              </div>
            ))}
            
            <div className="pt-4 border-t border-border mt-4">
              <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wide mb-2">
                <Filter size={14} className="inline mr-1" /> Nach Teilnehmer filtern
              </h4>
              <div 
                className={`list-item cursor-pointer mb-1 ${activeParticipants.length === 0 ? 'bg-primary/10' : ''}`}
                onClick={() => setActiveParticipants([])}
              >
                <div className="w-3 h-3 rounded-full bg-gradient-to-r from-primary to-participant mr-3" />
                <span className="flex-1 font-medium">Alle Teilnehmer</span>
                {activeParticipants.length === 0 && <Check size={16} className="text-primary" />}
              </div>
              {participants.map(p => (
                <div 
                  key={p.id}
                  className={`list-item cursor-pointer ${activeParticipants.includes(p.id) ? 'bg-primary/10' : ''}`}
                  onClick={() => toggleParticipantFilter(p.id)}
                  data-testid={`participant-filter-${p.id}`}
                >
                  <div className="w-3 h-3 rounded-full mr-3" style={{ backgroundColor: p.color }} />
                  <span className="flex-1">{p.name}</span>
                  {activeParticipants.includes(p.id) && <Check size={16} className="text-primary" />}
                </div>
              ))}
              {participants.length === 0 && (
                <p className="text-xs text-muted-foreground py-2">Keine Teilnehmer vorhanden</p>
              )}
            </div>
          </div>
        )}
        
        {activeTab === 'lecturers' && (
          <div className="space-y-2 animate-fade-in">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">
                Dozenten ({lecturers.length})
              </h3>
              <button onClick={onAddLecturer} className="btn btn-ghost p-1" data-testid="add-lecturer-btn">
                <Plus size={18} />
              </button>
            </div>
            {lecturers.map(l => (
              <div key={l.id} className="card p-3 mb-2" data-testid={`lecturer-card-${l.id}`}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold" style={{ backgroundColor: l.color }}>
                    {l.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1">
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {l.availabilities?.length || 0} Verfügbarkeiten
                    </div>
                  </div>
                  <button onClick={() => onEditLecturer(l)} className="btn-ghost p-1" data-testid={`edit-lecturer-${l.id}`}>
                    <Edit size={16} />
                  </button>
                  <button onClick={() => onDeleteLecturer(l.id)} className="btn-ghost p-1 text-error" data-testid={`delete-lecturer-${l.id}`}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
            {lecturers.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                Noch keine Dozenten angelegt
              </p>
            )}
          </div>
        )}
        
        {activeTab === 'participants' && (
          <div className="space-y-2 animate-fade-in">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">
                Teilnehmer ({participants.length})
              </h3>
              <button onClick={onAddParticipant} className="btn btn-ghost p-1" data-testid="add-participant-btn">
                <Plus size={18} />
              </button>
            </div>
            {participants.map(p => (
              <div key={p.id} className="card p-3 mb-2" data-testid={`participant-card-${p.id}`}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold" style={{ backgroundColor: p.color }}>
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1">
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.program_start && p.program_end 
                        ? `${new Date(p.program_start).toLocaleDateString('de-DE')} - ${new Date(p.program_end).toLocaleDateString('de-DE')}`
                        : 'Kein Zeitraum'
                      }
                    </div>
                  </div>
                  <button onClick={() => onEditParticipant(p)} className="btn-ghost p-1" data-testid={`edit-participant-${p.id}`}>
                    <Edit size={16} />
                  </button>
                  <button onClick={() => onDeleteParticipant(p.id)} className="btn-ghost p-1 text-error" data-testid={`delete-participant-${p.id}`}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
            {participants.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                Noch keine Teilnehmer angelegt
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// Main App Component
function App() {
  const [lecturers, setLecturers] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [calendars, setCalendars] = useState([]);
  const [events, setEvents] = useState([]);
  const [currentDate, setCurrentDate] = useState(new Date());
  
  // Filters
  const [activeCalendars, setActiveCalendars] = useState([]);
  const [activeParticipants, setActiveParticipants] = useState([]);
  
  // Modals
  const [lecturerModal, setLecturerModal] = useState({ open: false, data: null });
  const [participantModal, setParticipantModal] = useState({ open: false, data: null });
  const [eventModal, setEventModal] = useState({ open: false, data: null });
  const [calendarModal, setCalendarModal] = useState(false);
  const [aiModal, setAiModal] = useState(false);
  
  const [newCalendarName, setNewCalendarName] = useState('');
  
  // Load data
  const loadData = useCallback(async () => {
    try {
      const [lecRes, partRes, calRes, evRes] = await Promise.all([
        api.getLecturers(),
        api.getParticipants(),
        api.getCalendars(),
        api.getEvents()
      ]);
      setLecturers(lecRes.data);
      setParticipants(partRes.data);
      setCalendars(calRes.data);
      setEvents(evRes.data);
    } catch (e) {
      console.error('Error loading data:', e);
    }
  }, []);
  
  useEffect(() => {
    loadData();
  }, [loadData]);
  
  // Filter events
  const filteredEvents = events.filter(e => {
    if (activeCalendars.length > 0 && !activeCalendars.includes(e.calendar_id)) {
      return false;
    }
    if (activeParticipants.length > 0 && !activeParticipants.includes(e.participant_id)) {
      return false;
    }
    return true;
  });
  
  // Handlers
  const handleSaveLecturer = async (data) => {
    try {
      if (lecturerModal.data) {
        await api.updateLecturer(lecturerModal.data.id, data);
      } else {
        await api.createLecturer(data);
      }
      loadData();
      setLecturerModal({ open: false, data: null });
    } catch (e) {
      console.error('Error saving lecturer:', e);
    }
  };
  
  const handleDeleteLecturer = async (id) => {
    if (window.confirm('Dozent wirklich löschen?')) {
      try {
        await api.deleteLecturer(id);
        loadData();
      } catch (e) {
        console.error('Error deleting lecturer:', e);
      }
    }
  };
  
  const handleSaveParticipant = async (data) => {
    try {
      if (participantModal.data) {
        await api.updateParticipant(participantModal.data.id, data);
      } else {
        await api.createParticipant(data);
      }
      loadData();
      setParticipantModal({ open: false, data: null });
    } catch (e) {
      console.error('Error saving participant:', e);
    }
  };
  
  const handleDeleteParticipant = async (id) => {
    if (window.confirm('Teilnehmer wirklich löschen?')) {
      try {
        await api.deleteParticipant(id);
        loadData();
      } catch (e) {
        console.error('Error deleting participant:', e);
      }
    }
  };
  
  const handleSaveEvent = async (data) => {
    try {
      if (eventModal.data) {
        await api.updateEvent(eventModal.data.id, data);
      } else {
        await api.createEvent(data);
      }
      loadData();
      setEventModal({ open: false, data: null });
    } catch (e) {
      console.error('Error saving event:', e);
    }
  };
  
  const handleDeleteEvent = async (id) => {
    // Direkt löschen ohne confirm
    try {
      await api.deleteEvent(id);
      await loadData();
      setEventModal({ open: false, data: null });
    } catch (e) {
      console.error('Error deleting event:', e);
      alert('Fehler beim Löschen des Termins');
    }
  };
  
  const handleCreateCalendar = async () => {
    if (!newCalendarName.trim()) return;
    try {
      await api.createCalendar({ name: newCalendarName });
      loadData();
      setNewCalendarName('');
      setCalendarModal(false);
    } catch (e) {
      console.error('Error creating calendar:', e);
    }
  };
  
  const handleBulkCreateEvents = async (eventsData) => {
    try {
      await api.bulkCreateEvents(eventsData);
      loadData();
    } catch (e) {
      console.error('Error creating events:', e);
    }
  };
  
  const handleDateClick = (date) => {
    setEventModal({
      open: true,
      data: null,
      defaultDate: date.toISOString().split('T')[0]
    });
  };
  
  // Export functions
  const handleExportPDF = () => {
    const params = new URLSearchParams();
    if (activeParticipants.length === 1) {
      params.append('participant_id', activeParticipants[0]);
    }
    if (activeCalendars.length === 1) {
      params.append('calendar_id', activeCalendars[0]);
    }
    window.open(`${API}/export/pdf?${params.toString()}`, '_blank');
  };
  
  const handleExportExcel = () => {
    const params = new URLSearchParams();
    if (activeParticipants.length === 1) {
      params.append('participant_id', activeParticipants[0]);
    }
    if (activeCalendars.length === 1) {
      params.append('calendar_id', activeCalendars[0]);
    }
    window.open(`${API}/export/excel?${params.toString()}`, '_blank');
  };
  
  const [showExportMenu, setShowExportMenu] = useState(false);
  
  return (
    <div className="App flex" data-testid="app-container">
      <Sidebar
        lecturers={lecturers}
        participants={participants}
        calendars={calendars}
        onAddLecturer={() => setLecturerModal({ open: true, data: null })}
        onEditLecturer={(l) => setLecturerModal({ open: true, data: l })}
        onDeleteLecturer={handleDeleteLecturer}
        onAddParticipant={() => setParticipantModal({ open: true, data: null })}
        onEditParticipant={(p) => setParticipantModal({ open: true, data: p })}
        onDeleteParticipant={handleDeleteParticipant}
        onAddCalendar={() => setCalendarModal(true)}
        onToggleCalendar={api.toggleCalendar}
        activeCalendars={activeCalendars}
        setActiveCalendars={setActiveCalendars}
        activeParticipants={activeParticipants}
        setActiveParticipants={setActiveParticipants}
      />
      
      <main className="flex-1 p-6 lg:p-12 overflow-y-auto h-screen">
        <div className="max-w-6xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-4xl font-heading font-bold text-foreground">Terminübersicht</h1>
              <p className="text-muted-foreground mt-1">
                {filteredEvents.length} Termine {activeParticipants.length > 0 || activeCalendars.length > 0 ? '(gefiltert)' : ''}
              </p>
            </div>
            <div className="flex gap-3">
              {/* Export Dropdown */}
              <div className="relative">
                <button 
                  onClick={() => setShowExportMenu(!showExportMenu)} 
                  className="btn btn-secondary"
                  data-testid="export-btn"
                >
                  <Download size={18} /> Export
                </button>
                {showExportMenu && (
                  <div className="absolute right-0 mt-2 w-48 bg-surface rounded-lg shadow-lg border border-border z-50 animate-fade-in">
                    <button
                      onClick={() => { handleExportPDF(); setShowExportMenu(false); }}
                      className="flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-accent transition-colors rounded-t-lg"
                      data-testid="export-pdf-btn"
                    >
                      <FileText size={18} className="text-error" />
                      <span>Als PDF exportieren</span>
                    </button>
                    <button
                      onClick={() => { handleExportExcel(); setShowExportMenu(false); }}
                      className="flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-accent transition-colors rounded-b-lg"
                      data-testid="export-excel-btn"
                    >
                      <FileSpreadsheet size={18} className="text-success" />
                      <span>Als Excel exportieren</span>
                    </button>
                  </div>
                )}
              </div>
              
              <button 
                onClick={() => setAiModal(true)} 
                className="btn btn-secondary"
                data-testid="ai-suggestions-btn"
              >
                <Sparkles size={18} /> KI-Vorschläge
              </button>
              <button 
                onClick={() => setEventModal({ open: true, data: null })} 
                className="btn btn-primary"
                data-testid="new-event-btn"
              >
                <Plus size={18} /> Neuer Termin
              </button>
            </div>
          </div>
          
          <CalendarView
            events={filteredEvents}
            lecturers={lecturers}
            participants={participants}
            calendars={calendars}
            onEventClick={(e) => setEventModal({ open: true, data: e })}
            onDateClick={handleDateClick}
            currentDate={currentDate}
            setCurrentDate={setCurrentDate}
          />
        </div>
      </main>
      
      {/* Modals */}
      <Modal 
        isOpen={lecturerModal.open} 
        onClose={() => setLecturerModal({ open: false, data: null })}
        title={lecturerModal.data ? 'Dozent bearbeiten' : 'Neuer Dozent'}
      >
        <LecturerForm
          lecturer={lecturerModal.data}
          onSave={handleSaveLecturer}
          onClose={() => setLecturerModal({ open: false, data: null })}
        />
      </Modal>
      
      <Modal
        isOpen={participantModal.open}
        onClose={() => setParticipantModal({ open: false, data: null })}
        title={participantModal.data ? 'Teilnehmer bearbeiten' : 'Neuer Teilnehmer'}
      >
        <ParticipantForm
          participant={participantModal.data}
          onSave={handleSaveParticipant}
          onClose={() => setParticipantModal({ open: false, data: null })}
        />
      </Modal>
      
      <Modal
        isOpen={eventModal.open}
        onClose={() => setEventModal({ open: false, data: null })}
        title={eventModal.data ? 'Termin bearbeiten' : 'Neuer Termin'}
      >
        <EventForm
          event={eventModal.data || (eventModal.defaultDate ? { date: eventModal.defaultDate } : null)}
          lecturers={lecturers}
          participants={participants}
          calendars={calendars}
          onSave={handleSaveEvent}
          onClose={() => setEventModal({ open: false, data: null })}
          onDelete={handleDeleteEvent}
        />
      </Modal>
      
      <Modal
        isOpen={calendarModal}
        onClose={() => setCalendarModal(false)}
        title="Neuer Kalender"
      >
        <div className="space-y-4">
          <div className="form-group">
            <label className="form-label">Kalendername</label>
            <input
              type="text"
              value={newCalendarName}
              onChange={e => setNewCalendarName(e.target.value)}
              className="form-input"
              placeholder="z.B. Kurs Webentwicklung"
              data-testid="calendar-name-input"
            />
          </div>
          <div className="flex gap-3">
            <button onClick={() => setCalendarModal(false)} className="btn btn-secondary flex-1" data-testid="calendar-cancel-btn">
              Abbrechen
            </button>
            <button onClick={handleCreateCalendar} className="btn btn-primary flex-1" data-testid="calendar-create-btn">
              <Check size={18} /> Erstellen
            </button>
          </div>
        </div>
      </Modal>
      
      <AISuggestionsModal
        isOpen={aiModal}
        onClose={() => setAiModal(false)}
        lecturers={lecturers}
        participants={participants}
        onCreateEvents={handleBulkCreateEvents}
      />
    </div>
  );
}

export default App;
