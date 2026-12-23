#!/usr/bin/env bash
# Prüft die Auswertung ohne Pi: bash messen/messen.test.sh
set -u
. "$(dirname "$0")/funktionen.sh"
f=0; gleich() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FEHL $1: erwartet „$3“, bekommen „$2“"; f=1; fi; }
W='HDMI-A-1 "Test Monitor"
  Enabled: yes
  Modes:
    3840x2160 px, 30.000000 Hz
    1920x1080 px, 60.000000 Hz (preferred, current)
    1920x1080 px, 30.000000 Hz
  Position: 0,0
HDMI-A-2 "Zweiter"
    1280x720 px, 30.000000 Hz (current)'
gleich "Bildschirmname" "$(ausgang_name <<< "$W")" "HDMI-A-1"
gleich "30 Hz in aktueller Auflösung" "$(modus_30hz <<< "$W")" "1920x1080@30.000000"
gleich "keine 30 Hz" "$(modus_30hz <<< "$(grep -v '1920x1080 px, 30' <<< "$W")")" ""
gleich "Modell Pi 3" "$(printf 'Raspberry Pi 3 Model B Plus Rev 1.3\0' | modell_kurz)" "pi3"
gleich "Modell Pi 5" "$(printf 'Raspberry Pi 5 Model B Rev 1.0\0' | modell_kurz)" "pi5"
gleich "CPU-Zähler" "$(printf 'cpu  10 0 10 70 10 0 0 0 5 0\ncpu0 1 1 1 1\n' | cpu_zaehler)" "100 80"
L='[1:1:INFO:CONSOLE(26)] "MESSUNG bilder=5.0;pause=900;verloren=9", source: http://x
[1:1:INFO:CONSOLE(26)] "MESSUNG bilder=30.0;pause=40;verloren=0", source: http://x
[1:1:INFO:CONSOLE(26)] "MESSUNG bilder=28.0;pause=120;verloren=3", source: http://x'
gleich "Bilder ohne Anlaufwert" "$(bilder_auswerten <<< "$L")" "29.0;28.0;120;3"
gleich "keine Bilddaten (YouTube)" "$(bilder_auswerten <<< "nichts")" "-;-;-;-"
C='zeit;cpu_prozent;ram_mb;temp_c;gedrosselt
10:00:00;40;500;60.1;0x0
10:00:05;60;520;61.5;0x0'
gleich "Werte" "$(werte_auswerten <<< "$C")" "50;60;520;61.5;nein"
gleich "Drosselung erkannt" "$(werte_auswerten <<< "$C
10:00:10;60;520;61.5;0x50000")" "53;60;520;61.5;ja"
gleich "Kein Temperatursensor" "$(werte_auswerten <<< "zeit
10:00:00;40;500;-;-")" "40;40;500;-;nein"
exit $f
