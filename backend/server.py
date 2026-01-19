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

class Lecturer(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    color: str = "#6366F1"
    availabilities: List[Availability] = []
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class LecturerCreate(BaseModel):
    name: str
    color: Optional[str] = "#6366F1"
    availabilities: List[Availability] = []

class Participant(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    color: str = "#EC4899"
    availabilities: List[Availability] = []
    program_start: Optional[str] = None  # ISO date string
    program_end: Optional[str] = None    # ISO date string
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ParticipantCreate(BaseModel):
    name: str
    color: Optional[str] = "#EC4899"
    availabilities: List[Availability] = []
    program_start: Optional[str] = None
    program_end: Optional[str] = None

class Event(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    date: str  # ISO date string "2024-01-15"
    start_time: str  # "09:00"
    end_time: str    # "10:00"
    lecturer_id: str
    participant_id: str
    calendar_id: Optional[str] = None  # Optional: belongs to a specific calendar
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class EventCreate(BaseModel):
    title: str
    date: str
    start_time: str
    end_time: str
    lecturer_id: str
    participant_id: str
    calendar_id: Optional[str] = None

class EventUpdate(BaseModel):
    title: Optional[str] = None
    date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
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
    lecturer_id: str
    duration_minutes: int = 60
    sessions_count: int = 1
    start_date: str  # ISO date "2024-01-15"
    end_date: str    # ISO date "2024-03-15"

class AIScheduleSuggestion(BaseModel):
    date: str
    start_time: str
    end_time: str
    lecturer_id: str
    participant_id: str
    reason: str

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

@api_router.post("/ai/schedule-suggestions")
async def get_ai_schedule_suggestions(request: AIScheduleRequest):
    """Use AI to suggest optimal scheduling based on availabilities"""
    
    # Get participant and lecturer
    participant = await db.participants.find_one({"id": request.participant_id}, {"_id": 0})
    if not participant:
        raise HTTPException(status_code=404, detail="Teilnehmer nicht gefunden")
    
    lecturer = await db.lecturers.find_one({"id": request.lecturer_id}, {"_id": 0})
    if not lecturer:
        raise HTTPException(status_code=404, detail="Dozent nicht gefunden")
    
    # Get existing events for both
    existing_events = await db.events.find({
        "$or": [
            {"participant_id": request.participant_id},
            {"lecturer_id": request.lecturer_id}
        ],
        "date": {"$gte": request.start_date, "$lte": request.end_date}
    }, {"_id": 0}).to_list(10000)
    
    # Calculate available slots
    available_slots = get_available_slots(
        participant, lecturer, existing_events,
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
                reason="Verfügbarer Zeitslot basierend auf gemeinsamer Verfügbarkeit"
            ))
        return {"suggestions": suggestions}
    
    # Prepare prompt for AI
    slots_text = "\n".join([
        f"- {s['date']} von {s['start_time']} bis {s['end_time']}"
        for s in available_slots[:50]  # Limit for context
    ])
    
    prompt = f"""Du bist ein Assistent für die Terminplanung eines Bildungsträgers.

Teilnehmer: {participant['name']}
Dozent: {lecturer['name']}
Anzahl benötigter Termine: {request.sessions_count}
Dauer pro Termin: {request.duration_minutes} Minuten

Verfügbare Zeitslots:
{slots_text}

Wähle die besten {request.sessions_count} Termine aus und begründe kurz warum. 
Bevorzuge:
- Regelmäßige Abstände zwischen Terminen
- Vormittags-Termine wenn möglich
- Vermeidung von Terminen direkt hintereinander

Antworte im Format:
TERMIN: YYYY-MM-DD, HH:MM-HH:MM | Begründung
"""

    try:
        chat = LlmChat(
            api_key=api_key,
            session_id=f"schedule-{uuid.uuid4()}",
            system_message="Du bist ein hilfreicher Terminplanungs-Assistent."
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
                    reason = parts[1].strip() if len(parts) > 1 else "KI-Empfehlung"
                    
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
                        reason=reason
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
