# Umsetzungsplan: LUMIRA ohne MagicMirror

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** LUMIRA zeigt seine 11 Module mit einem eigenen kleinen Dienst und Chromium an. Ein Gerät mit MagicMirror lässt sich umschalten und jederzeit zurückschalten.

**Architecture:** Der neue Dienst `lumira-anzeige` lädt die Module unverändert, liefert die Seite aus und verteilt Nachrichten (Server-Sent Events hin, POST zurück). Er liest dieselbe `config.js`, die das Portal heute für MagicMirror erzeugt. Dadurch bekommen beide Anzeigen dieselben Daten, und der Rückweg bleibt einfach.

**Tech Stack:** Node.js ab 20, Express 4, systemd, Chromium, labwc, `node --test`

**Spec:** [eigene-anzeige.md](eigene-anzeige.md)

## Was passiert mit einem MagicMirror, der schon läuft?

**Es geht nichts verloren, und der Rückweg bleibt offen.** Der Ordner
`~/MagicMirror` wird beim Umschalten weder gelöscht noch verändert. Nur sein
Autostart wird abgeschaltet.

| Ausgangslage | Was passiert | Was bleibt |
|---|---|---|
| **LUMIRA läuft schon auf MagicMirror** (Familien-Spiegel) | `umschalten.sh neu` hält MagicMirror an und startet die neue Anzeige. Meldet sie sich nicht innerhalb von 90 Sekunden, schaltet das Skript von selbst zurück. | Alle Einstellungen, Termine, Bilder und der Familienplan. Sie liegen in `~/.lumira`, nicht in MagicMirror. Auch die Alarm-Adresse bleibt gleich. |
| **MagicMirror ohne LUMIRA** (selbst eingerichtet) | Das Skript nennt fremde Module, die danach fehlen, und macht erst nach Bestätigung weiter. Termine, Standort und Nachrichten müssen im Portal neu eingetragen werden. | Der alte Spiegel samt `config.js`. |
| **Neue SD-Karte** | Die alte Karte bleibt unberührt. Einstellungen kommen über eine Sicherung aus dem Portal mit (Etappe E). | Die alte Karte ist der Rückweg: einstecken, fertig. |

**Beide gleichzeitig auf einem Gerät geht nicht.** Sie brauchen dieselben
Anschlüsse (8080, 8090, 8091), und beide würden dieselben Zustandsdateien
schreiben. Deshalb gilt immer: entweder alt oder neu.

**Während des Umschaltens** kommt kein Alarm auf den Bildschirm, voraussichtlich
ein bis zwei Minuten lang. Nur umschalten, wenn der Melder in Reichweite ist.

## So testen wir

| Etappe | Wo | Risiko für den Familien-Spiegel |
|---|---|---|
| **A** Messen | Pi 3 und Pi 5 mit eigener SD-Karte | keins |
| **B** Anzeige bauen | PC, danach die Test-Karte aus A | keins |
| **C** Umschalten | erst Test-Karte, dann Familien-Spiegel für 7 Tage | klein, Rückweg per Befehl |
| **D–F** Video, SD-Karte, Updates | Pi 5 | keins |

Ohne Pi 5 können A bis C auf dem Pi 3 beginnen. Vor dem Verkauf muss A auf dem
Pi 5 nachgeholt werden.

## Global Constraints

- Raspberry Pi OS Lite, 64-Bit (Debian 13). Verkauf auf dem Pi 5, Test auf dem Pi 3.
- Überall höchstens 30 Bilder pro Sekunde.
- Die 11 Module unter `modules/` bleiben unverändert. Einzige Ausnahme: Task 4 darf das Live-Bild in `MMM-LumiraStatus` anpassen.
- Alarm-Adresse bleibt Port 8090, Portal bleibt Port 8092 und ein eigener Dienst.
- `lumira-anzeige` lauscht nur auf `127.0.0.1:8080`. MagicMirror war im ganzen Heimnetz offen.
- `~/MagicMirror` wird nie gelöscht. Beschrieben wird dort nur die `config.js`, und nur beim Zurückschalten, mit Sicherung und nur wenn LUMIRA sie erzeugt hat.
- Keine Zugangsdaten, Kalender-Adressen oder echten Namen in Tests, Logs und Commits.
- Texte für Nutzer auf Deutsch. Tests mit `node --test`, wie im Portal.

