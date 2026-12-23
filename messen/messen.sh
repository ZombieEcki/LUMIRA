#!/usr/bin/env bash
# Misst, wie flüssig eine Szene auf dem Pi läuft. Aufruf per SSH, der Bildschirm zeigt die Szene.
#   ./messen.sh <alltag|video|youtube|feuerwerk|alle> [Minuten=10] [Optionen]
#   --v=<YouTube-ID>   Video für die Szene youtube (bei „alle“ wird youtube sonst ausgelassen)
#   --sparsam          Feuerwerk in der Stufe für den Pi 3
#   --p=720|1080       Auflösung des Testvideos (Standard: Pi 3 720, sonst 1080)
#   --cage             cage statt labwc
#   --hz30             Monitor auf 30 Hz stellen, wenn er es kann
#   --drehen=90|180|270
# Ergebnis: ergebnis/<modell>-<szene>….csv und eine Zeile in ergebnis/uebersicht.csv
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
. ./funktionen.sh
hilfe() { sed -n '2,11s/^# \{0,1\}//p' "$0"; exit "${1:-0}"; }
fehler() { echo "Fehler: $*" >&2; exit 1; }

SZENE="${1:-}"; shift || true
MIN=10; YT=""; SPARSAM=0; P=""; PROG=labwc; HZ30=0; DREHEN=0
for a in "$@"; do case "$a" in
  --v=*) YT="${a#*=}" ;; --sparsam) SPARSAM=1 ;; --p=720|--p=1080) P="${a#*=}" ;; --cage) PROG=cage ;; --hz30) HZ30=1 ;;
  --drehen=90|--drehen=180|--drehen=270) DREHEN="${a#*=}" ;;
  [1-9]|[1-9][0-9]) MIN="$a" ;;
  *) echo "Unbekannte Angabe: $a" >&2; hilfe 1 ;;
esac; done
case "$SZENE" in alltag|video|youtube|feuerwerk|alle) ;; -h|--help) hilfe ;; *) hilfe 1 ;; esac
[ "$SZENE" != youtube ] || [ -n "$YT" ] || fehler "Für youtube fehlt --v=<YouTube-ID>"
[ "$(id -u)" -ne 0 ] || fehler "Bitte ohne sudo starten."
for b in systemd-run python3 ffmpeg wlr-randr "$PROG"; do command -v "$b" >/dev/null || fehler "$b fehlt, siehe README.md"; done
MODELL="$(cat /proc/device-tree/model 2>/dev/null | modell_kurz || true)"; MODELL="${MODELL:-unbekannt}"
if [ -z "$P" ]; then P=1080; [ "$MODELL" != pi3 ] || P=720; fi
mkdir -p ergebnis
UEBERSICHT=ergebnis/uebersicht.csv
[ -f "$UEBERSICHT" ] || echo "zeit;messung;bilder_mittel;bilder_min;pause_ms;verloren;cpu_mittel;cpu_max;ram_mb_max;temp_max;gedrosselt" > "$UEBERSICHT"

for h in 720 1080; do
  [ -f "video-$h.mp4" ] || { echo "Testvideo ${h}p wird erzeugt …"
    ffmpeg -v error -y -f lavfi -i "testsrc2=size=$((h * 16 / 9))x$h:rate=30" -t 60 -c:v libx264 -preset veryfast -pix_fmt yuv420p -movflags +faststart ".neu.mp4"
    mv .neu.mp4 "video-$h.mp4"; }
done

sudo -v
# YouTube spielt nur auf einer echten Webadresse, deshalb ein kleiner Server nur für dieses Gerät
python3 -m http.server 8099 --bind 127.0.0.1 >/dev/null 2>&1 & SERVER=$!
aufraeumen() { sudo systemctl stop lumira-messen 2>/dev/null || true; sudo systemctl start getty@tty1 2>/dev/null || true; kill "$SERVER" 2>/dev/null || true; }
trap aufraeumen EXIT
sleep 1; kill -0 "$SERVER" 2>/dev/null || fehler "Anschluss 8099 ist belegt"

