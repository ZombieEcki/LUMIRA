# Auswertung als reine Funktionen (stdin → stdout), damit messen.test.sh sie ohne Pi prüfen kann

# wlr-randr-Ausgabe → Name des ersten Bildschirms
ausgang_name() { awk '/^[^ \t]/ { print $1; exit }'; }

# wlr-randr-Ausgabe → „1920x1080@30.000000“, wenn der erste Bildschirm seine aktuelle Auflösung auch mit 30 Hz kann
modus_30hz() {
  awk '/^[^ \t]/ { if (++n > 1) exit }
    / px, .* Hz/ { if ($0 ~ /current/) akt = $1; if ($3 >= 29.9 && $3 <= 30.1) hz[$1] = $3 }
    END { if (akt in hz) print akt "@" hz[akt] }'
}

# Gerätename aus /proc/device-tree/model → pi3, pi5 …
modell_kurz() { tr -d '\0' | sed -nE 's/^Raspberry Pi ([0-9]+).*/pi\1/p'; }

# /proc/stat → „gesamt untätig“
cpu_zaehler() { awk '/^cpu / { for (i = 2; i <= 9; i++) g += $i; print g, $5 + $6; exit }'; }

# browser.log → „mittlere Bilder;kleinste Bilder;längste Pause;verlorene Bilder“
bilder_auswerten() {
  grep -o 'MESSUNG bilder=[0-9.]*;pause=[0-9]*;verloren=[0-9]*' | awk -F'[=;]' '
    NR > 1 { n++; s += $2; if (n == 1 || $2 < min) min = $2; if ($4 > max) max = $4; v += $6 }
    END { if (n) printf "%.1f;%.1f;%d;%d\n", s / n, min, max, v; else print "-;-;-;-" }'
}

# CSV von messen.sh → „mittlere CPU;höchste CPU;höchster RAM;höchste Temperatur;gedrosselt ja|nein“
werte_auswerten() {
  awk -F';' 'NR > 1 { n++; s += $2; if ($2 > c) c = $2; if ($3 > r) r = $3; if ($4 != "-" && $4 + 0 > t) t = $4 + 0; if ($5 != "0x0" && $5 != "-") g = 1 }
    END { if (n) printf "%.0f;%.0f;%d;%s;%s\n", s / n, c, r, t ? sprintf("%.1f", t) : "-", g ? "ja" : "nein"; else print "-;-;-;-;-" }'
}