## Abweichung vom Konzept

Die `config.js` bleibt als Übergabedatei bestehen. Das Konzept wollte sie
abschaffen. Sie ist aber die kleinste Schnittstelle: Portal und
`generate-config.js` bleiben, wie sie sind, und der Rückweg braucht keine
Umrechnung. Bei manchen Einstellungen startet die Anzeige deshalb kurz neu
(Ziel: unter 5 Sekunden).

## Review Focus

- **Speichern während eines Alarms:** Die Alarmkarte bleibt stehen, die Seite lädt erst danach neu (Test in Task 3).
- **Ein Modul ist kaputt:** Die anderen zehn laufen weiter, vor allem der Alarm (Test in Task 2).
- **Ein Alarm kommt an, während die Seite gerade lädt:** Er wird nachgeliefert (Test in Task 2).
- **Anschluss 8080 ist noch belegt**, weil MagicMirror unter anderem Namen läuft: Das Umschalten bricht mit klarer Meldung ab und lässt alles beim Alten (Test in Task 6).
- **Stromausfall mitten im Umschalten:** Nach dem Start läuft genau eine Anzeige (Test in Task 6).

---

## Etappe A: Messen

### Task 1: Messpaket

**Files:**
- Create: `messen/index.html`, `messen/messen.sh`, `messen/README.md`
- Move: `concept/feuerwerk/feuerwerk.js` → `messen/feuerwerk.js`; `concept/feuerwerk/index.html` geht in `messen/index.html` auf
- Modify: `concept/eigene-anzeige.md` (Verweise auf das Feuerwerk)

**Interfaces:**
- Produces: `messen/index.html?szene=alltag|video|youtube|feuerwerk[&sparsam][&v=<YouTube-ID>]`; `messen.sh <szene> [minuten=10]` schreibt `ergebnis/<modell>-<szene>.csv` mit den Spalten `zeit;cpu_prozent;ram_mb;temp_c;gedrosselt`

- [x] **Step 1:** `messen/index.html` bauen. Jede Szene außer `youtube` (fremde Seite, dort zählt das Auge) zeigt unten Bilder pro Sekunde und die längste Pause, `alltag` nur während der Überblendung, bei `video` zusätzlich verlorene Bilder aus `getVideoPlaybackQuality()`. `alltag` zeigt eine Uhr mit Sekunden, drei Kacheln und alle 10 Sekunden eine Überblendung.
- [x] **Step 2:** `messen.sh` bauen. Alle 5 Sekunden eine Zeile aus `/proc/stat`, `/proc/meminfo`, `vcgencmd measure_temp` und `vcgencmd get_throttled`. Fehlt das Testvideo, erzeugt es `ffmpeg` selbst: `testsrc2`, H.264, 30 Bilder, 720p und 1080p, 60 Sekunden.
- [x] **Step 3:** Am PC prüfen: Jede Szene öffnen. Erwartet: `feuerwerk` meldet 28 bis 31 Bilder, die Konsole ist leer.
- [x] **Step 4:** `README.md` als Anleitung in Einzelschritten: Karte mit Pi OS Lite beschreiben, `chromium`, `labwc`, `cage`, `wlr-randr`, `grim` und `ffmpeg` installieren, Szenen starten, Ergebnisse zurückkopieren.
- [x] **Step 5:** Commit: `Messpaket für Pi 3 und Pi 5`

### Messung auf dem Gerät (gemeinsam)

