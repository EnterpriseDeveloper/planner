# Clarity Canvas - Bildungsträger Kalender App

## Problem Statement
Kalender-App für einen Bildungsträger mit Einzelcoaching. Verwaltung von Teilnehmern und Dozenten mit flexiblen Verfügbarkeiten, mehrere Kalender, KI-gestützte Terminvorschläge.

## User Persona
- **Primär**: Bildungsträger-Administrator
- Verwaltet Einzelcoaching-Termine zwischen Dozenten und Teilnehmern
- Benötigt Übersicht über alle Termine und Filter-Möglichkeiten

## Core Requirements (Static)
1. ✅ Dozenten-Verwaltung (Name, Farbe, Verfügbarkeiten)
2. ✅ Teilnehmer-Verwaltung (Name, Farbe, Verfügbarkeiten, Maßnahmen-Zeitraum)
3. ✅ Kalender-Ansicht (Monats-Übersicht)
4. ✅ Termine erstellen/bearbeiten/löschen
5. ✅ Dozent auf Termin austauschen
6. ✅ Mehrere Kalender erstellen
7. ✅ Filter nach Teilnehmer
8. ✅ KI-Terminvorschläge (OpenAI GPT-5.2 via Emergent Key)
9. ✅ Deutsche Sprache
10. ✅ Helles, professionelles Design

## What's Implemented (December 2025)
### Backend (FastAPI + MongoDB)
- CRUD für Dozenten, Teilnehmer, Kalender, Events
- KI-Terminvorschläge mit GPT-5.2
- Default-Verfügbarkeiten (Mo-Fr 9-17 Uhr) wenn keine definiert

### Frontend (React + Tailwind)
- Sidebar mit Tabs (Kalender, Dozenten, Teilnehmer)
- Kalender-Monatsansicht mit Events
- Modal-Dialoge für alle CRUD-Operationen
- KI-Vorschläge Modal
- Filter nach Teilnehmer und Kalender

## Tech Stack
- Backend: FastAPI, Motor (MongoDB), emergentintegrations
- Frontend: React 19, Tailwind CSS, Lucide Icons
- AI: OpenAI GPT-5.2 via Emergent Universal Key
- Database: MongoDB

## Prioritized Backlog
### P0 (Critical) - DONE
- ✅ Core CRUD Operationen
- ✅ Kalender-Ansicht
- ✅ KI-Vorschläge

### P1 (High Priority) - Next Phase
- Wochen-/Tagesansicht
- Drag & Drop für Termine
- Export (PDF/iCal)
- Wiederkehrende Termine

### P2 (Medium Priority)
- Benachrichtigungen
- Dozenten-/Teilnehmer-Ansicht (eigener Login)
- Statistiken/Reports
- Mobile-optimierte Ansicht

## Next Tasks
1. Wochen-/Tagesansicht implementieren
2. Drag & Drop für Termine
3. Export-Funktion (iCal für Kalender-Apps)
