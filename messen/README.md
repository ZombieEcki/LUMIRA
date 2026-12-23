# Messen: Wie flüssig läuft LUMIRA auf dem Pi?

Vier Testszenen auf Raspberry Pi OS Lite mit Chromium. Das Skript startet jede
Szene auf dem Bildschirm und schreibt Bildrate, Prozessor, Speicher und
Temperatur mit. Der Plan dazu: [Etappe A](../concept/eigene-anzeige-plan.md).

**Nur auf einer eigenen SD-Karte messen, nicht auf dem Familien-Spiegel.**

## 1. Karte vorbereiten

1. Im Raspberry Pi Imager das Gerät wählen (Pi 3 oder Pi 5), dann
   **Raspberry Pi OS (other) → Raspberry Pi OS Lite (64-bit)**.
2. In den Einstellungen des Imagers Benutzer, WLAN und **SSH** eintragen.
3. Karte in den Pi, Monitor und Strom anschließen, etwa 2 Minuten warten.
4. Vom PC verbinden: `ssh <benutzer>@<name>.local`

## 2. Programme installieren

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y git chromium labwc cage wlr-randr grim ffmpeg python3 fonts-roboto fonts-noto-color-emoji
sudo reboot
```

Danach wieder verbinden und LUMIRA holen. Ist das Repo privat, fragt `git` nach
der Anmeldung. Ohne Anmeldung reicht es, den Ordner `messen` vom PC zu kopieren:
`scp -r messen <benutzer>@<name>.local:`

```bash
git clone https://github.com/ZombieEcki/LUMIRA.git && cd LUMIRA/messen
```

## 3. Kurzer Probelauf

```bash
./messen.sh feuerwerk 1
```

Auf dem Monitor muss das Feuerwerk laufen. Nach etwa anderthalb Minuten steht
das Ergebnis im Terminal. Bleibt der Monitor schwarz, hilft
`sudo journalctl -u lumira-messen -n 40`.

## 4. Richtig messen

Je Szene 10 Minuten, auf beiden Geräten gleich. `<ID>` ist die Kennung aus der
Adresse eines YouTube-Videos (der Teil nach `v=`).

```bash
./messen.sh alle --v=<ID>
./messen.sh video --cage
./messen.sh youtube --cage --v=<ID>
./messen.sh feuerwerk --sparsam
./messen.sh alltag --hz30
./messen.sh alltag 1 --drehen=90
```

Alles zusammen dauert je Gerät gut anderthalb Stunden. Der Pi soll dabei so
verbaut sein wie später im Rahmen, sonst sagt die Temperatur wenig aus.

Bei YouTube schreibt das Skript nur Prozessor, Speicher und Temperatur mit. Die
Bildrate lässt sich dort nicht auslesen, also hinschauen: Ruckelt es sichtbar?

## 5. Ergebnis ansehen und zurückkopieren

```bash
column -s';' -t ergebnis/uebersicht.csv
```

Am PC: `scp -r <benutzer>@<name>.local:LUMIRA/messen/ergebnis .`

| Spalte | Bedeutung | Gut ist |
|---|---|---|
| `bilder_mittel`, `bilder_min` | gezeichnete Bilder pro Sekunde | nahe 30 bei Video und Feuerwerk, bei `alltag` nahe der Bildrate des Monitors |
| `pause_ms` | längste Lücke zwischen zwei Bildern | unter 100 |
| `verloren` | ausgelassene Bilder im Video | nahe 0 |
| `cpu_mittel`, `cpu_max` | Prozessorlast in Prozent über alle Kerne | Mittel unter 60 |
| `ram_mb_max` | belegter Arbeitsspeicher in MB | deutlich unter dem Vorhandenen |
| `temp_max` | höchste Temperatur in °C | unter 75 |
| `gedrosselt` | Pi war zu heiß oder das Netzteil zu schwach | nein |

Die Spalte „Gut ist“ enthält Richtwerte zum Start, keine Herstellerangaben.
`alltag` ist nachgebaut (Uhr, drei Kacheln, Überblendung). Mit den echten
Modulen messen wir nach Etappe B noch einmal.

Außerdem kurz notieren: Ist ein Mauszeiger zu sehen? Kommt Ton über HDMI? Stimmt die Drehung? Hat der
Monitor 30 Hz angenommen (`ergebnis/…-30hz-bildschirm.txt`, Zeile mit
`current`)?

## Entwickeln

`bash messen/messen.test.sh` prüft die Auswertung ohne Pi. `index.html` läuft
auch am PC im Browser, zum Beispiel `index.html?szene=feuerwerk`.