- [ ] Je Gerät alle vier Szenen à 10 Minuten mit `labwc`. Mit `cage` nur `video` und `youtube`.
- [ ] `wlr-randr` zeigt, ob der Monitor 30 Hz anbietet. Wenn ja: Szene `alltag` damit wiederholen und prüfen, ob der Browser wirklich nur 30 Bilder zeichnet.
- [ ] Mauszeiger unsichtbar? Drehung ins Hochformat, Ton über HDMI und Bildschirmfoto mit `grim` je einmal prüfen.
- [ ] Tabelle in `messen/ERGEBNIS.md` eintragen.

**Weiter mit B, wenn** `alltag` auf dem Pi 3 ohne sichtbares Ruckeln läuft. Sonst zuerst besprechen.
**Entschieden wird hier:** labwc oder cage, YouTube ja oder nein, 2 GB oder mehr, Lüfter ja oder nein, Bildrate am Monitor oder einzeln begrenzt.

---

## Etappe B: Die neue Anzeige

### Task 2: Dienst, der die Module lädt

**Files:**
- Create: `lumira-anzeige/package.json`, `lumira-anzeige/server.js`, `lumira-anzeige/lib/module-laden.js`, `lumira-anzeige/ersatz/node_helper/index.js`
- Test: `lumira-anzeige/test/server.test.js`

**Interfaces:**
- Consumes: `config/config.js` mit `modules: [{ module, position?, config? }]` aus `lumira-portal/lib/generate-config.js`
- Produces:
  - `ladeModule({ config, modulDir, app, senden }) → { module, helfer, fehler }`; `fehler` ist `[{ modul, meldung }]`
  - `starte({ root, port = 8080 }) → Promise<{ server, beenden() }>`
  - `GET /module.json`; `GET /ereignisse` (SSE, erste Nachricht `{ "start": "<Kennung>" }`, danach `[modul, name, daten]`); `POST /an/:modul` mit `{ n, p }`
  - `GET /gesund` → `{ ok, seiten, module, fehler }`
  - Ist keine Seite verbunden, hebt der Dienst Nachrichten bis zu 60 Sekunden auf und liefert sie nach, sobald die Seite `POST /bereit` meldet
  - `POST /neu-laden` beendet den Dienst mit Code 75, systemd startet ihn neu

Ordner auf dem Gerät: `~/lumira-anzeige/{config,modules,public}`. `NODE_PATH` zeigt auf `node_modules` und `ersatz`, damit `require("node_helper")` ohne Eingriff in die Module klappt. Abhängigkeiten: `express`, `body-parser`, `qrcode`. Module ohne Ordner, zum Beispiel `alert` und `updatenotification` aus MagicMirror, werden still übersprungen.

- [ ] **Step 1: Tests schreiben**, mit zwei kleinen Test-Modulen in einem Temp-Ordner:

```js
test("lädt Module und überspringt die von MagicMirror", async () => {
  const j = await get("/module.json");
  assert.deepEqual(j.map((m) => m.module), ["MMM-Gut"]);
});
test("ein kaputtes Modul stoppt die anderen nicht", async () => {
  const g = await get("/gesund");
  assert.equal(g.module, 1);
  assert.equal(g.fehler[0].modul, "MMM-Kaputt");
});
test("Nachricht geht zum Modul und zurück", async () => {
  await post("/an/MMM-Gut", { n: "PING", p: 1 });
  assert.deepEqual(await naechstesEreignis(), ["MMM-Gut", "PONG", 1]);
});
test("Nachricht ohne verbundene Seite wird nachgeliefert", async () => {
  seiteTrennen();
  await post("/an/MMM-Gut", { n: "PING", p: 2 });
  await seiteVerbinden(); // meldet /bereit
  assert.deepEqual(await naechstesEreignis(), ["MMM-Gut", "PONG", 2]);
});
test("lauscht nur auf dem Gerät selbst", () => {
  assert.equal(server.address().address, "127.0.0.1");
});
```

