# BAK Terminkalender

Der Kalender läuft als Next.js-Anwendung mit PostgreSQL und Prisma. Termine, Kalender, Teilnehmer, Dozenten, Vorschläge und Exporte verwenden die API desselben Deployments.

## Lokal starten

Voraussetzungen sind Node.js 22.12+ oder 24 und eine erreichbare PostgreSQL-Datenbank mit Unterstützung für `btree_gist`.

```sh
npm ci
cp .env.example .env
# DATABASE_URL in .env an die lokale Datenbank anpassen
npm run db:deploy
npm run dev
```

Der Kalender ist unter http://localhost:3000 erreichbar. Für reine Slot-Vorschläge ist kein KI-Schlüssel erforderlich. Mit `OPENAI_API_KEY` kann die Serveranwendung OpenAI zur Auswahl verfügbarer Termine und zur Aufbereitung von Lehrplänen verwenden.

## Prüfen

```sh
npm test
npm run typecheck
npm run build
```

Für den API-Integrationstest eine laufende Anwendung mit einer Testdatenbank verwenden.

```sh
CALENDAR_TEST_URL=http://localhost:3000 npm test
```

## Vercel und Neon

Den Repository-Root als Next.js-Projekt importieren. Die Neon-Integration stellt `DATABASE_URL` für die Anwendung und `DATABASE_URL_UNPOOLED` für Migrationen bereit. Die Vorschau an eine separate Testdatenbank anschließen. `npm run db:deploy` pro Zielumgebung mit den jeweiligen Datenbank-Zugangsdaten ausführen.

Dieser Stand enthält keine Anmeldung und keinen Import bestehender MongoDB-Daten. Für eine öffentlich erreichbare Installation muss der Zugriff auf die Anwendung und auf die API geschützt werden.
