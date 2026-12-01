# Musik: „Jetzt läuft“ auf dem Bildschirm

**Stand:** Konzept, 11.11.2026 · **Ziel:** Unten rechts auf dem Bildschirm
steht eine kleine Anzeige mit Cover, Titel und Interpret. Sie zeigt, was gerade
im Haus läuft: auf Spotify, einem Sonos, einem Echo, einem Chromecast oder auf
LUMIRA selbst. Läuft nichts, ist die Anzeige weg.

## 1. Kurz gesagt

- **Ein Modul, mehrere Quellen.** `MMM-LumiraMusic` kennt nur ein Format
  („Jetzt läuft“). Jede Quelle übersetzt in dieses Format.
- **Empfohlene Quelle: Home Assistant.** Dort sind alle Lautsprecher im Haus
  schon als Player eingebunden, mit Titel, Cover und Fortschritt. Eine
  Anbindung deckt damit alles ab, auch Spotify auf einem Sonos oder Echo.
- **Spotify direkt nur als Ausnahme.** Spotify verlangt dafür seit 2026 eine
  eigene Entwickler-App je Haushalt (Premium, höchstens 5 Nutzer). Das ist für
  Kunden zu kompliziert (Abschnitt 4).
- **Später: LUMIRA als Lautsprecher.** Mit Spotify Connect erscheint
  „LUMIRA“ in der Spotify-App als Gerät. Die Musik kommt aus dem Bildschirm,
  die Anzeige weiß dann ohne Konto und ohne API, was läuft.

## 2. Wie es auf dem Bildschirm aussieht

```
                                         ┌──────────────────────────────┐
                                         │ ┌──────┐ Blinding Lights     │
                                         │ │COVER │ The Weeknd          │
                                         │ └──────┘ ━━━━━━━━━━──── 2:41 │
                                         │          ♪ Wohnzimmer · Sonos│
                                         └──────────────────────────────┘
```

- **Inhalt:** Cover, Titel, Interpret, Fortschritt und Raum mit Gerät.
  - Der Fortschritt läuft flüssig weiter. Das Modul rechnet zwischen zwei
    Meldungen selbst hoch, statt jede Sekunde zu fragen.
  - Bei Podcasts und Hörbüchern stehen die Sendung und die Folge.
- **Pause:** Die Anzeige wird blass. Nach 2 Minuten ohne Wiedergabe
  verschwindet sie ganz.
- **Mehrere Player gleichzeitig:** Es zählt der, der zuletzt gestartet wurde.
  Im Portal lässt sich eine feste Reihenfolge einstellen, z. B. „Wohnzimmer
  vor Kinderzimmer“.
- **Platz:** Standard ist der Bereich `bottom_right`. Im Layout-Editor hat das
  Modul die Stufe „Position + Größe“, wie Uhr und Kalender. Die Nachrichten
  bleiben unten in der Leiste. Beide teilen sich den unteren Rand, ohne sich zu
  überdecken.
- **Designs:** 6 zum Start, mit der Galerie wie bei Uhr und To-do.
  - *Karte* (wie oben);
  - *Nur Text* (eine Zeile, kein Cover);
  - *Cover groß*;
  - *Plattenteller* (rundes Cover, das sich langsam dreht);
  - *Leiste*;
  - *Minimal* (nur ♪ Titel – Interpret).
- **Alarm:** Bei Alarm tritt die Anzeige zurück wie alle anderen Module.

## 3. Die Quellen im Vergleich

| Quelle | Was sie sieht | Was man braucht | Aufwand | Empfehlung |
|---|---|---|---|---|
| **Home Assistant** | alle Player im Haus: Sonos, Chromecast, Apple TV, Spotify-Konto, Echo (Zusatz) | Home Assistant im Heimnetz, einmal einen Zugangsschlüssel | gering | **Standard** |
| **LUMIRA als Lautsprecher** (Spotify Connect) | nur, was auf LUMIRA selbst läuft | Spotify Premium, Lautsprecher am Bildschirm | mittel (Einrichtung auf dem Mini-PC) | Schritt 3 |
| **Spotify direkt** (Web API) | das Spotify-Konto auf jedem Gerät | eigene Spotify-Entwickler-App, Premium, Anmeldung mit Kopieren der Adresse | hoch | nur für Bastler |
| Sonos, Chromecast, DLNA direkt | je ein Gerätetyp | je eine eigene Anbindung | hoch | nein (macht Home Assistant besser) |
| Alexa direkt | – | Amazon bietet keine offene Schnittstelle | – | nein (nur über Home Assistant mit Zusatz „Alexa Media Player“) |

