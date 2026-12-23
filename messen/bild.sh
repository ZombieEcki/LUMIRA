#!/usr/bin/env bash
# Startet die Testseite im Vollbild. Wird von messen.sh über systemd auf dem Bildschirm (tty1) aufgerufen.
#   bild.sh <labwc|cage> <adresse> <ordner für Logs> <hz30: 0|1> <drehung: 0|90|180|270>
set -u
if [ "$1" != innen ]; then
  prog="$1"; shift
  case "$prog" in
    labwc) printf -v befehl '%q ' "$0" innen "$@"; exec labwc -s "$befehl" ;;
    cage) exec cage -- "$0" innen "$@" ;;
    *) echo "Unbekanntes Programm: $prog" >&2; exit 1 ;;
  esac
fi
adresse="$2" log="$3" hz30="$4" drehung="$5"
. "$(dirname "$0")/funktionen.sh"
wlr-randr > "$log/bildschirm.txt" 2>&1
ausgang="$(ausgang_name < "$log/bildschirm.txt")"
if [ -n "$ausgang" ]; then
  [ "$drehung" = 0 ] || wlr-randr --output "$ausgang" --transform "$drehung"
  if [ "$hz30" = 1 ]; then
    modus="$(modus_30hz < "$log/bildschirm.txt")"
    if [ -n "$modus" ]; then wlr-randr --output "$ausgang" --mode "$modus"; else echo "Monitor bietet keine 30 Hz an" > "$log/hinweis.txt"; fi
  fi
  sleep 1; wlr-randr > "$log/bildschirm.txt" 2>&1
fi
browser="$(command -v chromium || command -v chromium-browser)" || { echo "Chromium fehlt" >&2; exit 1; }
exec "$browser" --kiosk --ozone-platform=wayland --user-data-dir="$log/profil" --no-first-run --noerrdialogs \
  --password-store=basic --autoplay-policy=no-user-gesture-required --enable-logging=stderr "$adresse" 2> "$log/browser.log"
