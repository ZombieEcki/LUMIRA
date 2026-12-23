# LUMIRA ohne MagicMirror: eigene Anzeige und fertige SD-Karte

**Stand:** Konzept, 23.12.2026 · **Ziel:** SD-Karte einstecken, Bildschirm
anschließen, fertig. Verkauft wird LUMIRA auf dem Raspberry Pi 5, flüssig mit
Video im Hintergrund und Effekten wie Feuerwerk an Silvester. Der Raspberry
Pi 3 ist das Testgerät. Nur Video muss auf beiden geprüft werden (Abschnitt 6).

## 1. Kurz gesagt

- **MagicMirror fällt weg, samt fremder Module.** Alles Sichtbare auf dem
  Bildschirm kommt längst aus unseren eigenen 11 Modulen. Die bleiben.
- **Eine eigene, kleine Anzeige** übernimmt, was MagicMirror heute noch tut:
  Module laden, platzieren und Nachrichten verteilen. Das ist ein Umbau, kein
  Neuanfang.
- **Raspberry Pi OS Lite (64-Bit)** als System. Es hat keinen Desktop und läuft
  auf dem Pi 3 und dem Pi 5 [11]. Dazu kommt Chromium im Vollbild.
- **Fertige SD-Karte:** ein Image, auf dem alles schon installiert ist. Die
  Einrichtung am Handy über „LUMIRA-Setup“ gibt es bereits.
- **Zuerst messen**, vor allem YouTube (Schritt 0).

### Entschieden am 23.12.2026

| Frage | Entscheidung |
|---|---|
| Gerät für den Verkauf | Raspberry Pi 5, der Pi 3 dient nur zum Testen |
| System | Raspberry Pi OS Lite, 64-Bit |
| Hintergrund-Videos | eigene Videos und YouTube, YouTube wird vorher getestet |
| Fremde MagicMirror-Module | entfallen |
| Bildrate | überall höchstens 30 Bilder pro Sekunde |
| Feuerwerk | das aus „Feierabend!“ ([feuerwerk/](feuerwerk/feuerwerk.js)) |

## 2. Was heute läuft und wo es klemmt

```
heute    Raspberry Pi OS (Desktop) → pm2 → MagicMirror → Electron → 11 LUMIRA-Module
                                   → Portal (eigener Dienst)

geplant  Raspberry Pi OS Lite → Chromium im Vollbild → LUMIRA-Anzeige → 11 LUMIRA-Module
                              → Portal (eigener Dienst)
```

| Problem heute | Ursache |
|---|---|
| Video ruckelt auf dem Pi 3 | Electron fehlt der Raspberry-Pi-Zusatz für Video-Beschleunigung. Der Prozessor rechnet jedes Bild selbst [1]. |
| Schwarzer Bildschirm nach einem Update | MagicMirror 2.38.0 mit Electron 44.4.5 auf dem Pi 3 [2]. Wir liefern dafür extra eine Reparatur mit (`electron-fix.js`). |
| Installation dauert und kann scheitern | Desktop, Node.js, MagicMirror, Electron und pm2 werden einzeln aus dem Internet geladen. |
| Änderungen brauchen manchmal einen Neustart | Module ein- und ausschalten läuft über die `config.js` von MagicMirror. |
| Zwei Update-Wege | LUMIRA und MagicMirror werden getrennt aktualisiert und können sich in die Quere kommen. |

## 3. Der Beweis: Es läuft schon ohne

Am 23.12.2026 habe ich das in einem Wegwerf-Versuch am PC ausprobiert (nicht
im Projekt gespeichert):

- **Alle 11 Module laufen ohne MagicMirror**, ohne Fehlermeldung und ohne eine
  geänderte Zeile in den Modulen.
- **50 Zeilen** Ersatzcode haben dafür gereicht. Im Produkt wird es mehr, weil
  Layout, Neuverbinden und Fehlerbehandlung dazukommen.
- **Der Alarm geht:** Webhook rein, rote Karte an, der Rest wird abgedunkelt.
- **Speicher:** Der Server-Teil brauchte am PC 69 MB. Der Browser kommt dazu.

Nicht gezeigt hat der Versuch, wie schnell das auf einem Raspberry Pi ist. Das Layout war
nur grob nachgebaut, einzelne Kacheln haben sich überdeckt.

## 4. Die Wege im Vergleich

| Weg | Aufwand | Tempo | Bewertung |
|---|---|---|---|
| **A** Alles lassen, nur ein Image bauen | klein | bleibt träge | löst nur die Installation |
| **B** MagicMirror ohne Electron, mit eigenem Browser | klein | besserer Browser möglich | brauchbarer Zwischenschritt, das Gerüst und die zwei Update-Wege bleiben |
| **C** **Eigene Anzeige, unsere Module, Chromium** | mittel | besserer Browser, weniger Ballast | **Empfehlung** |
| **D** Neu als native App (z. B. Qt oder Flutter) | sehr groß | vermutlich am schnellsten | alle Module, Designs und Vorschauen neu schreiben; das Portal könnte sie nicht mehr mitnutzen |