### Warum Home Assistant der beste Weg ist
- **Eine Anbindung für alles.** Jeder Lautsprecher ist dort ein
  `media_player` mit denselben Feldern: Zustand, Titel, Interpret, Album,
  Cover, Position und Zeitpunkt der Position.
- **Kein Spotify-Problem.** Spielt Spotify auf einem Sonos oder Echo, liefert
  die Sonos- oder Echo-Integration den Titel mit. Ein Spotify-Entwicklerkonto
  ist nicht nötig.
- **Melden statt Fragen.** Über die WebSocket-Schnittstelle schickt Home
  Assistant jede Änderung sofort. Der Mini-PC muss nicht alle paar Sekunden
  nachfragen, das schont den Raspberry Pi 3.
- **LUMIRA kennt Home Assistant schon.** Der Alarm-Webhook spricht bereits
  mit Home Assistant (siehe [HOME_ASSISTANT.md](../docs/HOME_ASSISTANT.md)).
  Adresse und Schlüssel werden künftig einmal unter Einstellungen
  eingetragen und von allen Modulen genutzt.

## 4. Spotify direkt: was dagegen spricht

Stand der Spotify-Regeln (Februar und Juli 2026):

- **Eigene Entwickler-App je Haushalt.**
  - Apps im Entwicklungsmodus gehen nur, wenn der Besitzer Premium hat.
  - Sie erlauben höchstens 5 angemeldete Nutzer, und jeder muss von Hand
    freigeschaltet werden.
  - Eine LUMIRA-weite App für alle Kunden würde den „Extended Quota Mode“
    brauchen. Den vergibt Spotify nur an große Unternehmen.
- **Anmeldung im Heimnetz ist umständlich.**
  - Spotify erlaubt als Rücksprung-Adresse nur HTTPS oder `http://127.0.0.1`.
    `http://lumira.local:8092` ist verboten.
  - Ablauf wäre: am Handy anmelden → Seite lädt nicht → Adresse aus der
    Adresszeile kopieren → ins Portal einfügen.
  - Das funktioniert, ist aber genau die Art Schritt, die das Portal vermeiden
    will.
- **Wenn doch (Schritt 4, optional):**
  - Anmeldung mit PKCE, das Geheimnis bleibt auf dem Mini-PC.
  - Abfrage von `GET /me/player/currently-playing`: während der Wiedergabe
    alle 5 s, sonst alle 30 s. Bei `429` die Wartezeit aus `Retry-After`
    einhalten.

## 5. LUMIRA als Lautsprecher (Spotify Connect)

- **librespot** (über das Paket *raspotify*) macht den Mini-PC zu einem
  Spotify-Connect-Gerät „LUMIRA“. Der Ton kommt über HDMI aus den
  Lautsprechern des Bildschirms oder über den Klinkenausgang.
- **Titel ohne API.** librespot ruft bei jedem Titelwechsel ein Skript auf
  (`--onevent`) und übergibt Titel, Interpreten, Album, Cover und Länge. Das
  Skript schreibt `~/.lumira/music-local.json`. Das Modul liest die Datei wie
  jede andere Quelle.
- **Voraussetzungen:** Spotify Premium (Connect-Wiedergabe gibt es nur mit
  Premium) und ein Lautsprecher am Bildschirm.
- **Pi 3:** librespot läuft dort. Neben MagicMirror muss es aber geprüft
  werden (Rechenlast, Tonaussetzer).

## 6. Aufbau im System

```
Home Assistant ──WebSocket──┐
librespot (onevent) ──Datei─┼──► node_helper ──► Modul auf dem Bildschirm
Spotify Web API ──Abfrage───┘        │
                                     └──► ~/.lumira/music-now.json ──► Portal (Start-Karte, Vorschau)
```

- **Holen nur im node_helper.** Wie beim Kalender: Der Bildschirm fragt nie
  selbst im Netz.
  - Cover lädt der node_helper und hält die letzten 20 im Zwischenspeicher.
  - Bilder von Home Assistant brauchen den Schlüssel. Der Schlüssel bleibt
    deshalb im node_helper und kommt nie in den Browser.