- [ ] **Step 2:** `cd lumira-anzeige && npm test`. Erwartet: FAIL, `server.js` fehlt.
- [ ] **Step 3:** `module-laden.js`, `server.js` und `ersatz/node_helper/index.js` bauen. Laden und `start()` jedes Moduls einzeln absichern. Fehler aus `socketNotificationReceived` nur ins Log.
- [ ] **Step 4:** `npm test`. Erwartet: PASS.
- [ ] **Step 5:** Commit: `lumira-anzeige: Dienst lädt die Module ohne MagicMirror`

### Task 3: Die Seite im Browser

**Files:**
- Create: `lumira-anzeige/public/index.html`, `public/anzeige.js`, `public/anzeige.css`, `public/schriften/` (Roboto und Roboto Condensed als woff2 mit Lizenz)
- Test: `lumira-anzeige/test/anzeige.test.js`

**Interfaces:**
- Consumes: die Adressen aus Task 2
- Produces: `window.Module.register(name, def)`, `window.MM.getModules()` mit `enumerate`, `window.Log`. Je Modul: `file`, `hide`, `show`, `updateDom`, `sendNotification`, `sendSocketNotification`, `identifier`, `config`, `data`. Mehr benutzen die 11 Module nicht. Für die Tests exportiert `anzeige.js` außerdem `neuLadenErlaubt(alarmZustand) → boolean` und `sperren(modul, schluessel, an) → sichtbar`.

- [ ] **Step 1: Tests schreiben:**

```js
test("während eines Alarms wird nicht neu geladen", () => {
  assert.equal(neuLadenErlaubt(0), true);   // Familie
  for (const z of [1, 2, 3]) assert.equal(neuLadenErlaubt(z), false); // Alarm, Einsatz, Rückkehr
});
test("Modul bleibt aus, solange noch eine Sperre besteht", () => {
  const m = { locks: new Set() };
  sperren(m, "alarm", true); sperren(m, "ambient", true);
  assert.equal(sperren(m, "alarm", false), false);
  assert.equal(sperren(m, "ambient", false), true);
});
```

- [ ] **Step 2:** `npm test`. Erwartet: FAIL.
- [ ] **Step 3:** Seite bauen. In den Kopf gehört `<meta name="google" content="notranslate">`, sonst blendet Chromium ein Übersetzungsfenster ein (im Container gesehen, `--disable-features=Translate` half nicht). Bereiche und Ränder von MagicMirror nachbilden (Rand 60 px, Klassen `region`, `container`, `module`, `module-content`, alle verwendeten Positionen einschließlich `fullscreen_above`). POST-Nachrichten je Seite nacheinander senden, damit die Reihenfolge stimmt. Verbindung weg: von selbst neu verbinden. Neue Startkennung: neu laden, sobald `neuLadenErlaubt` es zulässt. Den Zustand liefert `APAGER_STATE`. Sind alle Module gestartet, `POST /bereit` senden.
- [ ] **Step 4:** `npm test`. Erwartet: PASS.
- [ ] **Step 5: Vergleich Bild für Bild am PC.** MagicMirror und neue Anzeige nacheinander mit derselben erfundenen Konfiguration bei 1080 × 1920 fotografieren: Alltag Classic, Alltag Free, Alarm, Einsatz, Rückkehr, Klingel, Diashow, Setup-Hinweis. Erwartet: keine Kachel an anderer Stelle, gleiche Schrift.
- [ ] **Step 6:** Commit: `lumira-anzeige: Seite mit allen 11 Modulen`

### Task 4: Browser im Vollbild, Wächter und Live-Bild

**Files:**
- Create: `lumira-anzeige/bin/start-bildschirm.sh`, `lumira-anzeige/bin/waechter.js`, `lumira-anzeige/systemd/lumira-anzeige.service`, `lumira-anzeige/systemd/lumira-bildschirm.service`
- Test: `lumira-anzeige/test/waechter.test.js`

