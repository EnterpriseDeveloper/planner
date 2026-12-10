# BAK Terminkalender

Der Kalender läuft als Next.js-Anwendung mit PostgreSQL und Prisma. Termine, Kalender, Teilnehmer, Dozenten, Vorschläge und Exporte verwenden die API desselben Deployments.

## Lokal starten

Voraussetzungen sind Node.js 22.12+ oder 24 und PostgreSQL mit Unterstützung für `btree_gist`.

```sh
npm ci
cp .env.example .env
openssl rand -hex 32
# DATABASE_URL anpassen und den erzeugten Wert als BETTER_AUTH_SECRET in .env speichern
npm run db:deploy
npm run dev
```

Der Kalender ist unter http://localhost:3000 erreichbar. Bei einem anderen Port oder Host muss `BETTER_AUTH_URL` der aufgerufenen URL entsprechen.

### Rollen und Standorte

- Administratoren verwalten alle Standorte. Administratorenkonten werden über die Kommandozeile angelegt.
- Partner verwalten die Kalenderdaten ihres zugeordneten Standorts. Administratoren legen Partnerkonten in der Seitenleiste unter **Standorte → Partner** an.
- Dozenten sehen ihre eigenen Termine in einer Tages- und Wochenansicht. Die E-Mail und das Passwort für den Zugang können im Dozentenformular des jeweiligen Standorts hinterlegt werden. Leeren des E-Mail-Felds entzieht den Zugang und beendet bestehende Sitzungen.

Passwörter werden gehasht. Sitzungen laufen nach zwölf Stunden ab. Geänderte oder deaktivierte Partnerkonten verlieren ihre bisherigen Sitzungen.

Für den Befehl müssen `CALENDAR_USER_EMAIL`, `CALENDAR_USER_NAME` und `CALENDAR_USER_PASSWORD` gesetzt sein. In Vercel Preview (Stage) und Production gilt ein Minimum von 8 Zeichen, lokal sind es 14. Bei der Kontoanlage vom lokalen Terminal für eine entfernte Datenbank den Zielwert `CALENDAR_TARGET_ENV=preview` bzw. `CALENDAR_TARGET_ENV=production` setzen. Beispiel für Stage in Bash, nachdem die Verbindungsdaten der Stage-Datenbank gesetzt wurden.

```bash
read -r -s -p "Passwort: " calendar_password; printf '\n'
CALENDAR_TARGET_ENV=preview CALENDAR_USER_EMAIL=team@example.com CALENDAR_USER_NAME="Kalenderteam" \
  CALENDAR_USER_PASSWORD="$calendar_password" npm run auth:create-user
unset calendar_password
```

Zum Entziehen des Zugriffs das Konto samt Sitzungen entfernen.

```sh
CALENDAR_USER_EMAIL=team@example.com npm run auth:revoke-user
```

Unter **Verwaltung → Standorte** weist die Aktion **Bestehende Einträge dem Hauptstandort zuordnen** alle Einträge ohne Standort dem Hauptstandort zu. Falls erforderlich, legt sie dafür **BAK Zentrale-Kiel** an. Einträge mit bestehender Zuordnung behalten ihren Standort.

Räume und Kalender werden unter **Verwaltung** angelegt. Kalender lassen sich ausblenden und Termine in einen anderen Kalender am selben Standort kopieren. Eine Kopie am gleichen Tag übernimmt Zeiten und Inhalte. Beim Kopieren mit Datumsverschiebung können Teilnehmer, Dozenten und Räume übernommen werden, sofern die Zielzeiten frei sind.

Bei **Serientermine** erhält jeder gewählte Wochentag eine eigene Startzeit. Die Vorschau zeigt Konflikte und erlaubt die Auswahl der zu speichernden Termine. PostgreSQL verhindert Überschneidungen pro Teilnehmer, Dozent und Raum.

Die manuelle KI-Planung berechnet die Terminanzahl anhand der Termine pro Woche, einer ausdrücklich angegebenen Anzahl oder des UE-Budgets. Für reine Slot-Vorschläge ist kein KI-Schlüssel erforderlich. Mit `OPENAI_API_KEY` kann die Serveranwendung Freitextbefehle interpretieren, verfügbare Termine priorisieren und Lehrplantext aufbereiten.

## Prüfen

```sh
npm test
npm run typecheck
npm run build
```

Die HTTP-Integrationstests benötigen eine laufende Anwendung mit einer Testdatenbank. `CALENDAR_TEST_URL` aktiviert die Tests für anonymen Zugriff. Für die Tests mit Anmeldung zusätzlich `CALENDAR_TEST_EMAIL` und `CALENDAR_TEST_PASSWORD` eines eigens angelegten Testkontos setzen.

Für einen Test der Freitext-Integration ohne externe Aufrufe die gebaute Anwendung mit `OPENAI_API_KEY=local-only-stub node --import ./tests/fixtures/openai-stub.mjs node_modules/next/dist/bin/next start` starten. Danach die HTTP-Tests mit `CALENDAR_TEST_OPENAI_STUB=1 npm test` ausführen.