Für C spricht auch, dass Portal und Bildschirm schon heute denselben Code
zeichnen (Uhr, Kalender, Wetter, To-do, Nachrichten). Das bleibt so.

**Was wir mit C aufgeben:** fremde MagicMirror-Module lassen sich nicht mehr
dazustecken. Das ist so entschieden. Vor dem Umstieg eines vorhandenen Geräts
kurz nachsehen, ob dort noch eins läuft.

## 5. Der neue Aufbau

- **`lumira-anzeige`** (neuer Dienst):
  - lädt die Module, verteilt Nachrichten und liefert die Seite für den Browser;
  - schaltet Module in wenigen Sekunden ein und aus, nie mitten im Alarm;
  - behält die Alarm-Adresse auf Port 8090 bei. An aPager und Home Assistant
    muss niemand etwas ändern.
- **`lumira-portal`** bleibt ein eigener Dienst. Stürzt das Portal ab, muss der
  Alarm trotzdem auf den Bildschirm kommen.
- **Chromium** im Vollbild. Dafür reicht ein kleines Programm, das nur ein
  Fenster zeigt. Zur Wahl stehen `cage` und `labwc`. Ein Test von Tom's
  Hardware lobt `labwc` bei YouTube auf dem Pi 5 [12], Schritt 0 vergleicht beide.
- **Wächter:** systemd startet alles beim Einschalten und nach einem Absturz neu.
  Das ersetzt pm2. Bei vollem Speicher startet der Browser neu, aber nie während
  eines Alarms.
- **Überwachen und Steuern** übernimmt das Portal, kein zusätzlicher Agent:
  Gerätezustand mit Ampel, Warnung an Home Assistant, Bildschirm nach Zeitplan,
  Herunterfahren und eine Diagnose-Datei ohne persönliche Daten.

### Warum Chromium?

- **Auf dem Pi 5 passt er.** Der Grafikchip kann OpenGL ES 3.1 [13], Chromium
  kann also mit Grafikbeschleunigung zeichnen.
- **Offizieller Weg.** Raspberry Pi beschreibt den Kiosk-Betrieb mit Chromium [10]
  und liefert regelmäßig Updates.
- **Auf dem Pi 3 ist er zäh.** Dessen Grafikchip kann nur OpenGL ES 2 [3]. Ein
  Kiosk-Projekt schaltet dort die Grafikbeschleunigung deshalb ab [6]. Für ein
  Testgerät ist das in Ordnung.
- **WPE lassen wir weg.** Dieser schlankere Browser wäre nur für den Pi 3
  interessant gewesen [4], in Debian 13 liegt aber eine alte Version mit 377
  offenen Sicherheitsmeldungen [5].

## 6. Flüssig: Video, YouTube, Feuerwerk

| | Pi 5 (Verkauf) | Pi 3 (Test) |
|---|---|---|
| Grafik | OpenGL ES 3.1 [13] | OpenGL ES 2 [3] |
| H.264-Video | per Prozessor, 1080p mit 60 Bildern braucht rund 50 bis 60 % [14] | eigener Baustein. Ob Chromium ihn nutzt, zeigt Schritt 0 |
| Eigene Videos | 1080p, 30 Bilder | 720p, 30 Bilder |
| YouTube | 1080p mit 30 Bildern lief in einem Test am besten [12] | Versuch mit 480p, ohne Versprechen |
| Feuerwerk, Schnee | live gezeichnet, 30 Bilder | weniger Funken und halbe Auflösung, notfalls fertige Videoschleife |

- **Überall höchstens 30 Bilder pro Sekunde.** Das spart Rechenzeit und Wärme.
  - Am einfachsten gibt der Pi selbst nur 30 Bilder pro Sekunde an den Monitor
    aus. Der Browser sollte sich dann von allein daran halten, auch bei
    Übergängen und YouTube. Ob das klappt und der Monitor es kann, zeigt Schritt 0.
  - Kann er es nicht, begrenzen wir Effekte und eigene Videos einzeln.
    Übergänge laufen dann mit 60 weiter, dauern aber nur kurz.
- **Feuerwerk:** kommt aus „Feierabend!“ und liegt in
  [feuerwerk/feuerwerk.js](feuerwerk/feuerwerk.js), fest auf 30 Bilder begrenzt.
  Die Testseite [feuerwerk/index.html](feuerwerk/index.html) zeigt die Bildrate
  bei Dauerlast, mit `?sparsam` in der Stufe für den Pi 3.