**Interfaces:**
- Consumes: `GET /gesund`
- Produces: `createWaechter({ seiten, neustart, grenze = 4 })` mit `pruefen()`, alle 30 Sekunden aufgerufen; Dienste `lumira-anzeige` und `lumira-bildschirm`

- [ ] **Step 1: Test schreiben:**

```js
test("startet den Browser nach 2 Minuten ohne Seite neu, nicht vorher", async () => {
  let neustarts = 0, seiten = 0;
  const w = createWaechter({ seiten: async () => seiten, neustart: () => neustarts++ });
  for (let i = 0; i < 3; i++) await w.pruefen();
  assert.equal(neustarts, 0);
  await w.pruefen();
  assert.equal(neustarts, 1);
  seiten = 1; for (let i = 0; i < 9; i++) await w.pruefen();
  assert.equal(neustarts, 1);
});
```

- [ ] **Step 2:** `npm test`. Erwartet: FAIL. Danach `waechter.js` bauen, erwartet: PASS.
- [ ] **Step 3:** `start-bildschirm.sh` bauen. Ist `graphical.target` das Startziel, nutzt es die vorhandene Desktop-Sitzung (`wayland-0`). Sonst startet es das in A gewählte Fensterprogramm. Bildrate und Drehung stehen in `~/.lumira/bildschirm.conf`. Chromium läuft mit `--kiosk`, `--autoplay-policy=no-user-gesture-required`, `--noerrdialogs` und eigenem Profilordner. Der Mauszeiger darf nicht zu sehen sein, auch ohne angeschlossene Maus prüfen.
- [ ] **Step 4:** Dienste anlegen, beide mit `Restart=always`, als normaler Benutzer. `lumira-bildschirm` hängt an `lumira-anzeige` (`BindsTo`, `After`). `lumira-bildschirm` bekommt `PAMName=login` und `TTYPath=/dev/tty1`.
- [ ] **Step 5:** Auf der Test-Karte prüfen: Strom aus und an. Erwartet: Bild ohne Eingriff da. `pkill chromium`: Bild kommt wieder. Live-Bild im Portal zeigt den Bildschirm (`screenshot.js` nutzt dann den vorhandenen Weg über `grim`). Achtung: Unter Debian 13 kann `grim` kein JPEG („jpeg support disabled“, im Container geprüft). Schlägt JPEG fehl, dort PNG aufnehmen und als `image/png` ausliefern, mit Test in `mirror-screenshot.test.js`.
- [ ] **Step 6:** Commit: `lumira-anzeige: Vollbild-Start mit Wächter`

---

## Etappe C: Umschalten und zurück

### Task 5: Portal kennt die aktive Anzeige

**Files:**
- Create: `lumira-portal/lib/anzeige.js`
- Modify: `lumira-portal/server.js` (`MM_CONFIG_PATH`, `MM_PORT`, `restartMagicMirror`, `restart` im Updater)
- Test: `lumira-portal/test/anzeige.test.js`

**Interfaces:**
- Produces: `aktiveAnzeige({ lumiraHome, home }) → { art: "neu" | "alt", root, configPath, port }`, gelesen aus `~/.lumira/anzeige.json` (`{ "aktiv": "neu" }`); `neustarten(anzeige) → Promise<void>`

- [ ] **Step 1: Tests schreiben:** Datei fehlt oder ist kaputt → `art === "alt"`, `root` endet auf `MagicMirror`. `{ "aktiv": "neu" }` → `root` endet auf `lumira-anzeige`. `neustarten` ruft bei `neu` `POST /neu-laden` auf, bei `alt` `pm2 restart MagicMirror`. `LUMIRA_MM_CONFIG` gewinnt nur bei `alt`.
- [ ] **Step 2:** `cd lumira-portal && npm test`. Erwartet: neue Tests FAIL, alle bisherigen PASS.
- [ ] **Step 3:** Bauen. `updates.js` bleibt unverändert: Ohne `.git` im neuen Ordner verschwindet der MagicMirror-Eintrag von selbst.
- [ ] **Step 4:** `npm test`. Erwartet: alle PASS.
- [ ] **Step 5:** Commit: `Portal: arbeitet mit alter und neuer Anzeige`