## Vercel und Neon

1. Den Repository-Root als Next.js-Projekt importieren. Für den ersten Test `next_js` als Preview deployen. `vercel.json` setzt Frankfurt (`fra1`) als Funktionsregion. Neon möglichst ebenfalls in Frankfurt bereitstellen.
2. In Vercel die Neon-Integration verbinden. `DATABASE_URL` ist die gepoolte Runtime-Verbindung. Prisma Migrate bevorzugt `DATABASE_URL_UNPOOLED`. Für Preview eine separate Neon-Testdatenbank mit Testdaten verwenden und die URLs für jedes Environment prüfen.
3. Je Environment einen eigenen zufälligen `BETTER_AUTH_SECRET` setzen. Bei einer Custom Domain `BETTER_AUTH_URL` auf deren HTTPS-Origin ohne Pfad setzen. Sind in Vercel die Systemvariablen verfügbar, nutzt die App ohne explizite URL die zum Environment passenden Vercel-Domains. `OPENAI_API_KEY` bleibt optional.
4. Über einen separaten Release-Schritt mit den Verbindungsdaten der Zielumgebung `npm run db:deploy` ausführen und das erste Mitarbeiterkonto mit `npm run auth:create-user` anlegen. Der Vercel-Build erzeugt den Prisma-Client und baut die App. Er führt keine Datenbankmigration aus.
5. Die Preview prüfen. `/api/health` meldet, ob die App antwortet. Anmeldung, Erstellen eines Testtermins, abrufbarer Export und Abmeldung prüfen zusätzlich den Datenbankzugriff. Erst anschließend die produktive Domain zuweisen. Ein App-Rollback erfolgt über den letzten funktionierenden Vercel-Deploy. Ein Datenbank-Restore ist ein eigener Vorgang und kann neuere Schreibvorgänge verlieren.

## Bestehende Daten aus MongoDB übernehmen

Die Sammlungen mit MongoDB Database Tools exportieren. Die folgenden Befehle erwarten eine geschützte MongoDB-Konfigurationsdatei mit den Zugangsdaten und dem Datenbanknamen in der URI.

```sh
umask 077
mkdir -p /path/to/private/calendar-export
for collection in locations rooms lecturers participants calendars programs events; do
  mongoexport --config=/path/to/private/mongoexport.yml \
    --collection="$collection" --jsonFormat=relaxed \
    --out="/path/to/private/calendar-export/$collection.json"
done
```

Der Import liest NDJSON oder JSON-Arrays und verwendet die fachlichen UUIDs aus `id`. Die fünf ursprünglichen Sammlungen benötigen auch im leeren Zustand eine Exportdatei. `locations.json` und `rooms.json` sind für ältere Exporte ohne Standort- oder Raumdaten optional. Bei fehlenden Standortfeldern übernimmt der Import eine eindeutige Zuordnung aus den verknüpften Datensätzen. Widersprüchliche Zuordnungen und doppelte Buchungen müssen vor dem Import bereinigt werden. Die Exporte enthalten personenbezogene Daten und gehören außerhalb des Repositories.

```sh
npm run db:import-mongodb -- /path/to/private/calendar-export --check
npm run db:deploy
npm run db:import-mongodb -- /path/to/private/calendar-export --dry-run
npm run db:import-mongodb -- /path/to/private/calendar-export --apply
```

`--check` prüft IDs, Referenzen, Zeitfelder und Terminüberschneidungen ohne Datenbank. `--dry-run` prüft zusätzlich die PostgreSQL-Constraints und rollt alle Änderungen zurück. `--apply` schreibt alle bereitgestellten Sammlungen in einer Transaktion und gibt die Anzahl je Sammlung aus. Vorhandene Datensätze werden nicht überschrieben; bei doppelten UUIDs oder Konflikten wird der gesamte Import abgebrochen. Die Verbindung richtet sich nach `DATABASE_URL_UNPOOLED` oder `DATABASE_URL`. Der Import verarbeitet den Export im Arbeitsspeicher.

Zuerst mit einer separaten Testdatenbank prüfen. Für den finalen Wechsel MongoDB sichern, Schreibvorgänge pausieren und alle Sammlungen erneut exportieren. Nach dem Import die Anzahlen und Stichproben mit der Quelle vergleichen. Administrator-, Partner- und Dozentenzugänge werden separat angelegt. Die Passwort-Hashes aus MongoDB bleiben in der Quelle.

## Genehmigte Unterrichtseinheiten

Eine UE entspricht 45 Minuten. Die Terminplanung verwendet zuerst die eingegebenen genehmigten UE, danach die Gesamt-UE der gewählten Maßnahme. Die bewilligte Zeit wird auf ganze Termine der gewählten Dauer abgerundet. Bei mehreren Dozenten gilt das Budget für den gesamten Vorschlag. Themen aus einer strukturierten Maßnahme werden proportional zu ihren vorgesehenen UE verteilt.
