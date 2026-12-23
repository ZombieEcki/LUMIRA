// Feuerwerk aus „Feierabend!“ (KZB-Portal), fest auf 30 Bilder pro Sekunde.
// Der Canvas bleibt durchsichtig und liegt hinter Uhr und Kalender.
//   const fw = feuerwerk(canvas, { sparsam: true });  fw.start();  fw.stop();
// sparsam: weniger Funken, halbe Auflösung · finale: so lange (ms) knallt es dicht, danach ruhiger
// bild: wird nach jedem gezeichneten Bild aufgerufen
function feuerwerk(cv, { sparsam = false, finale = 9000, bild } = {}) {
  const x = cv.getContext('2d'), R = [], P = [];
  const FARBEN = ['#ff9a1f', '#ffbe63', '#ffd54f', '#ff9a1f', '#ffbe63', '#fff3d6', '#e53935', '#43a047', '#1e88e5', '#8e24aa', '#f48fb1'];
  const zf = () => FARBEN[Math.random() * FARBEN.length | 0];
  const teil = sparsam ? .4 : 1;
  let raf = 0, t0 = null, last = 0, naechste = 0, w = 0, h = 0, k = 1;

  const groesse = () => {
    const d = sparsam ? .5 : Math.min(devicePixelRatio || 1, 2);
    w = cv.clientWidth; h = cv.clientHeight; k = Math.min(1.3, Math.max(.6, Math.min(w, h) / 700));
    cv.width = w * d; cv.height = h * d; x.setTransform(d, 0, 0, d, 0, 0); x.lineCap = 'round';
    x.globalCompositeOperation = 'lighter';
  };
  const platzen = (r, dicht) => {
    const n = Math.min((dicht ? 90 : 50) * teil, 1400 * teil - P.length), f = Math.random() < .25 ? null : r.f; // ab und zu bunt gemischt
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = (1 + Math.random() * 3.5) * k;
      P.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, z: .010 + Math.random() * .012, f: f || zf() });
    }
  };
  // Schweif = Strich entlang der Bewegung (Verblassen des alten Bildes hinterlässt Schlieren)
  const strich = (p, laenge) => { x.beginPath(); x.moveTo(p.x - p.vx * laenge, p.y - p.vy * laenge); x.lineTo(p.x, p.y); x.stroke(); };

  const schritt = now => {
    if (t0 === null) { t0 = last = naechste = now; groesse(); }
    const dt = Math.min((now - last) / 16.7, 3), dicht = now - t0 < finale, reibung = .985 ** dt;
    last = now;
    if (now >= naechste) {
      naechste = now + (dicht ? 200 + Math.random() * 350 : 1100 + Math.random() * 1300);
      const g = .12 * k, ziel = h * (.45 + Math.random() * .4);
      R.push({ x: w * (.1 + Math.random() * .8), y: h, vx: (Math.random() - .5) * 1.2 * k, vy: -Math.sqrt(2 * g * ziel), g, f: zf() });
    }
    x.clearRect(0, 0, w, h);
    x.globalAlpha = 1; x.strokeStyle = '#ffe2b0'; x.lineWidth = 2.5;
    for (let i = R.length; i--;) {
      const r = R[i]; r.x += r.vx * dt; r.y += r.vy * dt; r.vy += r.g * dt; strich(r, 4);
      if (r.vy >= -.6) { R.splice(i, 1); platzen(r, dicht); }
    }
    x.lineWidth = 2.2;
    for (let i = P.length; i--;) {
      const p = P[i]; p.vx *= reibung; p.vy = p.vy * reibung + .04 * k * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.l -= p.z * dt;
      if (p.l <= 0) { P.splice(i, 1); continue; }
      x.globalAlpha = p.l; x.strokeStyle = p.f; strich(p, 3);
    }
    if (bild) bild(now);
  };
  const tick = now => { raf = requestAnimationFrame(tick); if (now - last >= 29) schritt(now); };
  const ro = new ResizeObserver(() => { if (t0 !== null) groesse(); });
  return {
    schritt,
    start() { if (!raf) { ro.observe(cv); raf = requestAnimationFrame(tick); } },
    stop() { cancelAnimationFrame(raf); raf = 0; ro.disconnect(); x.clearRect(0, 0, w, h); },
  };
}