### Task 6: Umschalter mit automatischem Zurück

**Files:**
- Create: `lumira-anzeige/bin/umschalten.sh`, `lumira-anzeige/bin/fremde-module.js`
- Modify: `install.sh` (neue Anzeige nach `~/lumira-anzeige` kopieren, auch bei `--update`; auf Geräten ohne MagicMirror gleich `neu` eintragen; MagicMirror nur noch mit `--mit-magicmirror` neu installieren)
- Modify: `lumira-anzeige/systemd/lumira-anzeige.service` (`ExecCondition=umschalten.sh abgleichen`)
- Test: `lumira-anzeige/test/umschalten.test.js` (mit nachgebautem `pm2`, `systemctl` und `sudo` im `PATH`; am PC über Git Bash)

**Interfaces:**
- Consumes: `generate-config-cli.js --out=<datei>`, `sync-alarm-sound-cli.js --mm-root=<ordner>`, `GET /gesund`
- Produces: `umschalten.sh neu [--ja] | alt | status | abgleichen`; `fremdeModule(configPath) → string[]` (alles außer den 11 eigenen und den Standardmodulen von MagicMirror)

**Eine Datei entscheidet:** `~/.lumira/anzeige.json`. `abgleichen` stellt den
Rest danach ein und läuft auch bei jedem Start. Bei `neu` nimmt es MagicMirror
aus pm2 (`pm2 save --force`) und meldet 0. Name und
Startskript des alten Eintrags merkt es sich vorher in `anzeige.json`. Bei `alt`
trägt es genau diesen Eintrag wieder ein und meldet 1, dann bleibt der neue Dienst aus.
So führt auch ein Stromausfall mitten im Wechsel zu genau einer Anzeige.

- **`neu`:** fremde Module nennen und bestätigen lassen → Konfiguration und
  Alarmton in den neuen Ordner schreiben → `anzeige.json` auf `neu` →
  `abgleichen` → prüfen, ob 8080, 8090 und 8091 frei sind → neue Dienste und
  Portal starten → bis zu 90 Sekunden auf `/gesund` mit `seiten ≥ 1` warten.
  Klappt etwas davon nicht: `alt`.
- **`alt`:** neue Dienste anhalten → `config.js` von MagicMirror sichern und neu
  schreiben, aber **nur wenn LUMIRA sie erzeugt hat** (Kopfzeile „Automatisch
  erzeugt von lumira-portal“). Eine selbst geschriebene bleibt unberührt.
  → `anzeige.json` auf `alt` → `abgleichen` → Portal neu starten.

- [ ] **Step 1: Tests schreiben:**
  - `neu` mit gesunder Anzeige: `anzeige.json` steht auf `neu`, der Ordner `MagicMirror` ist Datei für Datei unverändert.
  - `neu` ohne Lebenszeichen (Wartezeit per `LUMIRA_WARTEN=2`): Rückgabe 1, `anzeige.json` steht auf `alt`, pm2 wurde wieder gestartet.
  - `alt` bei selbst geschriebener `config.js` und eigenem Startskript: Datei unverändert, pm2 startet wieder das eigene Skript.
  - 8080 belegt: Rückgabe 1, Meldung nennt den Anschluss, MagicMirror läuft wieder.
  - Fremdes Modul ohne `--ja`: Rückgabe 2, Name steht in der Ausgabe, nichts wurde angehalten.
  - Abbruch nach jedem einzelnen Schritt von `neu`, danach `abgleichen` wie beim Start: genau eine Anzeige ist aktiv.
