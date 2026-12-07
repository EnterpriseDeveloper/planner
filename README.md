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

### Mitarbeiterkonten

Jedes angelegte Konto hat Zugriff auf den gemeinsamen Kalender. Konten werden über die Kommandozeile angelegt. Passwörter werden gehasht, Sitzungen laufen nach zwölf Stunden ab.

Für den Befehl müssen `CALENDAR_USER_EMAIL`, `CALENDAR_USER_NAME` und `CALENDAR_USER_PASSWORD` gesetzt sein. Beispiel in Bash mit verdeckter Passworteingabe und mindestens 14 Zeichen.

```bash
read -r -s -p "Passwort: " calendar_password; printf '\n'
CALENDAR_USER_EMAIL=team@example.com CALENDAR_USER_NAME="Kalenderteam" \
  CALENDAR_USER_PASSWORD="$calendar_password" npm run auth:create-user
unset calendar_password
```

Zum Entziehen des Zugriffs das Konto samt Sitzungen entfernen.

```sh
CALENDAR_USER_EMAIL=team@example.com npm run auth:revoke-user
```

Für reine Slot-Vorschläge ist kein KI-Schlüssel erforderlich. Mit `OPENAI_API_KEY` kann die Serveranwendung OpenAI zur Auswahl verfügbarer Termine und zur Aufbereitung von Lehrplänen verwenden.

## Prüfen

```sh
npm test
npm run typecheck
npm run build
```

Die HTTP-Integrationstests benötigen eine laufende Anwendung mit einer Testdatenbank. `CALENDAR_TEST_URL` aktiviert die Tests für anonymen Zugriff. Für die Tests mit Anmeldung zusätzlich `CALENDAR_TEST_EMAIL` und `CALENDAR_TEST_PASSWORD` eines eigens angelegten Testkontos setzen.

## Vercel und Neon

1. Den Repository-Root als Next.js-Projekt importieren. Für den ersten Test `next_js` als Preview deployen. `vercel.json` setzt Frankfurt (`fra1`) als Funktionsregion. Neon möglichst ebenfalls in Frankfurt bereitstellen.
2. In Vercel die Neon-Integration verbinden. `DATABASE_URL` ist die gepoolte Runtime-Verbindung. Prisma Migrate bevorzugt `DATABASE_URL_UNPOOLED`. Für Preview eine separate Neon-Testdatenbank mit Testdaten verwenden und die URLs für jedes Environment prüfen.
3. Je Environment einen eigenen zufälligen `BETTER_AUTH_SECRET` setzen. Bei einer Custom Domain `BETTER_AUTH_URL` auf deren HTTPS-Origin ohne Pfad setzen. Sind in Vercel die Systemvariablen verfügbar, nutzt die App ohne explizite URL die zum Environment passenden Vercel-Domains. `OPENAI_API_KEY` bleibt optional.
4. Über einen separaten Release-Schritt mit den Verbindungsdaten der Zielumgebung `npm run db:deploy` ausführen und das erste Mitarbeiterkonto mit `npm run auth:create-user` anlegen. Der Vercel-Build erzeugt den Prisma-Client und baut die App. Er führt keine Datenbankmigration aus.
5. Die Preview prüfen. `/api/health` meldet, ob die App antwortet. Anmeldung, Erstellen eines Testtermins, abrufbarer Export und Abmeldung prüfen zusätzlich den Datenbankzugriff. Erst anschließend die produktive Domain zuweisen. Ein App-Rollback erfolgt über den letzten funktionierenden Vercel-Deploy. Ein Datenbank-Restore ist ein eigener Vorgang und kann neuere Schreibvorgänge verlieren.

Für die Übernahme eines bestehenden Kalenders müssen die MongoDB-Daten vor dem Umschalten separat importiert und geprüft werden.