- **Geheimnisse:**
  - Schlüssel für Home Assistant und Spotify liegen in
    `~/.lumira/music.json` (Rechte 600).
  - Im Portal sind sie verdeckt und werden nie protokolliert (wie die
    Kalender-Adressen).
- **Gemeinsames Format** (eine Zeile pro Player):

  ```json
  { "source": "ha", "player": "media_player.wohnzimmer", "room": "Wohnzimmer", "device": "Sonos",
    "state": "playing", "kind": "music", "title": "Blinding Lights", "artist": "The Weeknd",
    "album": "After Hours", "cover": "/music/cover/3f2a.jpg", "position": 161, "duration": 200,
    "positionAt": "2026-11-11T19:02:11Z" }
  ```
- **Ausfall:** Ist Home Assistant nicht erreichbar, ist die Anzeige einfach
  weg. Im Portal steht dann „Home Assistant nicht erreichbar seit 19:02“. Neu
  verbunden wird mit wachsendem Abstand (5 s bis 2 min).

## 7. Im Portal

Seite **Bildschirm → Musik**, aufgebaut nach dem Steckbrief aus dem
Portal-Kompass:

1. **Auf dem Bildschirm:** Schalter (Wirkung: Neustart).
2. **Inhalt:**
   - Quelle wählen.
   - Home Assistant: Adresse und Schlüssel eintragen und **Testen**. Danach
     erscheint die Liste aller Player mit Haken.
   - Reihenfolge der Player, „Podcasts und Hörbücher zeigen“ an/aus,
     Ausblenden nach Pause (Standard 2 min).
3. **Aussehen:** Galerie mit den 6 Designs und Live-Vorschau mit Beispieltitel.
4. **Platz:** Position und Größe (im Free-Layout aus der Übersicht).

Dazu auf **Start** eine Karte „Jetzt läuft“, solange etwas spielt. Ab Schritt 2
bekommt sie Knöpfe für ⏯, ⏭ und die Lautstärke.

## 8. Umsetzung in Schritten

1. **Anzeige mit Home Assistant:** Modul, Designs, Portalseite, gemeinsame
   Home-Assistant-Verbindung unter Einstellungen. Tests für Format,
   Player-Auswahl, Fortschritt und Pause-Ablauf.
2. **Bedienen vom Portal:** Start-Karte mit ⏯/⏭/Lautstärke über Home
   Assistant (`media_player.media_play_pause` usw.).
3. **LUMIRA als Lautsprecher:**
   - raspotify über `install.sh` (optional, aus);
   - Ton über HDMI oder Klinke;
   - Quelle `music-local.json`.
4. **Spotify direkt** (optional) für Haushalte ohne Home Assistant, mit
   klarer Anleitung zur eigenen Spotify-App.

## 9. Bewusst nicht

- **Keine Steuerung am Bildschirm selbst:** Dort gibt es keinen Touch.
  Bedient wird über das Portal oder die eigene App.
- **Keine Liedtexte, keine Warteschlange, kein Visualizer.** Das wäre auf dem
  Pi 3 zu schwer und lenkt ab.
- **Keine eigenen Anbindungen an Sonos, Chromecast oder Alexa.** Das macht
  Home Assistant.

## 10. Offene Fragen

- Gibt es Home Assistant im Haus? Wenn ja: Welche Lautsprecher sind dort
  eingebunden?
- Soll LUMIRA selbst Musik abspielen? Hat der Bildschirm Lautsprecher, und
  gibt es Spotify Premium?
- Soll die Anzeige für Gäste etwas verbergen (z. B. Hörbücher der Kinder)?

## Quellen

- Spotify: [Quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes),
  [Update Februar 2026](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security),
  [Update Juli 2026](https://developer.spotify.com/blog/2026-07-23-web-api-quota-updates),
  [Redirect URIs](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri)
- Home Assistant: [Media player entity](https://developers.home-assistant.io/docs/core/entity/media-player),
  [WebSocket API](https://developers.home-assistant.io/docs/frontend/extending/websocket-api)
- librespot: [Events (onevent)](https://github.com/librespot-org/librespot/wiki/Events)