- [ ] **Step 2:** `npm test`. Erwartet: FAIL. Danach bauen, erwartet: PASS.
- [ ] **Step 3:** Auf der Test-Karte: MagicMirror mit LUMIRA installieren, `neu`, `alt`, `neu`. Nach jedem Wechsel Testalarm an 8090 und einmal Strom aus und an.
- [ ] **Step 4:** `docs/INSTALL.md`, `README.md` und `CHECKLIST.md` nachziehen.
- [ ] **Step 5:** Commit: `Umschalten zwischen MagicMirror und eigener Anzeige`

### Task 7: Gerätezustand im Portal

Kein eigener Agent: Das Portal läuft ohnehin dauerhaft und hat schon den PIN-Schutz.

**Files:**
- Create: `lumira-portal/lib/geraet.js`
- Modify: `lumira-portal/server.js`, `lumira-portal/lib/settings.js` (`geraet.warnUrl`, leer), `lumira-portal/public/index.html`, `public/app.js` (Karte „Gerät“ unter Info)
- Test: `lumira-portal/test/geraet.test.js`

**Interfaces:**
- Produces:
  - `lesen(quellen) → Promise<{ temp, cpu, ramFrei, platzFrei, stromJetzt, stromFrueher, laufzeit, anzeige }>`; Anteile von 0 bis 1, nicht lesbare Werte sind `null`
  - `bewerten(werte) → [{ id, stufe: "gruen"|"gelb"|"rot"|"grau", text }]`
  - `GET /api/geraet` und `GET /api/geraet/diagnose`, beide mit PIN
  - `createWarner({ senden, jetzt })` mit `melde(bewertung)`: sendet nur beim Wechsel auf Rot und zurück, je Punkt höchstens einmal pro Stunde

Grenzwerte zum Start, nach Etappe A anpassen:

| Wert | gelb | rot |
|---|---|---|
| Temperatur | ab 75 °C | ab 80 °C |
| freier Arbeitsspeicher | unter 15 % | unter 8 % |
| freier Platz auf der Karte | unter 10 % | unter 5 % |
| Unterspannung | seit dem Start vorgekommen | gerade jetzt |

- [ ] **Step 1: Tests schreiben:** jede Grenze genau auf dem Wert und knapp daneben. `get_throttled` `0x1` → rot, `0x10000` → gelb, `0x0` → grün. Kein `vcgencmd` → grau statt Fehler. Die Diagnose enthält nur ausdrücklich erlaubte Felder: Ein Test legt PIN, WLAN-Passwort, Kalender-Adresse und einen Namen in die Einstellungen und sucht sie in der Datei, erwartet: kein Treffer. Der Warner sendet bei Rot, Rot, Grün, Rot innerhalb einer Stunde genau zweimal (Rot, Grün).
- [ ] **Step 2:** `cd lumira-portal && npm test`. Erwartet: neue Tests FAIL. Danach bauen, erwartet: alle PASS.
- [ ] **Step 3:** Karte im Browser am PC und im Handyformat prüfen, mit grünen, roten und fehlenden Werten.
- [ ] **Step 4:** Commit: `Portal: Gerätezustand, Warnung und Diagnose-Datei`

### Task 8: Selbsthilfe und Steuerung

**Files:**
- Create: `lumira-portal/lib/selbsthilfe.js`, `lumira-portal/lib/bildschirm.js`, `lumira-portal/systemd/polkit-lumira-geraet.rules` (Herunterfahren, Neustart von `lumira-bildschirm`, nur für den Portal-Benutzer)
- Modify: `lumira-anzeige/server.js` und `public/anzeige.js` (`/gesund` meldet zusätzlich `alarm: true|false`), `lumira-portal/lib/system.js` (`herunterfahren()`), `server.js`, `install.sh`, Karte „Gerät“
- Test: `lumira-portal/test/selbsthilfe.test.js`, `test/bildschirm.test.js`

