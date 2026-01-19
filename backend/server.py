from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
from emergentintegrations.llm.chat import LlmChat, UserMessage
import asyncio
import io

# PDF and Excel libraries
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, Image
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ====================
# Models
# ====================

class Availability(BaseModel):
    day_of_week: int  # 0=Monday, 6=Sunday
    start_time: str   # "09:00"
    end_time: str     # "13:00"

class Unavailability(BaseModel):
    """Zeitraum in dem jemand NICHT verfügbar ist"""
    date: Optional[str] = None  # Spezifisches Datum (optional)
    day_of_week: Optional[int] = None  # Wochentag 0=Mo, 6=So (optional)
    start_time: str  # "09:00"
    end_time: str    # "13:00"
    reason: Optional[str] = None  # Grund der Abwesenheit

class Lecturer(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    color: str = "#6366F1"
    unavailabilities: List[Unavailability] = []  # Zeiten wo NICHT verfügbar
    notes: Optional[str] = None  # Bemerkungen
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class LecturerCreate(BaseModel):
    name: str
    color: Optional[str] = "#6366F1"
    unavailabilities: List[Unavailability] = []
    notes: Optional[str] = None

class Participant(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    color: str = "#EC4899"
    unavailabilities: List[Unavailability] = []  # Zeiten wo NICHT verfügbar
    program_start: Optional[str] = None  # ISO date string
    program_end: Optional[str] = None    # ISO date string
    notes: Optional[str] = None  # Bemerkungen zur "Akte"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ParticipantCreate(BaseModel):
    name: str
    color: Optional[str] = "#EC4899"
    unavailabilities: List[Unavailability] = []
    program_start: Optional[str] = None
    program_end: Optional[str] = None
    notes: Optional[str] = None

# ====================
# Maßnahmen (Programs/Curricula)
# ====================

class ProgramTopic(BaseModel):
    """Ein Thema/Modul innerhalb einer Maßnahme"""
    title: str
    description: Optional[str] = None
    suggested_ue: int = 1  # Empfohlene UE für dieses Thema
    order: int = 0

class Program(BaseModel):
    """Eine Maßnahme/Lehrplan"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: Optional[str] = None
    total_ue: int = 0  # Gesamte UE der Maßnahme
    topics: List[ProgramTopic] = []  # Themen/Module
    raw_content: Optional[str] = None  # Original-Text/Lehrplan
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ProgramCreate(BaseModel):
    name: str
    description: Optional[str] = None
    content_text: Optional[str] = None  # Text zum Analysieren

class Event(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    date: str  # ISO date string "2024-01-15"
    start_time: str  # "09:00"
    end_time: str    # "10:00"
    lecturer_id: Optional[str] = None  # Optional for internal calendar
    participant_id: Optional[str] = None  # Optional for internal calendar
    calendar_id: Optional[str] = None  # Optional: belongs to a specific calendar
    notes: Optional[str] = None  # Notizen/Bemerkungen
    topic: Optional[str] = None  # Thema (von KI generiert)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class EventCreate(BaseModel):
    title: str
    date: str
    start_time: str
    end_time: str
    lecturer_id: Optional[str] = None  # Optional for internal calendar
    participant_id: Optional[str] = None  # Optional for internal calendar
    calendar_id: Optional[str] = None
    notes: Optional[str] = None
    topic: Optional[str] = None

class EventUpdate(BaseModel):
    title: Optional[str] = None
    date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    lecturer_id: Optional[str] = None
    participant_id: Optional[str] = None
    notes: Optional[str] = None
    topic: Optional[str] = None
    lecturer_id: Optional[str] = None
    participant_id: Optional[str] = None

class Calendar(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: Optional[str] = None
    participant_id: Optional[str] = None  # If linked to a participant
    color: str = "#4F46E5"
    is_active: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class CalendarCreate(BaseModel):
    name: str
    description: Optional[str] = None
    participant_id: Optional[str] = None
    color: Optional[str] = "#4F46E5"

class AIScheduleRequest(BaseModel):
    participant_id: str
    lecturer_id: Optional[str] = None  # Optional - for internal appointments
    duration_minutes: int = 60
    sessions_count: int = 1
    start_date: str  # ISO date "2024-01-15"
    end_date: str    # ISO date "2024-03-15"
    curriculum_text: Optional[str] = None  # Freitext für Lehrplan/Beschreibung
    program_id: Optional[str] = None  # Maßnahme-ID für strukturierte Planung
    approved_ue: Optional[int] = None  # Genehmigte UEs für diesen Zeitraum

class AIScheduleSuggestion(BaseModel):
    date: str
    start_time: str
    end_time: str
    lecturer_id: Optional[str] = None  # Optional
    participant_id: str
    reason: str
    topic: Optional[str] = None  # Thema für diesen Termin
    ue_count: Optional[int] = None  # UE für diesen Termin

# ====================
# Lecturer Routes
# ====================

@api_router.get("/")
async def root():
    return {"message": "Kalender API läuft"}


@api_router.post("/lecturers", response_model=Lecturer)
async def create_lecturer(data: LecturerCreate):
    lecturer = Lecturer(**data.model_dump())
    await db.lecturers.insert_one(lecturer.model_dump())
    return lecturer

@api_router.get("/lecturers", response_model=List[Lecturer])
async def get_lecturers():
    lecturers = await db.lecturers.find({}, {"_id": 0}).to_list(1000)
    return [Lecturer(**l) for l in lecturers]

@api_router.get("/lecturers/{lecturer_id}", response_model=Lecturer)
async def get_lecturer(lecturer_id: str):
    lecturer = await db.lecturers.find_one({"id": lecturer_id}, {"_id": 0})
    if not lecturer:
        raise HTTPException(status_code=404, detail="Dozent nicht gefunden")
    return Lecturer(**lecturer)

@api_router.put("/lecturers/{lecturer_id}", response_model=Lecturer)
async def update_lecturer(lecturer_id: str, data: LecturerCreate):
    result = await db.lecturers.update_one(
        {"id": lecturer_id},
        {"$set": data.model_dump()}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Dozent nicht gefunden")
    lecturer = await db.lecturers.find_one({"id": lecturer_id}, {"_id": 0})
    return Lecturer(**lecturer)

@api_router.delete("/lecturers/{lecturer_id}")
async def delete_lecturer(lecturer_id: str):
    result = await db.lecturers.delete_one({"id": lecturer_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Dozent nicht gefunden")
    return {"message": "Dozent gelöscht"}

# ====================
# Participant Routes
# ====================

@api_router.post("/participants", response_model=Participant)
async def create_participant(data: ParticipantCreate):
    participant = Participant(**data.model_dump())
    await db.participants.insert_one(participant.model_dump())
    return participant

@api_router.get("/participants", response_model=List[Participant])
async def get_participants():
    participants = await db.participants.find({}, {"_id": 0}).to_list(1000)
    return [Participant(**p) for p in participants]

@api_router.get("/participants/{participant_id}", response_model=Participant)
async def get_participant(participant_id: str):
    participant = await db.participants.find_one({"id": participant_id}, {"_id": 0})
    if not participant:
        raise HTTPException(status_code=404, detail="Teilnehmer nicht gefunden")
    return Participant(**participant)

@api_router.get("/participants/{participant_id}/events")
async def get_participant_events(
    participant_id: str,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
):
    """Get all events for a participant (Akte/Historie)"""
    participant = await db.participants.find_one({"id": participant_id}, {"_id": 0})
    if not participant:
        raise HTTPException(status_code=404, detail="Teilnehmer nicht gefunden")
    
    query = {"participant_id": participant_id}
    if start_date:
        query["date"] = {"$gte": start_date}
    if end_date:
        if "date" in query:
            query["date"]["$lte"] = end_date
        else:
            query["date"] = {"$lte": end_date}
    
    events = await db.events.find(query, {"_id": 0}).sort("date", 1).to_list(10000)
    
    # Get lecturer names
    lecturer_ids = list(set([e.get('lecturer_id') for e in events if e.get('lecturer_id')]))
    lecturers = await db.lecturers.find({"id": {"$in": lecturer_ids}}, {"_id": 0}).to_list(1000)
    lecturer_dict = {l['id']: l['name'] for l in lecturers}
    
    # Enrich events with lecturer names
    for event in events:
        event['lecturer_name'] = lecturer_dict.get(event.get('lecturer_id'), 'Kein Dozent')
    
    # Calculate statistics
    total_minutes = sum([
        (int(e['end_time'].split(':')[0]) * 60 + int(e['end_time'].split(':')[1])) -
        (int(e['start_time'].split(':')[0]) * 60 + int(e['start_time'].split(':')[1]))
        for e in events if 'start_time' in e and 'end_time' in e
    ])
    
    return {
        "participant": participant,
        "events": events,
        "statistics": {
            "total_events": len(events),
            "total_minutes": total_minutes,
            "total_ue": round(total_minutes / 45, 1)
        }
    }

@api_router.put("/participants/{participant_id}", response_model=Participant)
async def update_participant(participant_id: str, data: ParticipantCreate):
    result = await db.participants.update_one(
        {"id": participant_id},
        {"$set": data.model_dump()}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Teilnehmer nicht gefunden")
    participant = await db.participants.find_one({"id": participant_id}, {"_id": 0})
    return Participant(**participant)

@api_router.delete("/participants/{participant_id}")
async def delete_participant(participant_id: str):
    result = await db.participants.delete_one({"id": participant_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Teilnehmer nicht gefunden")
    return {"message": "Teilnehmer gelöscht"}

# ====================
# Program/Maßnahmen Routes
# ====================

@api_router.post("/programs")
async def create_program(data: ProgramCreate):
    """Erstellt eine neue Maßnahme und analysiert den Lehrplan mit KI"""
    
    program_data = {
        "id": str(uuid.uuid4()),
        "name": data.name,
        "description": data.description,
        "total_ue": 0,
        "topics": [],
        "raw_content": data.content_text,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    # Wenn Inhalt vorhanden, KI analysieren lassen
    if data.content_text and data.content_text.strip():
        api_key = os.environ.get('EMERGENT_LLM_KEY')
        if api_key:
            try:
                prompt = f"""Analysiere den folgenden Lehrplan/Maßnahme-Beschreibung und extrahiere die einzelnen Themen/Module.

LEHRPLAN:
{data.content_text}

Erstelle eine strukturierte Liste der Themen mit empfohlenen Unterrichtseinheiten (UE, 1 UE = 45 Min).

Antworte EXAKT im Format (eine Zeile pro Thema):
THEMA: [Themenname] | UE: [Anzahl] | BESCHREIBUNG: [Kurze Beschreibung]

Beispiel:
THEMA: Excel Grundlagen | UE: 4 | BESCHREIBUNG: Einführung in Zellen, Formeln und Formatierung
THEMA: Excel Fortgeschritten | UE: 6 | BESCHREIBUNG: Pivot-Tabellen und Diagramme

Am Ende gib die Gesamtzahl an:
GESAMT_UE: [Zahl]
"""
                chat = LlmChat(
                    api_key=api_key,
                    session_id=f"program-{program_data['id']}",
                    system_message="Du bist ein Assistent für die Analyse von Lehrplänen."
                ).with_model("openai", "gpt-5.2")
                
                response = await chat.send_message(UserMessage(text=prompt))
                
                # Parse response
                topics = []
                total_ue = 0
                order = 0
                
                for line in response.strip().split('\n'):
                    if line.startswith('THEMA:'):
                        try:
                            parts = line.replace('THEMA:', '').strip().split('|')
                            title = parts[0].strip()
                            ue = 1
                            desc = ""
                            for part in parts[1:]:
                                part = part.strip()
                                if part.startswith('UE:'):
                                    ue = int(part.replace('UE:', '').strip())
                                elif part.startswith('BESCHREIBUNG:'):
                                    desc = part.replace('BESCHREIBUNG:', '').strip()
                            topics.append({
                                "title": title,
                                "description": desc,
                                "suggested_ue": ue,
                                "order": order
                            })
                            total_ue += ue
                            order += 1
                        except Exception as e:
                            logger.warning(f"Could not parse topic line: {line}, error: {e}")
                    elif line.startswith('GESAMT_UE:'):
                        try:
                            total_ue = int(line.replace('GESAMT_UE:', '').strip())
                        except:
                            pass
                
                program_data['topics'] = topics
                program_data['total_ue'] = total_ue
                
            except Exception as e:
                logger.error(f"Error analyzing program: {e}")
    
    await db.programs.insert_one(program_data)
    return program_data

@api_router.get("/programs")
async def get_programs():
    programs = await db.programs.find({}, {"_id": 0}).to_list(1000)
    return programs

@api_router.get("/programs/{program_id}")
async def get_program(program_id: str):
    program = await db.programs.find_one({"id": program_id}, {"_id": 0})
    if not program:
        raise HTTPException(status_code=404, detail="Maßnahme nicht gefunden")
    return program

@api_router.delete("/programs/{program_id}")
async def delete_program(program_id: str):
    result = await db.programs.delete_one({"id": program_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Maßnahme nicht gefunden")
    return {"message": "Maßnahme gelöscht"}

# ====================
# Calendar Routes
# ====================

@api_router.post("/calendars", response_model=Calendar)
async def create_calendar(data: CalendarCreate):
    calendar = Calendar(**data.model_dump())
    await db.calendars.insert_one(calendar.model_dump())
    return calendar

@api_router.get("/calendars", response_model=List[Calendar])
async def get_calendars():
    calendars = await db.calendars.find({}, {"_id": 0}).to_list(1000)
    return [Calendar(**c) for c in calendars]

@api_router.get("/calendars/{calendar_id}", response_model=Calendar)
async def get_calendar(calendar_id: str):
    calendar = await db.calendars.find_one({"id": calendar_id}, {"_id": 0})
    if not calendar:
        raise HTTPException(status_code=404, detail="Kalender nicht gefunden")
    return Calendar(**calendar)

@api_router.put("/calendars/{calendar_id}", response_model=Calendar)
async def update_calendar(calendar_id: str, data: CalendarCreate):
    result = await db.calendars.update_one(
        {"id": calendar_id},
        {"$set": data.model_dump()}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Kalender nicht gefunden")
    calendar = await db.calendars.find_one({"id": calendar_id}, {"_id": 0})
    return Calendar(**calendar)

@api_router.delete("/calendars/{calendar_id}")
async def delete_calendar(calendar_id: str):
    result = await db.calendars.delete_one({"id": calendar_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Kalender nicht gefunden")
    # Also remove calendar_id from events
    await db.events.update_many(
        {"calendar_id": calendar_id},
        {"$set": {"calendar_id": None}}
    )
    return {"message": "Kalender gelöscht"}

@api_router.patch("/calendars/{calendar_id}/toggle")
async def toggle_calendar(calendar_id: str):
    calendar = await db.calendars.find_one({"id": calendar_id}, {"_id": 0})
    if not calendar:
        raise HTTPException(status_code=404, detail="Kalender nicht gefunden")
    new_status = not calendar.get("is_active", True)
    await db.calendars.update_one(
        {"id": calendar_id},
        {"$set": {"is_active": new_status}}
    )
    return {"is_active": new_status}

# ====================
# Event Routes
# ====================

@api_router.post("/events", response_model=Event)
async def create_event(data: EventCreate):
    event = Event(**data.model_dump())
    await db.events.insert_one(event.model_dump())
    return event

@api_router.get("/events", response_model=List[Event])
async def get_events(
    calendar_id: Optional[str] = None,
    participant_id: Optional[str] = None,
    lecturer_id: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
):
    query = {}
    if calendar_id:
        query["calendar_id"] = calendar_id
    if participant_id:
        query["participant_id"] = participant_id
    if lecturer_id:
        query["lecturer_id"] = lecturer_id
    if start_date:
        query["date"] = {"$gte": start_date}
    if end_date:
        if "date" in query:
            query["date"]["$lte"] = end_date
        else:
            query["date"] = {"$lte": end_date}
    
    events = await db.events.find(query, {"_id": 0}).to_list(10000)
    return [Event(**e) for e in events]

@api_router.get("/events/{event_id}", response_model=Event)
async def get_event(event_id: str):
    event = await db.events.find_one({"id": event_id}, {"_id": 0})
    if not event:
        raise HTTPException(status_code=404, detail="Termin nicht gefunden")
    return Event(**event)

@api_router.put("/events/{event_id}", response_model=Event)
async def update_event(event_id: str, data: EventUpdate):
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="Keine Daten zum Aktualisieren")
    
    result = await db.events.update_one(
        {"id": event_id},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Termin nicht gefunden")
    event = await db.events.find_one({"id": event_id}, {"_id": 0})
    return Event(**event)

@api_router.delete("/events/{event_id}")
async def delete_event(event_id: str):
    result = await db.events.delete_one({"id": event_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Termin nicht gefunden")
    return {"message": "Termin gelöscht"}

# ====================
# AI Schedule Suggestions
# ====================

def get_available_slots(
    participant: dict,
    lecturer: dict,
    existing_events: List[dict],
    start_date: str,
    end_date: str,
    duration_minutes: int
) -> List[dict]:
    """Find overlapping availability between participant and lecturer"""
    slots = []
    
    # Parse dates
    start = datetime.fromisoformat(start_date)
    end = datetime.fromisoformat(end_date)
    
    # Default availability: Mon-Fri 9:00-17:00
    default_avail = {i: {'day_of_week': i, 'start_time': '09:00', 'end_time': '17:00'} for i in range(5)}
    
    # Get availabilities (use defaults if none defined)
    p_avail_list = participant.get('availabilities', [])
    l_avail_list = lecturer.get('availabilities', [])
    
    p_avail = {a['day_of_week']: a for a in p_avail_list} if p_avail_list else default_avail.copy()
    l_avail = {a['day_of_week']: a for a in l_avail_list} if l_avail_list else default_avail.copy()
    
    # Check program period for participant
    p_start = participant.get('program_start')
    p_end = participant.get('program_end')
    if p_start:
        p_start_dt = datetime.fromisoformat(p_start)
        if start < p_start_dt:
            start = p_start_dt
    if p_end:
        p_end_dt = datetime.fromisoformat(p_end)
        if end > p_end_dt:
            end = p_end_dt
    
    # Convert existing events to set of (date, start_time) for quick lookup
    booked = set()
    for e in existing_events:
        booked.add((e['date'], e['start_time']))
    
    current = start
    while current <= end:
        dow = current.weekday()
        
        # Check if both have availability on this day (or use defaults)
        if dow in p_avail and dow in l_avail:
            p_slot = p_avail[dow]
            l_slot = l_avail[dow]
            
            # Find overlap
            overlap_start = max(p_slot['start_time'], l_slot['start_time'])
            overlap_end = min(p_slot['end_time'], l_slot['end_time'])
            
            # Parse times
            os_h, os_m = map(int, overlap_start.split(':'))
            oe_h, oe_m = map(int, overlap_end.split(':'))
            
            # Generate slots
            slot_start = os_h * 60 + os_m
            slot_end = oe_h * 60 - duration_minutes
            
            while slot_start <= slot_end:
                start_time = f"{slot_start // 60:02d}:{slot_start % 60:02d}"
                end_time_mins = slot_start + duration_minutes
                end_time = f"{end_time_mins // 60:02d}:{end_time_mins % 60:02d}"
                date_str = current.strftime('%Y-%m-%d')
                
                # Check if not booked
                if (date_str, start_time) not in booked:
                    slots.append({
                        'date': date_str,
                        'start_time': start_time,
                        'end_time': end_time
                    })
                
                slot_start += 60  # Move by 1 hour
        
        current += timedelta(days=1)
    
    return slots

def get_available_slots_no_lecturer(
    participant: dict,
    existing_events: List[dict],
    start_date: str,
    end_date: str,
    duration_minutes: int
) -> List[dict]:
    """Find available slots based only on participant availability"""
    slots = []
    
    start = datetime.fromisoformat(start_date)
    end = datetime.fromisoformat(end_date)
    
    # Default availability: Mon-Fri 9:00-17:00
    default_avail = {i: {'day_of_week': i, 'start_time': '09:00', 'end_time': '17:00'} for i in range(5)}
    
    p_avail_list = participant.get('availabilities', [])
    p_avail = {a['day_of_week']: a for a in p_avail_list} if p_avail_list else default_avail.copy()
    
    # Check program period
    p_start = participant.get('program_start')
    p_end = participant.get('program_end')
    if p_start:
        p_start_dt = datetime.fromisoformat(p_start)
        if start < p_start_dt:
            start = p_start_dt
    if p_end:
        p_end_dt = datetime.fromisoformat(p_end)
        if end > p_end_dt:
            end = p_end_dt
    
    booked = set()
    for e in existing_events:
        booked.add((e['date'], e['start_time']))
    
    current = start
    while current <= end:
        dow = current.weekday()
        
        if dow in p_avail:
            p_slot = p_avail[dow]
            
            os_h, os_m = map(int, p_slot['start_time'].split(':'))
            oe_h, oe_m = map(int, p_slot['end_time'].split(':'))
            
            slot_start = os_h * 60 + os_m
            slot_end = oe_h * 60 - duration_minutes
            
            while slot_start <= slot_end:
                start_time = f"{slot_start // 60:02d}:{slot_start % 60:02d}"
                end_time_mins = slot_start + duration_minutes
                end_time = f"{end_time_mins // 60:02d}:{end_time_mins % 60:02d}"
                date_str = current.strftime('%Y-%m-%d')
                
                if (date_str, start_time) not in booked:
                    slots.append({
                        'date': date_str,
                        'start_time': start_time,
                        'end_time': end_time
                    })
                
                slot_start += 60
        
        current += timedelta(days=1)
    
    return slots

@api_router.post("/ai/schedule-suggestions")
async def get_ai_schedule_suggestions(request: AIScheduleRequest):
    """Use AI to suggest optimal scheduling based on availabilities"""
    
    # Get participant
    participant = await db.participants.find_one({"id": request.participant_id}, {"_id": 0})
    if not participant:
        raise HTTPException(status_code=404, detail="Teilnehmer nicht gefunden")
    
    # Get lecturer (optional)
    lecturer = None
    if request.lecturer_id:
        lecturer = await db.lecturers.find_one({"id": request.lecturer_id}, {"_id": 0})
        if not lecturer:
            raise HTTPException(status_code=404, detail="Dozent nicht gefunden")
    
    # Get program if specified
    program = None
    if request.program_id:
        program = await db.programs.find_one({"id": request.program_id}, {"_id": 0})
    
    # Get existing events
    query_conditions = [{"participant_id": request.participant_id}]
    if request.lecturer_id:
        query_conditions.append({"lecturer_id": request.lecturer_id})
    
    existing_events = await db.events.find({
        "$or": query_conditions,
        "date": {"$gte": request.start_date, "$lte": request.end_date}
    }, {"_id": 0}).to_list(10000)
    
    # Calculate available slots
    if lecturer:
        available_slots = get_available_slots(
            participant, lecturer, existing_events,
            request.start_date, request.end_date,
            request.duration_minutes
        )
    else:
        available_slots = get_available_slots_no_lecturer(
            participant, existing_events,
            request.start_date, request.end_date,
            request.duration_minutes
        )
    
    if not available_slots:
        return {"suggestions": [], "message": "Keine verfügbaren Zeitslots gefunden"}
    
    # Use AI to pick the best slots
    api_key = os.environ.get('EMERGENT_LLM_KEY')
    if not api_key:
        # Fallback: return first N slots without AI
        suggestions = []
        for slot in available_slots[:request.sessions_count]:
            suggestions.append(AIScheduleSuggestion(
                date=slot['date'],
                start_time=slot['start_time'],
                end_time=slot['end_time'],
                lecturer_id=request.lecturer_id,
                participant_id=request.participant_id,
                reason="Verfügbarer Zeitslot basierend auf Verfügbarkeit"
            ))
        return {"suggestions": suggestions}
    
    # Prepare prompt for AI
    slots_text = "\n".join([
        f"- {s['date']} von {s['start_time']} bis {s['end_time']}"
        for s in available_slots[:50]  # Limit for context
    ])
    
    # Lecturer info for prompt
    lecturer_info = f"Dozent: {lecturer['name']}" if lecturer else "Kein Dozent (interner Termin)"
    
    # UE per session
    ue_per_session = request.duration_minutes // 45
    
    # Build prompt based on program or curriculum
    if program and program.get('topics'):
        # Maßnahme mit Themen vorhanden
        topics_text = "\n".join([
            f"- {t['title']} ({t['suggested_ue']} UE): {t.get('description', '')}"
            for t in program['topics']
        ])
        program_total_ue = program.get('total_ue', sum([t['suggested_ue'] for t in program['topics']]))
        approved_ue = request.approved_ue or program_total_ue
        
        # Berechne Anpassungsfaktor
        if program_total_ue > 0:
            adjustment_factor = approved_ue / program_total_ue
        else:
            adjustment_factor = 1.0
        
        prompt = f"""Du bist ein Assistent für die Terminplanung eines Bildungsträgers (Einzelcoaching).

Teilnehmer: {participant['name']}
{lecturer_info}
Dauer pro Termin: {request.duration_minutes} Minuten (= {ue_per_session} UE)

MASSNAHME: {program['name']}
Themen der Maßnahme (Original {program_total_ue} UE):
{topics_text}

GENEHMIGTE UE: {approved_ue} UE (Anpassungsfaktor: {adjustment_factor:.2f}x)

Verfügbare Zeitslots:
{slots_text}

WICHTIGE REGELN:
1. Verteile die Themen auf die verfügbaren Slots
2. Passe die Zeit pro Thema entsprechend dem Anpassungsfaktor an ({"mehr" if adjustment_factor > 1 else "weniger"} Zeit pro Thema)
3. FÜGE KEINE NEUEN THEMEN HINZU - nur die vorhandenen Themen verteilen
4. Die Gesamtzahl der Termine sollte ca. {approved_ue // ue_per_session} betragen

Antworte EXAKT im Format (eine Zeile pro Termin):
TERMIN: YYYY-MM-DD, HH:MM-HH:MM | THEMA: [Thema aus der Maßnahme] | UE: {ue_per_session}

Beispiel:
TERMIN: 2024-01-15, 09:00-10:30 | THEMA: Excel Grundlagen | UE: 2
"""
    elif request.curriculum_text and request.curriculum_text.strip():
        prompt = f"""Du bist ein Assistent für die Terminplanung eines Bildungsträgers (Einzelcoaching).

Teilnehmer: {participant['name']}
{lecturer_info}
Anzahl benötigter Termine: {request.sessions_count}
Dauer pro Termin: {request.duration_minutes} Minuten (= {ue_per_session} UE)

LEHRPLAN/MAASSNAHME-BESCHREIBUNG:
{request.curriculum_text}

Verfügbare Zeitslots:
{slots_text}

AUFGABE:
1. Analysiere den Lehrplan und teile ihn in {request.sessions_count} sinnvolle Coaching-Einheiten auf
2. Wähle die besten Termine aus den verfügbaren Slots
3. Gib für jeden Termin das passende Thema aus dem Lehrplan an
4. FÜGE KEINE NEUEN THEMEN HINZU - nur Themen aus dem Lehrplan verwenden

Antworte EXAKT im Format (eine Zeile pro Termin):
TERMIN: YYYY-MM-DD, HH:MM-HH:MM | THEMA: [Konkretes Thema für diesen Termin] | UE: {ue_per_session}

Beispiel:
TERMIN: 2024-01-15, 09:00-10:30 | THEMA: Einführung in Excel Grundlagen | UE: 2
"""
    else:
        # Keine Maßnahme, keine Themen - nur Zeitplanung
        prompt = f"""Du bist ein Assistent für die Terminplanung eines Bildungsträgers.

Teilnehmer: {participant['name']}
{lecturer_info}
Anzahl benötigter Termine: {request.sessions_count}
Dauer pro Termin: {request.duration_minutes} Minuten

Verfügbare Zeitslots:
{slots_text}

Wähle die besten {request.sessions_count} Termine aus.
Bevorzuge:
- Regelmäßige Abstände zwischen Terminen
- Vormittags-Termine wenn möglich
- Vermeidung von Terminen direkt hintereinander

WICHTIG: Gib KEINE Themen an, nur Datum und Uhrzeit.

Antworte im Format:
TERMIN: YYYY-MM-DD, HH:MM-HH:MM | [Kurze Begründung]
"""

    try:
        chat = LlmChat(
            api_key=api_key,
            session_id=f"schedule-{uuid.uuid4()}",
            system_message="Du bist ein hilfreicher Terminplanungs-Assistent für Bildungsträger."
        ).with_model("openai", "gpt-5.2")
        
        response = await chat.send_message(UserMessage(text=prompt))
        
        # Parse AI response
        suggestions = []
        lines = response.strip().split('\n')
        for line in lines:
            if line.startswith('TERMIN:'):
                try:
                    parts = line.replace('TERMIN:', '').strip().split('|')
                    date_time = parts[0].strip()
                    
                    # Extract topic if present
                    topic = None
                    reason = "KI-Empfehlung"
                    for part in parts[1:]:
                        part = part.strip()
                        if part.startswith('THEMA:'):
                            topic = part.replace('THEMA:', '').strip()
                        else:
                            reason = part
                    
                    date_str = date_time.split(',')[0].strip()
                    time_range = date_time.split(',')[1].strip()
                    start_time = time_range.split('-')[0].strip()
                    end_time = time_range.split('-')[1].strip()
                    
                    suggestions.append(AIScheduleSuggestion(
                        date=date_str,
                        start_time=start_time,
                        end_time=end_time,
                        lecturer_id=request.lecturer_id,
                        participant_id=request.participant_id,
                        reason=reason,
                        topic=topic
                    ))
                except Exception as e:
                    logger.warning(f"Could not parse AI suggestion line: {line}, error: {e}")
                    continue
        
        # If parsing failed, return rule-based suggestions
        if not suggestions:
            for slot in available_slots[:request.sessions_count]:
                suggestions.append(AIScheduleSuggestion(
                    date=slot['date'],
                    start_time=slot['start_time'],
                    end_time=slot['end_time'],
                    lecturer_id=request.lecturer_id,
                    participant_id=request.participant_id,
                    reason="Verfügbarer Zeitslot basierend auf gemeinsamer Verfügbarkeit"
                ))
        
        return {"suggestions": suggestions}
        
    except Exception as e:
        logger.error(f"AI scheduling error: {e}")
        # Fallback to rule-based
        suggestions = []
        for slot in available_slots[:request.sessions_count]:
            suggestions.append(AIScheduleSuggestion(
                date=slot['date'],
                start_time=slot['start_time'],
                end_time=slot['end_time'],
                lecturer_id=request.lecturer_id,
                participant_id=request.participant_id,
                reason="Verfügbarer Zeitslot (Regelbasiert)"
            ))
        return {"suggestions": suggestions}

@api_router.post("/ai/bulk-create-events")
async def bulk_create_events(suggestions: List[EventCreate]):
    """Create multiple events at once from AI suggestions"""
    created_events = []
    for data in suggestions:
        event = Event(**data.model_dump())
        await db.events.insert_one(event.model_dump())
        created_events.append(event)
    return {"created": len(created_events), "events": created_events}

# ====================
# Export Routes
# ====================

DAYS_DE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
MONTHS_DE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

def format_date_german(date_str: str) -> str:
    """Format date string to German format"""
    try:
        dt = datetime.fromisoformat(date_str)
        return f"{DAYS_DE[dt.weekday()]}, {dt.day}. {MONTHS_DE[dt.month-1]} {dt.year}"
    except:
        return date_str

@api_router.get("/export/pdf")
async def export_pdf(
    participant_id: Optional[str] = None,
    lecturer_id: Optional[str] = None,
    calendar_id: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
):
    """Export events as PDF"""
    # Build query
    query = {}
    if participant_id:
        query["participant_id"] = participant_id
    if lecturer_id:
        query["lecturer_id"] = lecturer_id
    if calendar_id:
        query["calendar_id"] = calendar_id
    if start_date:
        query["date"] = {"$gte": start_date}
    if end_date:
        if "date" in query:
            query["date"]["$lte"] = end_date
        else:
            query["date"] = {"$lte": end_date}
    
    # Get data
    events = await db.events.find(query, {"_id": 0}).sort("date", 1).to_list(10000)
    lecturers = await db.lecturers.find({}, {"_id": 0}).to_list(1000)
    participants = await db.participants.find({}, {"_id": 0}).to_list(1000)
    
    # Create lookup dicts
    lecturer_dict = {l['id']: l['name'] for l in lecturers}
    participant_dict = {p['id']: p['name'] for p in participants}
    
    # Get title based on filter
    title = "Terminübersicht"
    subtitle = "Bildungsakademie Kiel"
    if participant_id and participant_id in participant_dict:
        title = f"Termine: {participant_dict[participant_id]}"
    elif lecturer_id and lecturer_id in lecturer_dict:
        title = f"Termine: {lecturer_dict[lecturer_id]}"
    
    # Create PDF
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer, 
        pagesize=A4,
        rightMargin=20*mm,
        leftMargin=20*mm,
        topMargin=20*mm,
        bottomMargin=20*mm
    )
    
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        'CustomTitle',
        parent=styles['Heading1'],
        fontSize=18,
        spaceAfter=5*mm,
        textColor=colors.HexColor('#1C1917')
    )
    subtitle_style = ParagraphStyle(
        'Subtitle',
        parent=styles['Normal'],
        fontSize=10,
        textColor=colors.HexColor('#78716C'),
        spaceAfter=10*mm
    )
    
    elements = []
    
    # Title
    elements.append(Paragraph(title, title_style))
    elements.append(Paragraph(subtitle, subtitle_style))
    
    # Date range info
    if start_date or end_date:
        date_info = f"Zeitraum: {start_date or 'Anfang'} bis {end_date or 'Ende'}"
        elements.append(Paragraph(date_info, styles['Normal']))
        elements.append(Spacer(1, 5*mm))
    
    # Table data
    table_data = [['Datum', 'Uhrzeit', 'Titel', 'Dozent', 'Teilnehmer']]
    
    for event in events:
        table_data.append([
            format_date_german(event['date']),
            f"{event['start_time']} - {event['end_time']}",
            event.get('title', 'Coaching'),
            lecturer_dict.get(event['lecturer_id'], '-'),
            participant_dict.get(event['participant_id'], '-')
        ])
    
    if len(table_data) == 1:
        table_data.append(['Keine Termine gefunden', '', '', '', ''])
    
    # Create table
    col_widths = [45*mm, 25*mm, 40*mm, 35*mm, 35*mm]
    table = Table(table_data, colWidths=col_widths)
    
    table.setStyle(TableStyle([
        # Header
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#4F46E5')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTSIZE', (0, 0), (-1, 0), 10),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('BOTTOMPADDING', (0, 0), (-1, 0), 8),
        ('TOPPADDING', (0, 0), (-1, 0), 8),
        
        # Body
        ('FONTSIZE', (0, 1), (-1, -1), 9),
        ('FONTNAME', (0, 1), (-1, -1), 'Helvetica'),
        ('BOTTOMPADDING', (0, 1), (-1, -1), 6),
        ('TOPPADDING', (0, 1), (-1, -1), 6),
        
        # Alternating rows
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F5F5F4')]),
        
        # Grid
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#E7E5E4')),
        ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    
    elements.append(table)
    
    # Footer with date
    elements.append(Spacer(1, 10*mm))
    footer_text = f"Erstellt am {datetime.now().strftime('%d.%m.%Y um %H:%M Uhr')} | {len(events)} Termine"
    elements.append(Paragraph(footer_text, subtitle_style))
    
    doc.build(elements)
    buffer.seek(0)
    
    filename = f"termine_{datetime.now().strftime('%Y%m%d')}.pdf"
    
    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

@api_router.get("/export/excel")
async def export_excel(
    participant_id: Optional[str] = None,
    lecturer_id: Optional[str] = None,
    calendar_id: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
):
    """Export events as Excel"""
    # Build query
    query = {}
    if participant_id:
        query["participant_id"] = participant_id
    if lecturer_id:
        query["lecturer_id"] = lecturer_id
    if calendar_id:
        query["calendar_id"] = calendar_id
    if start_date:
        query["date"] = {"$gte": start_date}
    if end_date:
        if "date" in query:
            query["date"]["$lte"] = end_date
        else:
            query["date"] = {"$lte": end_date}
    
    # Get data
    events = await db.events.find(query, {"_id": 0}).sort("date", 1).to_list(10000)
    lecturers = await db.lecturers.find({}, {"_id": 0}).to_list(1000)
    participants = await db.participants.find({}, {"_id": 0}).to_list(1000)
    
    # Create lookup dicts
    lecturer_dict = {l['id']: l['name'] for l in lecturers}
    participant_dict = {p['id']: p['name'] for p in participants}
    
    # Create workbook
    wb = Workbook()
    ws = wb.active
    ws.title = "Termine"
    
    # Styles
    header_font = Font(bold=True, color="FFFFFF", size=11)
    header_fill = PatternFill(start_color="4F46E5", end_color="4F46E5", fill_type="solid")
    header_alignment = Alignment(horizontal="center", vertical="center")
    
    cell_font = Font(size=10)
    cell_alignment = Alignment(horizontal="left", vertical="center")
    
    thin_border = Border(
        left=Side(style='thin', color='E7E5E4'),
        right=Side(style='thin', color='E7E5E4'),
        top=Side(style='thin', color='E7E5E4'),
        bottom=Side(style='thin', color='E7E5E4')
    )
    
    # Headers
    headers = ['Datum', 'Wochentag', 'Von', 'Bis', 'Dauer (Min)', 'Titel', 'Dozent', 'Teilnehmer']
    for col, header in enumerate(headers, 1):
        cell = ws.cell(row=1, column=col, value=header)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = header_alignment
        cell.border = thin_border
    
    # Data
    for row, event in enumerate(events, 2):
        try:
            dt = datetime.fromisoformat(event['date'])
            weekday = DAYS_DE[dt.weekday()]
            date_formatted = dt.strftime('%d.%m.%Y')
        except:
            weekday = '-'
            date_formatted = event['date']
        
        # Calculate duration
        try:
            start_parts = event['start_time'].split(':')
            end_parts = event['end_time'].split(':')
            start_mins = int(start_parts[0]) * 60 + int(start_parts[1])
            end_mins = int(end_parts[0]) * 60 + int(end_parts[1])
            duration = end_mins - start_mins
        except:
            duration = 0
        
        row_data = [
            date_formatted,
            weekday,
            event['start_time'],
            event['end_time'],
            duration,
            event.get('title', 'Coaching'),
            lecturer_dict.get(event['lecturer_id'], '-'),
            participant_dict.get(event['participant_id'], '-')
        ]
        
        for col, value in enumerate(row_data, 1):
            cell = ws.cell(row=row, column=col, value=value)
            cell.font = cell_font
            cell.alignment = cell_alignment
            cell.border = thin_border
            
            # Alternating row colors
            if row % 2 == 0:
                cell.fill = PatternFill(start_color="F5F5F4", end_color="F5F5F4", fill_type="solid")
    
    # Column widths
    ws.column_dimensions['A'].width = 12
    ws.column_dimensions['B'].width = 12
    ws.column_dimensions['C'].width = 8
    ws.column_dimensions['D'].width = 8
    ws.column_dimensions['E'].width = 12
    ws.column_dimensions['F'].width = 20
    ws.column_dimensions['G'].width = 18
    ws.column_dimensions['H'].width = 18
    
    # Summary sheet
    ws_summary = wb.create_sheet("Zusammenfassung")
    ws_summary['A1'] = "Bildungsakademie Kiel - Terminübersicht"
    ws_summary['A1'].font = Font(bold=True, size=14)
    
    ws_summary['A3'] = "Erstellt am:"
    ws_summary['B3'] = datetime.now().strftime('%d.%m.%Y %H:%M')
    ws_summary['A4'] = "Anzahl Termine:"
    ws_summary['B4'] = len(events)
    
    # Calculate total UE (assuming 45 min = 1 UE)
    total_minutes = sum([
        (int(e['end_time'].split(':')[0]) * 60 + int(e['end_time'].split(':')[1])) -
        (int(e['start_time'].split(':')[0]) * 60 + int(e['start_time'].split(':')[1]))
        for e in events if 'start_time' in e and 'end_time' in e
    ])
    total_ue = total_minutes / 45
    
    ws_summary['A5'] = "Gesamt UE:"
    ws_summary['B5'] = f"{total_ue:.1f} UE ({total_minutes} Min)"
    
    # Save to buffer
    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    
    filename = f"termine_{datetime.now().strftime('%Y%m%d')}.xlsx"
    
    return StreamingResponse(
        buffer,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