- **Eigene Videos:** Das Portal wandelt jeden Upload in H.264 mit 30 Bildern um.
  Für GIFs macht es das heute schon.
- **Anlässe mit Datum:** Silvester ab 23:59 Uhr mit Countdown und Feuerwerk,
  Schnee im Advent, Konfetti am Geburtstag. Der Alarm unterbricht sofort.
- **YouTube:** wird in Schritt 0 auf beiden Geräten getestet.
  - Technisch sieht es auf dem Pi 5 gut aus.
  - Offen ist die rechtliche Seite. Die Regeln von YouTube schränken ein, was
    über dem Video liegen darf [7]. Uhr und Kalender **auf** einem YouTube-Video
    sind deshalb heikel, das betrifft schon die heutige Dauerschleife. Vor dem
    Verkauf bitte rechtlich prüfen lassen.
  - Bis dahin: YouTube als Vollbild, eigene Videos hinter den Kacheln.
- **Leistungsstufe:** LUMIRA erkennt das Modell und wählt „voll“ (Pi 5) oder
  „sparsam“ (Pi 3). Sparsam heißt: keine Leuchtschatten, keine Weichzeichner,
  kurze Überblendungen. Im Portal lässt sich das ändern.

## 7. Die fertige SD-Karte

**Alles drauf statt „installiert sich selbst“.** Eine Selbstinstallation
braucht beim ersten Start Internet, dauert lange und kann mittendrin scheitern.

**So erlebt es der Kunde:**
1. Karte einstecken, Bildschirm und Strom anschließen.
2. Der Bildschirm zeigt das LUMIRA-Logo, danach QR-Code und „LUMIRA-Setup“.
3. Am Handy WLAN wählen, Familie eintragen, fertig.

**So bauen wir es:**
- **System:** Raspberry Pi OS Lite, 64-Bit, auf Basis von Debian 13. Zum
  Entwickeln installieren wir es normal auf Pi 3 und Pi 5.
- **Werkzeug für das Verkaufs-Image:** `rpi-image-gen` von Raspberry Pi. Das
  mitgelieferte Kiosk-Beispiel nutzt Chromium, ist schon auf den Pi 5
  eingestellt und hat zwei System-Bereiche für sichere Updates [8]. Es baut
  ein ähnlich schlankes System aus denselben Paketen. Für den Pi 3 gibt es eine
  eigene Vorlage.
- **Karte beschreiben:** mit dem Raspberry Pi Imager. Er kann eine eigene
  Image-Liste laden, „LUMIRA“ steht dann direkt zur Auswahl [9].
- **Jedes Gerät einzigartig:** Schlüssel, Portal-Passwort und Name entstehen
  erst beim ersten Start. Nichts davon darf im Image stehen, sonst haben alle
  Kunden dasselbe. SSH ist ab Werk aus.
- **Schutz vor Stromausfall:** Das System ist schreibgeschützt. Einstellungen,
  Bilder und Videos liegen in einem eigenen Bereich und überleben jedes Update.
- **Updates in zwei Stufen:**
  - LUMIRA selbst wie heute per Knopf im Portal, nur ohne MagicMirror.
  - Das ganze System später über zwei Bereiche: Das Update landet im freien
    Bereich. Startet es nicht richtig, geht es automatisch zurück zum alten.

### Was zum Pi 5 dazugehört

- **Netzteil:** Raspberry Pi empfiehlt 5 V und 5 A über USB-C [13].
- **Batterie für die Uhr:** Der Pi 5 hat eine eingebaute Uhr, die mit einer
  kleinen Batterie weiterläuft [13]. Dann stimmt die Zeit auch nach einem
  Stromausfall ohne Internet.
- **Kühlung und Speicher:** Den Pi 5 gibt es mit 1 bis 16 GB [13]. Vermutlich
  reichen 2 GB. Ob das stimmt und ob er im Rahmen hinter dem Spiegel einen
  Lüfter braucht, zeigt Schritt 0.
- **Lieferbar** laut Hersteller mindestens bis Januar 2036 [13].

## 8. Umsetzung in Schritten

Genauer Plan mit Tests und dem Umstieg eines vorhandenen MagicMirror:
[eigene-anzeige-plan.md](eigene-anzeige-plan.md).

Jeder Schritt ist für sich nutzbar, und bis Schritt 2 führt ein Knopf zurück zu
MagicMirror.