**Interfaces:**
- Consumes: `GET /gesund`; der Wächter aus Task 4 startet weiter den Browser neu
- Produces: `naechsterSchritt({ neustarts, letzterPiNeustart, alarm, jetzt }) → "warten" | "pi"`; `istAus({ aus, an }, uhrzeit) → boolean`

- [ ] **Step 1: Tests schreiben:**
  - Pi-Neustart erst nach 3 Browser-Neustarts in 15 Minuten, nie während eines Alarms, höchstens einmal pro Stunde. Der letzte Neustart steht in einer Datei und überlebt ihn.
  - Meldet sich `/gesund` gar nicht, gilt der Alarmzustand als unbekannt: 10 Minuten warten, dann neu starten.
  - Zeitplan 23:00 bis 06:00: um 23:00 und 02:00 aus, um 06:00 und 12:00 an. Gleiche Zeiten: nie aus.
  - Alarm oder Klingel während der Ruhezeit: Bildschirm sofort an, nach dem Ende wieder aus.
- [ ] **Step 2:** `npm test` in beiden Ordnern. Erwartet: neue Tests FAIL. Danach bauen, erwartet: alle PASS.
- [ ] **Step 3:** Auf der Test-Karte: Browser dreimal abwürgen, Ruhezeit mit Testalarm, Herunterfahren über das Portal (mit Rückfrage).
- [ ] **Step 4:** Commit: `Selbsthilfe, Bildschirm-Zeitplan und Herunterfahren`

Fernzugriff auf verkaufte Geräte gehört nicht dazu. Er braucht einen eigenen
Server, die Zustimmung der Kunden und eine Datenschutz-Prüfung.

### Umstieg des Familien-Spiegels (gemeinsam)

- [ ] SD-Karte vollständig als Abbild sichern.
- [ ] `umschalten.sh neu`, dann Probealarm für jede Phase, Klingel, Diashow, Familienplan, Live-Bild.
- [ ] 7 Tage laufen lassen. Täglich auf der Karte „Gerät“ ablesen und notieren: Neustarts, Speicher, Temperatur.
- [ ] Steigt der Speicher dauerhaft, bekommt der Wächter einen nächtlichen Browser-Neustart, der einen laufenden Alarm abwartet.

**Weiter mit D, wenn** 7 Tage ohne Neustart von Hand und ohne verpassten Alarm vergangen sind.

---

## Etappen D bis F: erst nach der Messung genau planen

Jede bekommt einen eigenen Plan, weil die Messwerte aus A die Bauweise bestimmen.

| Etappe | Umfang | Fertig, wenn |
|---|---|---|
| **D Video und Anlässe** | Uploads in H.264 mit 30 Bildern umwandeln, Leistungsstufe je Modell, Silvester mit Countdown und dem Feuerwerk aus „Feierabend!“, Schnee, Konfetti. Ein Alarm unterbricht sofort. YouTube je nach Messung und rechtlicher Prüfung. | auf dem Pi 5 ruckelt nichts sichtbar, auf dem Pi 3 bleibt der Alltag flüssig |
| **E SD-Karte** | Image mit `rpi-image-gen`, Schreibschutz, eigene Schlüssel und PIN beim ersten Start, SSH aus. Sicherung im Portal herunterladen und einspielen, damit ein alter Spiegel umziehen kann. Sie enthält Zugangsdaten und muss mit Passwort verschlüsselt sein. | frische Karte ohne Tastatur und SSH eingerichtet, Umzug vom alten Gerät klappt |
| **F System-Updates** | zwei Bereiche mit automatischem Zurück | absichtlich kaputtes Update fällt von selbst zurück |

MagicMirror-Reste (`electron-fix.js`, `config.js.sample`, `--mit-magicmirror`, der Rückweg `alt`) fliegen erst nach E raus, wenn kein Gerät sie mehr braucht.