# Läuft der Browser noch? Das Fensterprogramm allein bliebe auch nach seinem Absturz stehen
laeuft() { pgrep -f -- "--user-data-dir=$1/profil" >/dev/null; }

messen() {
  local s="$1" name="$MODELL-$1" url="http://127.0.0.1:8099/index.html?szene=$1" log csv g1 u1 g2 u2 ram temp dros ende
  case "$s" in video) url+="&p=$P"; name+="-$P" ;; youtube) url+="&v=$YT" ;; feuerwerk) [ "$SPARSAM" = 0 ] || { url+="&sparsam"; name+="-sparsam"; } ;; esac
  [ "$PROG" = labwc ] || name+="-$PROG"; [ "$HZ30" = 0 ] || name+="-30hz"
  log="$(mktemp -d)"; csv="ergebnis/$name.csv"
  echo "== $name, $MIN Minuten"
  sudo systemctl reset-failed lumira-messen 2>/dev/null || true
  sudo systemd-run --quiet --collect --unit=lumira-messen --uid="$(id -un)" \
    -p PAMName=login -p TTYPath=/dev/tty1 -p StandardInput=tty -p Conflicts=getty@tty1.service -p WorkingDirectory="$PWD" \
    "$PWD/bild.sh" "$PROG" "$url" "$log" "$HZ30" "$DREHEN"
  sleep 20 # Start des Browsers nicht mitmessen
  laeuft "$log" || fehler "Das Bild ist nicht gestartet. Mehr dazu: sudo journalctl -u lumira-messen -n 40"
  echo "zeit;cpu_prozent;ram_mb;temp_c;gedrosselt" > "$csv"
  read -r g1 u1 < <(cpu_zaehler < /proc/stat); ende=$((SECONDS + MIN * 60))
  while [ "$SECONDS" -lt "$ende" ]; do
    sleep 5
    read -r g2 u2 < <(cpu_zaehler < /proc/stat)
    ram="$(awk '/^MemTotal/ { t = $2 } /^MemAvailable/ { a = $2 } END { print int((t - a) / 1024) }' /proc/meminfo)"
    temp="$(awk '{ printf "%.1f", $1 / 1000 }' /sys/class/thermal/thermal_zone0/temp 2>/dev/null || echo -)"
    dros="$(vcgencmd get_throttled 2>/dev/null | cut -d= -f2 || true)"
    echo "$(date +%T);$(( (100 * ((g2 - g1) - (u2 - u1))) / (g2 - g1) ));$ram;$temp;${dros:--}" >> "$csv"
    g1=$g2; u1=$u2
    sudo -nv 2>/dev/null || true # Freigabe verlängern, Messungen dauern länger als sie gilt
  done
  laeuft "$log" || echo "! Das Bild ist während der Messung abgestürzt" >&2
  sudo systemctl stop lumira-messen 2>/dev/null || true
  [ ! -f "$log/hinweis.txt" ] || cat "$log/hinweis.txt"
  cp "$log/bildschirm.txt" "ergebnis/$name-bildschirm.txt" 2>/dev/null || true
  echo "$(date '+%d.%m.%Y %H:%M');$name;$(bilder_auswerten < "$log/browser.log");$(werte_auswerten < "$csv")" >> "$UEBERSICHT"
  { head -1 "$UEBERSICHT"; tail -1 "$UEBERSICHT"; } | column -s';' -t
  rm -rf "$log"
}

if [ "$SZENE" = alle ]; then
  for s in alltag video feuerwerk; do messen "$s"; done
  [ -z "$YT" ] || messen youtube
else messen "$SZENE"; fi
echo "Fertig. Alle Ergebnisse: $PWD/$UEBERSICHT"