| Schritt | Was | Fertig, wenn |
|---|---|---|
| **0 Messen** | Pi OS Lite mit Chromium auf Pi 5 und Pi 3, je mit `cage` und `labwc`. Je 10 Minuten Alltag, eigenes Video, YouTube und Feuerwerk. Dazu die Ausgabe mit 30 statt 60 Bildern. | Bilder pro Sekunde, Prozessor, Speicher und Temperatur stehen in einer Tabelle. YouTube, Speichergröße und Kühlung sind entschieden |
| **1 Anzeige** | `lumira-anzeige` bauen, läuft neben MagicMirror. Vergleich Bild für Bild. | alle 11 Module und alle Alarm-Phasen sehen gleich aus |
| **2 Umstieg** | Chromium und systemd statt Electron und pm2. Danach entfallen `electron-fix.js` und die Updates für MagicMirror und fremde Module. Die `config.js` bleibt als Übergabedatei. | der Familien-Spiegel (Pi 3) läuft 7 Tage ohne Neustart von Hand |
| **3 Video und Anlässe** | Umwandlung, Leistungsstufe, Feuerwerk, Schnee, Konfetti | auf dem Pi 5 ruckelt nichts sichtbar, auf dem Pi 3 bleibt der Alltag flüssig |
| **4 SD-Karte** | Image für den Pi 5 bauen, Erststart, Schreibschutz | eine frische Karte ist ohne Tastatur und ohne SSH eingerichtet |
| **5 System-Updates** | zwei Bereiche mit automatischem Zurück | ein absichtlich kaputtes Update fällt von selbst zurück |

**Betroffen im Code:** `generate-config.js`, `updates.js`, `electron-fix.js`,
`alarm-sound.js`, zwei pm2-Neustarts in `server.js`, `install.sh` und das
Live-Bild (`screenshot.js` fotografiert heute das Electron-Fenster und braucht
einen anderen Weg). Die Module selbst bleiben.

## 9. Risiken

- **Testen auf dem Pi 3 allein reicht nicht.** Video läuft auf beiden Geräten
  über einen anderen Weg. Vor dem Verkauf muss alles auf einem Pi 5 geprüft sein.
- **YouTube** kann seine Regeln und Formate jederzeit ändern. Es darf deshalb
  kein Verkaufsversprechen sein.
- **Alarm:** Beim Umstieg darf keiner verloren gehen. Deshalb läuft Schritt 1
  parallel, und vor Schritt 2 steht ein Probealarm für jede Phase.
- **Mehr Verantwortung:** Mit eigenem Image kommen auch die
  Sicherheits-Updates des Systems von uns.
- **Lizenzen:** MagicMirror, Raspberry Pi OS, Browser und ffmpeg haben eigene
  Bedingungen. Vor dem Verkauf eines fertigen Images fachlich prüfen lassen.

## 10. Offene Fragen

1. Ist schon ein Pi 5 zum Testen da? Ohne ihn geht Schritt 0 nur halb.
2. Darf YouTube hinter den Kacheln laufen? Das klärt die rechtliche Prüfung.

## Quellen

Abgerufen am 23.12.2026.

1. [Chromium-Entwicklerliste: Video-Beschleunigung auf dem Raspberry Pi](https://groups.google.com/a/chromium.org/g/media-dev/c/GmIFotb7PFM) (02/2024; Codecs und Modelle nennt der Beitrag nicht)
2. [MagicMirror-Fehler 4287](https://github.com/MagicMirrorOrg/MagicMirror/issues/4287)
3. [Mesa: Grafiktreiber vc4](https://docs.mesa3d.org/drivers/vc4.html)
4. [WPE: unterstützte Hardware](https://wpewebkit.org/about/supported-hardware.html) (Stand vor Version 2.54), [Igalia-Vortrag zu WPE](https://www.slideshare.net/slideshow/embedding-wpe-webkit-from-bringup-to-maintenance/267644796)
5. [Debian: wpewebkit](https://tracker.debian.org/pkg/wpewebkit)
6. [PiKiosk](https://github.com/SailingGreg/pikiosk)
7. [YouTube: Regeln für eingebettete Player](https://developers.google.com/youtube/terms/developer-policies-guide)
8. [rpi-image-gen: Kiosk-Beispiel](https://github.com/raspberrypi/rpi-image-gen/tree/master/examples/webkiosk)
9. [Raspberry Pi Imager: eigene Images](https://www.raspberrypi.com/news/how-to-add-your-own-images-to-imager/)
10. [Raspberry Pi Kiosk-Anleitung](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/)
11. [Raspberry Pi OS: Versionen und unterstützte Modelle](https://www.raspberrypi.com/software/operating-systems/)
12. [Tom's Hardware: YouTube auf dem Pi 5](https://www.tomshardware.com/raspberry-pi/tested-os-update-solves-raspberry-pis-age-old-youtube-frame-rate-problem)
13. [Raspberry Pi 5](https://www.raspberrypi.com/products/raspberry-pi-5/)
14. [Raspberry Pi: Prozessoren, BCM2712](https://www.raspberrypi.com/documentation/computers/processors.html)
