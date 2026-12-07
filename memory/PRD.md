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
8. ✅ KI-Terminvorschläge (OpenAI GPT-5.2)
9. ✅ Deutsche Sprache
10. ✅ Helles, professionelles Design

## Implementiert

- Kalender in Monats-, Wochen- und Tagesansicht mit Terminverwaltung und Teilnehmerfilter.
- Teilnehmer, Dozenten, Kalender, Maßnahmen und Verfügbarkeiten.
- Terminvorschläge mit oder ohne OpenAI sowie PDF- und Excel-Export.
- Anmeldung für Mitarbeiter und serverseitiger Zugriffsschutz.

## Tech Stack

- Next.js App Router, React, Tailwind CSS und Lucide Icons
- PostgreSQL mit Prisma
- OpenAI für optionale Terminvorschläge
- MongoDB-Import für Bestandsdaten

## Prioritized Backlog
### P0 (Critical) - DONE
- ✅ Core CRUD Operationen
- ✅ Kalender-Ansicht
- ✅ KI-Vorschläge

### P1 (High Priority) - Next Phase
- Drag & Drop für Termine
- iCal-Export
- Wiederkehrende Termine

### P2 (Medium Priority)
- Benachrichtigungen
- Dozenten-/Teilnehmer-Ansicht (eigener Login)
- Statistiken/Reports
- Mobile-optimierte Ansicht

## Next Tasks
1. Drag & Drop für Termine
2. iCal-Export für Kalender-Apps
