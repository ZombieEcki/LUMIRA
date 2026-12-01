// LUMIRA Self-Service-Portal – Frontend.
// Ein Web-Konfigurator für zwei Kontexte (Setup-AP und Heimnetz), siehe
// concept/selfservice.md. Reines Vanilla-JS, kein Build-Schritt.
(function () {
  "use strict";

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var STATUS = null;
  var SETTINGS = null;

  function api(path, opts) {
    opts = opts || {};
    var init = {
      method: opts.method || "GET",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin"
    };
    if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    return fetch(path, init).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.error || ("HTTP " + res.status));
          err.field = data.field;
          throw err;
        }
        return data;
      });
    });
  }

  // Hinweis unten; type "error" bleibt stehen (overlay.js)
  function toast(msg, type) { window.LumiraOverlay.notify(msg, { type: type }); }

  function show(el) { el.hidden = false; }
  function hide(el) { el.hidden = true; }

  // ---------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------
  function boot() {
    api("/api/status").then(function (status) {
      STATUS = status;
      if (status.mode === "SETUP") return showSetup();
      return api("/api/auth/status").then(function (auth) {
        if (auth.pinSet && !auth.authenticated) return showLogin();
        return showApp();
      });
    }).catch(function (err) {
      document.body.innerHTML = "<div class=\"center-screen\"><div class=\"card card-narrow\">" +
        "<h2>Fehler</h2><p class=\"sub\">" + escapeHtml(err.message) + "</p></div></div>";
    });
  }

  function escapeHtml(s) {
    var d = document.createElement("div");
    d.textContent = String(s == null ? "" : s);
    return d.innerHTML;
  }

  // ---------------------------------------------------------------------
  // Setup-Bildschirm (Access-Point-Modus)
  // ---------------------------------------------------------------------
  var selectedSsid = "";

  function showSetup() {
    show($("#setup-screen"));
    $("#setup-portal-url").textContent = (STATUS.portalUrl || "").replace(/^https?:\/\//, "");
    loadWifiList();
    $("#wifi-rescan").addEventListener("click", loadWifiList);
    $("#setup-connect").addEventListener("click", connectWifi);
    // Zurück im Setup-WLAN nach einem Fehlversuch (Seite neu geöffnet): Grund gleich zeigen
    api("/api/wifi/attempt").then(function (a) { if (a.state === "failed") setupFailed(a.message); }).catch(function () {});
  }

  function loadWifiList() {
    var list = $("#wifi-list");
    list.innerHTML = '<div class="save-hint">Suche läuft…</div>';
    api("/api/wifi/scan").then(function (data) {
      var nets = data.networks || [];
      if (!nets.length) {
        list.innerHTML = '<div class="save-hint">Keine Netzwerke gefunden.</div>';
        return;
      }
      list.innerHTML = "";
      nets.forEach(function (n) {
        var row = document.createElement("div");
        row.className = "wifi-item";
        row.innerHTML = '<span class="ssid">' + escapeHtml(n.ssid) + (n.secure ? " · gesichert" : "") + '</span>' +
          '<span class="sig">' + n.signal + '%</span>';
        row.addEventListener("click", function () {
          $all(".wifi-item", list).forEach(function (r) { r.classList.remove("sel"); });
          row.classList.add("sel");
          selectedSsid = n.ssid;
          $("#setup-ssid").value = n.ssid;
          $("#setup-psk").focus();
        });
        list.appendChild(row);
      });
    }).catch(function (err) {
      list.innerHTML = '<div class="save-hint">Scan fehlgeschlagen: ' + escapeHtml(err.message) + "</div>";
    });
  }

  function connectWifi() {
    var ssid = $("#setup-ssid").value.trim();
    var psk = $("#setup-psk").value;
    var msg = $("#setup-msg");
    var btn = $("#setup-connect");
    msg.innerHTML = "";
    if (!ssid) { msg.innerHTML = '<div class="msg error">Bitte zuerst ein Netzwerk auswählen.</div>'; return; }
    if (psk && (psk.length < 8 || psk.length > 63)) { msg.innerHTML = '<div class="msg error">Ein WLAN-Passwort hat 8 bis 63 Zeichen. Bitte prüfen.</div>'; return; }
    btn.disabled = true;
    $("#setup-psk").disabled = true;
    $("#setup-status").textContent = "Verbinde…";
    api("/api/wifi/connect", { method: "POST", body: { ssid: ssid, psk: psk } }).then(function () {
      waitForWifi(ssid);
    }).catch(function (err) { setupFailed(err.message); });
  }

  function setupFailed(text) {
    $("#setup-connect").disabled = false;
    var p = $("#setup-psk");
    p.disabled = false;
    p.value = "";
    $("#setup-status").textContent = "";
    $("#setup-msg").innerHTML = '<div class="msg error">' + escapeHtml(text) + "</div>";
    p.focus();
  }

  // Der Pi hat nur einen WLAN-Chip: Beim Wechsel ist „LUMIRA-Setup“ kurz weg.
  // Wir fragen deshalb abwechselnd hier (Setup-WLAN wieder da → Fehler zeigen)
  // und unter der Heimnetz-Adresse (Wechsel geklappt → dorthin springen).
  function waitForWifi(ssid) {
    var home = (STATUS && STATUS.portalUrl) || "http://lumira.local:8092";
    var started = Date.now();
    var manual = false;
    $("#setup-status").textContent = "";
    $("#setup-msg").innerHTML = '<div class="msg">LUMIRA verbindet sich mit „' + escapeHtml(ssid) + '“ … Dein Handy verliert dabei kurz die Verbindung zu „LUMIRA-Setup“. ' +
      "Diese Seite wechselt von selbst ins Heimnetz, sobald es geklappt hat.</div>";
    function ask(url) {
      var ctl = window.AbortController ? new AbortController() : null;
      var t = setTimeout(function () { if (ctl) ctl.abort(); }, 3000);
      return fetch(url, { cache: "no-store", signal: ctl ? ctl.signal : undefined })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; })
        .then(function (d) { clearTimeout(t); return d; });
    }
    function tick() {
      Promise.all([ask("/api/wifi/attempt"), ask(home + "/api/wifi/attempt")]).then(function (r) {
        var here = r[0], there = r[1];
        if ((there && there.state === "connected" && there.ssid === ssid) || (here && here.state === "connected")) {
          location.href = home + "/";
          return;
        }
        if (here && here.state === "failed") { setupFailed(here.message); return; }
        var waited = Date.now() - started;
        // Nach einer Minute ohne Rückmeldung: Anleitung zeigen, weiter im Hintergrund prüfen
        if (waited > 60000 && !manual) {
          manual = true;
          $("#setup-msg").innerHTML = '<div class="msg">Noch keine Rückmeldung. Verbinde dein Handy mit „' + escapeHtml(ssid) + '“ und öffne ' +
            '<b>' + escapeHtml(home.replace(/^https?:\/\//, "")) + "</b>. Ist dort nichts zu erreichen, verbinde dich wieder mit „LUMIRA-Setup“ – " +
            "hier steht dann, was nicht geklappt hat.</div>";
        }
        if (waited < 5 * 60000) setTimeout(tick, 2500);
      });
    }
    setTimeout(tick, 3000);
  }

  // ---------------------------------------------------------------------
  // Login
  // ---------------------------------------------------------------------
  function showLogin() {
    show($("#login-screen"));
    $("#login-submit").addEventListener("click", doLogin);
    $("#login-pin").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
  }

  function doLogin() {
    var pin = $("#login-pin").value.trim();
    var msg = $("#login-msg");
    msg.innerHTML = "";
    var remember = $("#login-remember").checked;
    api("/api/auth/login", { method: "POST", body: { pin: pin, remember: remember } }).then(function () {
      hide($("#login-screen"));
      showApp();
    }).catch(function (err) {
      msg.innerHTML = '<div class="msg error">' + escapeHtml(err.message) + "</div>";
    });
  }

  // ---------------------------------------------------------------------
  // Haupt-App
  // ---------------------------------------------------------------------
  function showApp() {
    return api("/api/settings").then(function (settings) {
      SETTINGS = settings;
      show($("#app"));
      applyEdition();
      populateForm();
      wireNav();
      wireSaves();
      wireSteuerung();
      wireWlan();
      wireSicherheit();
      wireAppPage();
      wireStandortSearch();
      wireAlarmSound();
      $("#addBday").addEventListener("click", function () {
        var first = FP_MEMBERS[0];
        $("#bdays").appendChild(bdayRow(first ? { memberId: first.id, name: first.name, date: "" } : { name: "", date: "" }));
      });
      $("#addAnniversary").addEventListener("click", function () {
        if ($all("#anniversaries .term-row").length >= 10) return;
        var used = collectAnniversaryRows().map(function (a) { return a.type; });
        $("#anniversaries").appendChild(annRow({ type: used.indexOf("wedding") === -1 ? "wedding" : "together", date: "" }));
      });
      $("#addCountdown").addEventListener("click", function () { $("#countdowns").appendChild(countdownRow({ label: "", date: "" })); });
      if (STATUS.edition.flags.hasFamily && window.LumiraFamilyPlan) {
        window.LumiraFamilyPlan.init({
          api: api,
          toast: toast,
          datePicker: datePicker,
          getSettings: function () { return SETTINGS; },
          setSettings: function (s) { SETTINGS = s; applyModuleState(true); },
          confirmExtras: function () { return confirmExtras(Object.assign({}, SETTINGS, { familyPlan: Object.assign({}, SETTINGS.familyPlan, { enabled: true }) })); },
          onPlanChange: function (plan) { setFamilyMembers(plan.members || []); renderStartFamily(plan); renderMemberChip(plan.members || []); }
        });
      }
      if (window.LumiraUpdates) {
        window.LumiraUpdates.init({ toast: toast, goPage: goPage, onStatus: renderUpdateTile });
      }
      if (window.LumiraAmbient) {
        window.LumiraAmbient.init({ toast: toast, onStatus: renderAmbientStart });
        $("#start-amb-sw").addEventListener("click", function () {
          window.LumiraAmbient.setEnabled($("#start-amb-sw").getAttribute("aria-checked") !== "true");
        });
      }
      if (STATUS.edition.flags.hasFamily && window.LumiraSpruche) {
        window.LumiraSpruche.init({
          toast: toast,
          getSettings: function () { return SETTINGS; },
          alarmOn: alarmEnabled,
          currentPage: function () { return currentPage; }
        });
      }
      if (window.LumiraWeather) {
        window.LumiraWeather.init({
          toast: toast,
          getSettings: function () { return SETTINGS; },
          currentPage: function () { return currentPage; }
        });
      }
      if (window.LumiraClock) {
        window.LumiraClock.init({
          toast: toast,
          getSettings: function () { return SETTINGS; },
          currentPage: function () { return currentPage; },
          // Position geändert: Aufbau-Ansicht auf Start mitziehen
          onChange: function (c) { CLK = c; renderModulePreview(); },
          // Schalter „Uhr“: wie Bildschirm → Übersicht (MagicMirror startet neu)
          setModule: function (on) {
            var mods = Object.assign({}, (SETTINGS && SETTINGS.modules) || {}, { clock: !!on });
            return api("/api/settings", { method: "POST", body: { modules: mods } }).then(function (settings) {
              SETTINGS = settings;
              applyModuleState();
            });
          }
        });
      }
      if (window.LumiraCalendar && STATUS.edition.flags.hasCal) {
        window.LumiraCalendar.init({
          toast: toast,
          getSettings: function () { return SETTINGS; },
          currentPage: function () { return currentPage; },
          onChange: function (k) { CAL = k; renderModulePreview(); },
          // Schalter „Kalender“: wie Bildschirm → Übersicht (MagicMirror startet neu)
          setModule: function (on) {
            var mods = Object.assign({}, (SETTINGS && SETTINGS.modules) || {}, { calendar: !!on });
            return api("/api/settings", { method: "POST", body: { modules: mods } }).then(function (settings) {
              SETTINGS = settings;
              applyModuleState();
            });
          }
        });
      }
      if (window.LumiraNews) {
        window.LumiraNews.init({
          toast: toast,
          getSettings: function () { return SETTINGS; },
          currentPage: function () { return currentPage; },
          // Schalter „Nachrichten“: wie Bildschirm → Übersicht (MagicMirror startet neu)
          setModule: function (on) {
            var mods = Object.assign({}, (SETTINGS && SETTINGS.modules) || {}, { news: !!on });
            return api("/api/settings", { method: "POST", body: { modules: mods } }).then(function (settings) {
              SETTINGS = settings;
              applyModuleState();
            });
          }
        });
      }
      if (window.LumiraLayout) {
        window.LumiraLayout.init({ toast: toast, currentPage: function () { return currentPage; } });
      }
      if (window.LumiraTodo) {
        window.LumiraTodo.init({
          toast: toast,
          getSettings: function () { return SETTINGS; },
          currentPage: function () { return currentPage; },
          onChange: function (d) { TODO = d; renderModulePreview(); },
          datePicker: datePicker,
          // Schalter „To-do-Liste“: wie Bildschirm → Übersicht (MagicMirror startet neu)
          setModule: function (on) {
            var mods = Object.assign({}, (SETTINGS && SETTINGS.modules) || {}, { todo: !!on });
            return (on ? confirmExtras(Object.assign({}, SETTINGS, { modules: mods })) : Promise.resolve(true)).then(function (ok) {
              if (!ok) return false;
              return api("/api/settings", { method: "POST", body: { modules: mods } }).then(function (settings) {
                SETTINGS = settings;
                applyModuleState();
              });
            });
          }
        });
      }
      if (window.LumiraDoorbell) {
        window.LumiraDoorbell.init({
          toast: toast,
          currentPage: function () { return currentPage; },
          // Schalter „Türklingel“: wie Bildschirm → Übersicht (MagicMirror startet neu)
          setModule: function (on) {
            var mods = Object.assign({}, (SETTINGS && SETTINGS.modules) || {}, { doorbell: !!on });
            return api("/api/settings", { method: "POST", body: { modules: mods } }).then(function (settings) {
              SETTINGS = settings;
              applyModuleState();
            });
          }
        });
      }
      wireTheme();
      wireLogout();
      $("#reload-btn").addEventListener("click", function () {
        this.classList.add("is-spinning");
        location.reload();
      });
      if (STATUS.edition.flags.hasFamily) wireMemberMenu();
      // Wetter-Teile für die Aufbau-Ansicht auf Start und die Übersicht
      api("/api/weather").then(function (w) { WX = w; renderModulePreview(); renderModuleList(); }).catch(function () {});
      api("/api/clock").then(function (c) { CLK = c; renderModulePreview(); }).catch(function () {});
      if (STATUS.edition.flags.hasCal) api("/api/calendar").then(function (k) { CAL = k; renderModulePreview(); }).catch(function () {});
      renderGreeting();
      renderStartNext();
      loadWeather();
      applyModuleState();
      renderModulePreview();
      wireMirrorLive();
      refreshStatus();
      setInterval(refreshStatus, 5000);
      setInterval(renderGreeting, 60 * 1000);
    });
  }

  function applyEdition() {
    var flags = STATUS.edition.flags;
    $("#lbl-personname").textContent = STATUS.edition.personLabel;
    // Alles mit data-need (Kacheln, Karten, Links) nur in passenden Editionen
    $all("[data-need]").forEach(function (el) {
      if (!flags[el.getAttribute("data-need")]) el.hidden = true;
    });
    $("#card-alarm-actions").hidden = !flags.hasAlarm;
    $("#info-edition").textContent = STATUS.edition.name;
    $("#info-hostname").textContent = STATUS.hostname;
    $("#info-portal").textContent = (STATUS.portalUrl || "").replace(/^https?:\/\//, "");
    $("#info-portal-host").textContent = (STATUS.portalUrl || "").replace(/^https?:\/\//, "").replace(/:\d+$/, "");
    renderIpInfo();
  }

  // IPv4-Adresse(n) unter Info, plus Portal-Adresse per IP
  function renderIpInfo() {
    var list = (STATUS.network && STATUS.network.ipv4) || [];
    var port = ((STATUS.portalUrl || "").match(/:(\d+)$/) || [])[1] || "8092";
    $("#info-ipv4").textContent = list.length ? list.map(function (a) { return a.address + " (" + a.iface + ")"; }).join(", ") : "keine Verbindung";
    $("#info-portal-ip").textContent = list.length ? list[0].address + ":" + port : "–";
  }

  function populateForm() {
    var s = SETTINGS;
    renderBdays(s.family.birthdays || []);
    renderCountdowns(s.family.countdowns || []);
    renderAnniversaries(anniversariesOf(s.family));

    $("#loc-name").value = s.location.name || "";
    $("#loc-lat").value = s.location.lat;
    $("#loc-lon").value = s.location.lon;

    $("#personName").value = s.person.name || "";
    $("#alarmTitle").value = s.alarm.title || "";
    $("#alarmDuration").value = s.alarm.alarmDuration;
    $("#infoDuration").value = s.alarm.infoDuration;
    $("#returnDuration").value = s.alarm.returnDuration;
    setSwitch($("#sw-sound"), !!s.alarm.playSound);
    $("#haWebhookUrl").value = s.alarm.haWebhookUrl || "";
    $("#relayUrl").value = s.alarm.relayUrl || "";
    $("#alarm-sound-hint").textContent = s.alarm.soundFile ? "Eigener Ton: " + s.alarm.soundFile : "Standardton";
    $("#alarm-sound-reset").hidden = !s.alarm.soundFile;

  }

  function setSwitch(el, on) {
    el.setAttribute("aria-checked", on ? "true" : "false");
    el.onclick = function () { el.setAttribute("aria-checked", el.getAttribute("aria-checked") === "true" ? "false" : "true"); };
  }
  function switchOn(el) { return el.getAttribute("aria-checked") === "true"; }

  // ---------------------------------------------------------------------
  // Wichtige Termine: Geburtstage (verknüpft mit den Familienmitgliedern des
  // Familienplans), Hochzeitstag, Countdowns. settings.json speichert das
  // Format von MMM-SmartCompliments ("MM-TT" / "JJJJ-MM-TT"), hier wird
  // deutsch angezeigt und eingegeben ("TT.MM." / "TT.MM.JJJJ").
  // ---------------------------------------------------------------------
  var FP_MEMBERS = [];          // Familienmitglieder aus dem Familienplan
  var OTHER = "__other";

  function mmddToDe(s) {
    var m = /^(\d{2})-(\d{2})$/.exec(String(s || ""));
    return m ? m[2] + "." + m[1] + "." : String(s || "");
  }
  function fullToDe(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    return m ? m[3] + "." + m[2] + "." + m[1] : String(s || "");
  }

  // ---------------------------------------------------------------------
  // Eigener Kalender für Datumsfelder („TT.MM.“ bzw. „TT.MM.JJJJ“). Das Feld
  // bleibt tippbar; der Kalender öffnet per Klick aufs Symbol, per Klick ins
  // Feld oder mit Pfeil runter. Pfeiltasten wandern durch die Tage,
  // Bild auf/ab blättert Monate, Enter wählt, Esc schließt.
  // ---------------------------------------------------------------------
  var MONTHS_DP = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var DP_OPEN = null;

  function dpPad(n) { return (n < 10 ? "0" : "") + n; }
  function dpParse(s, withYear) {
    var m = /^(\d{1,2})\.(\d{1,2})\.?(\d{4})?$/.exec(String(s || "").trim());
    if (!m) return null;
    var d = Number(m[1]), mo = Number(m[2]) - 1, y = m[3] ? Number(m[3]) : null;
    if (mo < 0 || mo > 11 || d < 1 || d > 31) return null;
    return { d: d, m: mo, y: withYear ? y : null };
  }
  function dpDaysIn(y, m) {
    // Ohne Jahr hat der Februar 29 Tage (Geburtstag am 29.02.)
    return new Date(y == null ? 2024 : y, m + 1, 0).getDate();
  }
  function dpClose(focusInput) {
    if (!DP_OPEN) return;
    var o = DP_OPEN; DP_OPEN = null;
    o.wrap.classList.remove("open");
    o.btn.setAttribute("aria-expanded", "false");
    if (focusInput) o.input.focus();
  }
  document.addEventListener("click", function (e) {
    if (DP_OPEN && !DP_OPEN.wrap.contains(e.target)) dpClose(false);
  });

  function datePicker(input, opts) {
    var withYear = !!(opts && opts.withYear);
    var wrap = document.createElement("div");
    wrap.className = "dp-wrap";
    if (input.style.maxWidth) { wrap.style.maxWidth = input.style.maxWidth; input.style.maxWidth = ""; }
    if (input.parentNode) input.parentNode.replaceChild(wrap, input);
    wrap.appendChild(input);
    input.setAttribute("autocomplete", "off");

    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "dp-btn"; btn.tabIndex = -1;
    btn.setAttribute("aria-label", "Kalender öffnen");
    btn.setAttribute("aria-haspopup", "dialog"); btn.setAttribute("aria-expanded", "false");
    btn.appendChild(svgIcon("calendar"));
    wrap.appendChild(btn);

    var pop = document.createElement("div");
    pop.className = "dp-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Datum wählen");
    wrap.appendChild(pop);

    var today = new Date();
    var view = { y: today.getFullYear(), m: today.getMonth(), mode: "days" };
    var focusDay = 1;
    var self = { wrap: wrap, btn: btn, input: input };

    function selected() { return dpParse(input.value, withYear); }

    function headBtn(cls, icon, label, fn) {
      var b = document.createElement("button");
      b.type = "button"; b.className = cls; b.setAttribute("aria-label", label);
      if (icon) b.appendChild(svgIcon(icon));
      b.addEventListener("click", function (e) { e.stopPropagation(); fn(); });
      return b;
    }

    function render() {
      pop.innerHTML = "";
      var head = document.createElement("div"); head.className = "dp-head";
      if (view.mode === "years") {
        var start = Math.floor(view.y / 12) * 12;
        head.appendChild(headBtn("dp-nav", "chev-l", "Frühere Jahre", function () { view.y -= 12; render(); }));
        var t = document.createElement("span"); t.className = "dp-title"; t.textContent = start + " – " + (start + 11);
        head.appendChild(t);
        head.appendChild(headBtn("dp-nav", "chev", "Spätere Jahre", function () { view.y += 12; render(); }));
        pop.appendChild(head);
        var yg = document.createElement("div"); yg.className = "dp-years";
        var sel = selected();
        for (var y = start; y < start + 12; y++) {
          (function (yy) {
            var b = document.createElement("button"); b.type = "button"; b.className = "dp-year"; b.textContent = yy;
            if (sel && sel.y === yy) b.classList.add("sel");
            if (yy === today.getFullYear()) b.classList.add("today");
            b.addEventListener("click", function (e) { e.stopPropagation(); view.y = yy; view.mode = "days"; render(); focusGrid(); });
            yg.appendChild(b);
          })(y);
        }
        pop.appendChild(yg);
        return;
      }
      head.appendChild(headBtn("dp-nav", "chev-l", "Vorheriger Monat", function () { shiftMonth(-1); }));
      var title;
      if (withYear) {
        title = headBtn("dp-title dp-title-btn", null, "Jahr wählen", function () { view.mode = "years"; render(); });
        title.textContent = MONTHS_DP[view.m] + " " + view.y;
      } else {
        title = document.createElement("span"); title.className = "dp-title"; title.textContent = MONTHS_DP[view.m];
      }
      head.appendChild(title);
      head.appendChild(headBtn("dp-nav", "chev", "Nächster Monat", function () { shiftMonth(1); }));
      pop.appendChild(head);

      var grid = document.createElement("div"); grid.className = "dp-grid"; grid.setAttribute("role", "grid");
      ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].forEach(function (w) {
        var h = document.createElement("span"); h.className = "dp-wd"; h.textContent = w; grid.appendChild(h);
      });
      // Wochentage nach dem angezeigten (bzw. ohne Jahr: dem aktuellen) Jahr
      var first = (new Date(view.y, view.m, 1).getDay() + 6) % 7;
      for (var i = 0; i < first; i++) grid.appendChild(document.createElement("span"));
      var n = dpDaysIn(withYear ? view.y : null, view.m);
      if (focusDay > n) focusDay = n;
      var sel2 = selected();
      for (var d = 1; d <= n; d++) {
        (function (dd) {
          var b = document.createElement("button"); b.type = "button"; b.className = "dp-day"; b.textContent = dd;
          b.dataset.day = dd;
          b.tabIndex = dd === focusDay ? 0 : -1;
          var isSel = sel2 && sel2.d === dd && sel2.m === view.m && (!withYear || sel2.y === view.y);
          if (isSel) { b.classList.add("sel"); b.setAttribute("aria-selected", "true"); }
          if (dd === today.getDate() && view.m === today.getMonth() && (!withYear || view.y === today.getFullYear())) b.classList.add("today");
          b.setAttribute("aria-label", dd + ". " + MONTHS_DP[view.m] + (withYear ? " " + view.y : ""));
          b.addEventListener("click", function (e) { e.stopPropagation(); pick(dd); });
          grid.appendChild(b);
        })(d);
      }
      grid.addEventListener("keydown", onGridKey);
      pop.appendChild(grid);
    }

    function shiftMonth(delta) {
      view.m += delta;
      if (view.m < 0) { view.m = 11; view.y--; }
      if (view.m > 11) { view.m = 0; view.y++; }
      render();
    }

    function focusGrid() {
      var b = pop.querySelector('.dp-day[data-day="' + focusDay + '"]');
      if (b) b.focus();
    }

    function onGridKey(e) {
      var n = dpDaysIn(withYear ? view.y : null, view.m);
      var step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key];
      if (e.key === "Escape") { e.preventDefault(); dpClose(true); return; }
      if (e.key === "PageDown" || e.key === "PageUp") { e.preventDefault(); shiftMonth(e.key === "PageDown" ? 1 : -1); focusGrid(); return; }
      if (!step) return;
      e.preventDefault();
      var next = focusDay + step;
      if (next < 1) { shiftMonth(-1); focusDay = dpDaysIn(withYear ? view.y : null, view.m) + next; render(); }
      else if (next > n) { focusDay = next - n; shiftMonth(1); }
      else { focusDay = next; render(); }
      focusGrid();
    }

    function pick(d) {
      input.value = dpPad(d) + "." + dpPad(view.m + 1) + "." + (withYear ? view.y : "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      dpClose(true);
    }

    function open() {
      if (DP_OPEN && DP_OPEN !== self) dpClose(false);
      var s = selected();
      if (s) { view.m = s.m; focusDay = s.d; if (withYear && s.y) view.y = s.y; else if (!withYear) view.y = today.getFullYear(); }
      else { view.y = today.getFullYear(); view.m = today.getMonth(); focusDay = today.getDate(); }
      view.mode = "days";
      render();
      DP_OPEN = self;
      wrap.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      // Ausweichen, wenn links/unten kein Platz ist
      pop.classList.remove("to-right", "to-top");
      pop.style.right = "";
      var r = pop.getBoundingClientRect();
      if (r.left < 8) pop.classList.add("to-right");
      else if (r.right > document.documentElement.clientWidth - 8) pop.style.right = (r.right - document.documentElement.clientWidth + 8) + "px";
      if (r.bottom > window.innerHeight - 8 && wrap.getBoundingClientRect().top > r.height + 16) pop.classList.add("to-top");
    }

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (DP_OPEN === self) dpClose(true); else { open(); focusGrid(); }
    });
    input.addEventListener("click", function () { if (DP_OPEN !== self) open(); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); if (DP_OPEN !== self) open(); focusGrid(); }
      else if (e.key === "Escape" || e.key === "Tab") dpClose(false);
    });
    // Beim Tippen den Kalender mitführen
    input.addEventListener("input", function () {
      if (DP_OPEN !== self) return;
      var s = selected();
      if (s) { view.m = s.m; focusDay = s.d; if (withYear && s.y) view.y = s.y; render(); }
    });
    pop.addEventListener("click", function (e) { e.stopPropagation(); });
    return wrap;
  }

  // Neue Mitgliederliste: Auswahl aktualisieren, alte Einträge ohne
  // Verknüpfung per Namen verknüpfen (wird beim nächsten Speichern übernommen).
  function setFamilyMembers(members) {
    var current = $("#bdays") ? collectBdayRows() : [];
    FP_MEMBERS = members.slice();
    current.forEach(function (b) {
      if (b.memberId && !FP_MEMBERS.some(function (m) { return m.id === b.memberId; })) delete b.memberId;
      if (b.memberId) return;
      var match = FP_MEMBERS.filter(function (m) { return m.name.trim().toLowerCase() === b.name.trim().toLowerCase(); })[0];
      if (match) b.memberId = match.id;
    });
    renderBdays(current, true);
  }

  function renderBdays(list, raw) {
    var wrap = $("#bdays");
    wrap.innerHTML = "";
    list.forEach(function (b) { wrap.appendChild(bdayRow(raw ? b : { memberId: b.memberId, name: b.name, date: mmddToDe(b.date) })); });
  }

  function bdayRow(b) {
    var row = document.createElement("div");
    row.className = "term-row";
    // Verknüpfung merken, auch wenn die Mitglieder noch nicht geladen sind
    row.dataset.memberId = b.memberId || "";
    var sel = document.createElement("select");
    sel.setAttribute("aria-label", "Person");
    var linked = b.memberId && FP_MEMBERS.some(function (m) { return m.id === b.memberId; });
    FP_MEMBERS.forEach(function (m) {
      var o = document.createElement("option"); o.value = m.id; o.textContent = m.name;
      // Avatar im eigenen Auswahlfeld (select.js)
      o.dataset.initial = (m.name || "?").charAt(0).toUpperCase();
      if (m.color) o.dataset.color = m.color;
      var src = memberAvatarSrc(m);
      if (src) o.dataset.img = src;
      if (linked && m.id === b.memberId) o.selected = true;
      sel.appendChild(o);
    });
    var other = document.createElement("option"); other.value = OTHER; other.textContent = "Andere Person …";
    if (!linked) other.selected = true;
    sel.appendChild(other);
    var name = document.createElement("input");
    name.type = "text"; name.placeholder = "Name, z. B. Oma Erika"; name.maxLength = 40; name.className = "term-name";
    name.value = linked ? "" : (b.name || "");
    name.hidden = linked;
    var date = document.createElement("input");
    date.type = "text"; date.className = "mono-in"; date.placeholder = "TT.MM."; date.inputMode = "numeric"; date.value = b.date || "";
    date.setAttribute("aria-label", "Datum");
    var del = document.createElement("button"); del.type = "button"; del.className = "btn-x"; del.title = "entfernen"; del.textContent = "✕";
    var dateBox = datePicker(date, { withYear: false });
    sel.addEventListener("change", function () {
      row.dataset.memberId = sel.value === OTHER ? "" : sel.value;
      name.hidden = sel.value !== OTHER;
      if (!name.hidden) name.focus();
    });
    del.addEventListener("click", function () { row.remove(); });
    var who = document.createElement("div"); who.className = "term-who";
    who.appendChild(sel); who.appendChild(name);
    row.appendChild(who); row.appendChild(dateBox); row.appendChild(del);
    return row;
  }

  function collectBdayRows() {
    return $all("#bdays .term-row").map(function (row) {
      var sel = $("select", row), inputs = $all("input", row);
      var member = FP_MEMBERS.filter(function (m) { return m.id === sel.value; })[0];
      if (member) return { memberId: member.id, name: member.name, date: inputs[1].value.trim() };
      var out = { name: inputs[0].value.trim(), date: inputs[1].value.trim() };
      if (row.dataset.memberId) out.memberId = row.dataset.memberId; // noch nicht aufgelöste Verknüpfung
      return out;
    });
  }
  function collectBdays() {
    return collectBdayRows().filter(function (b) { return b.name || b.date; });
  }

  // Gemeinsame Jahrestage (Hochzeitstag, Kennenlerntag …), wie in
  // lib/family-dates.js. Ältere Einstellungen kennen nur weddingDate.
  var ANN_TYPES = [
    ["wedding", "Hochzeitstag", "ring"],
    ["together", "Jahrestag (zusammen seit)", "heart"],
    ["engaged", "Verlobungstag", "gem"],
    ["met", "Kennenlerntag", "user-group"],
    ["moved", "Einzugstag", "house"],
    ["other", "Anderer Anlass …", "star"]
  ];
  var ANN_LABEL = { wedding: "Hochzeitstag", together: "Jahrestag", engaged: "Verlobungstag", met: "Kennenlerntag", moved: "Einzugstag" };

  function anniversariesOf(fam) {
    fam = fam || {};
    if (fam.anniversaries && fam.anniversaries.length) return fam.anniversaries;
    return fam.weddingDate ? [{ type: "wedding", date: fam.weddingDate }] : [];
  }

  function renderAnniversaries(list) {
    var wrap = $("#anniversaries");
    wrap.innerHTML = "";
    list.forEach(function (a) { wrap.appendChild(annRow({ type: a.type, label: a.label, date: fullToDe(a.date) })); });
  }

  function annRow(a) {
    var row = document.createElement("div");
    row.className = "term-row ann";
    var sel = document.createElement("select");
    sel.setAttribute("aria-label", "Anlass");
    ANN_TYPES.forEach(function (t) {
      var o = document.createElement("option"); o.value = t[0]; o.textContent = t[1];
      o.dataset.icon = t[2];
      if (t[0] === (a.type || "wedding")) o.selected = true;
      sel.appendChild(o);
    });
    var name = document.createElement("input");
    name.type = "text"; name.placeholder = "z. B. Hauskauf"; name.maxLength = 40; name.className = "term-name";
    name.value = a.type === "other" ? (a.label || "") : "";
    name.hidden = a.type !== "other";
    var date = document.createElement("input");
    date.type = "text"; date.className = "mono-in"; date.placeholder = "TT.MM.JJJJ"; date.inputMode = "numeric"; date.value = a.date || "";
    date.setAttribute("aria-label", "Datum");
    var del = document.createElement("button"); del.type = "button"; del.className = "btn-x"; del.title = "entfernen"; del.textContent = "✕";
    sel.addEventListener("change", function () {
      name.hidden = sel.value !== "other";
      if (!name.hidden) name.focus();
    });
    del.addEventListener("click", function () { row.remove(); });
    var who = document.createElement("div"); who.className = "term-who";
    who.appendChild(sel); who.appendChild(name);
    row.appendChild(who); row.appendChild(datePicker(date, { withYear: true })); row.appendChild(del);
    return row;
  }

  function collectAnniversaryRows() {
    return $all("#anniversaries .term-row").map(function (row) {
      var type = $("select", row).value, inputs = $all("input", row);
      var out = { type: type, date: inputs[1].value.trim() };
      if (type === "other") out.label = inputs[0].value.trim();
      return out;
    });
  }
  function collectAnniversaries() {
    return collectAnniversaryRows().filter(function (a) { return a.date || a.label; });
  }

  function renderCountdowns(list) {
    var wrap = $("#countdowns");
    wrap.innerHTML = "";
    list.forEach(function (c) { wrap.appendChild(countdownRow({ label: c.label, date: mmddToDe(c.date) })); });
  }
  function countdownRow(c) {
    var row = document.createElement("div");
    row.className = "term-row";
    var label = document.createElement("input");
    label.type = "text"; label.placeholder = "z. B. Sommerurlaub"; label.maxLength = 40; label.value = c.label || "";
    label.setAttribute("aria-label", "Bezeichnung");
    var date = document.createElement("input");
    date.type = "text"; date.className = "mono-in"; date.placeholder = "TT.MM."; date.inputMode = "numeric"; date.value = c.date || "";
    date.setAttribute("aria-label", "Datum");
    var del = document.createElement("button"); del.type = "button"; del.className = "btn-x"; del.title = "entfernen"; del.textContent = "✕";
    del.addEventListener("click", function () { row.remove(); });
    row.appendChild(label); row.appendChild(datePicker(date, { withYear: false })); row.appendChild(del);
    return row;
  }
  function collectCountdowns() {
    return $all("#countdowns .term-row").map(function (row) {
      var inputs = $all("input", row);
      return { label: inputs[0].value.trim(), date: inputs[1].value.trim() };
    }).filter(function (c) { return c.label || c.date; });
  }

  // ---------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------
  // Bereiche (concept/portal-neuordnung.md), je mit ihren Seiten:
  // [Seite, Titel, Editions-Merkmal, Modul]. Ist das Modul aus, verschwindet
  // die Seite aus der Navigation (per Adresse bleibt sie erreichbar), ein
  // Bereich ohne sichtbare Seite verschwindet ganz. Spezialmodule (eigene
  // Anwendungen) teilen sich einen Bereich: bei einem trägt er dessen Namen,
  // ab zwei heißt er „Extras“. „Familie“ steht nicht in der Leiste, sondern im
  // Menü hinter den Avataren oben rechts.
  // Desktop: Icon-Leiste links, Handy: Tab-Leiste unten; Bereiche mit
  // mehreren Seiten zeigen oben Reiter. Die Adresse (#seite) merkt sich die
  // Seite, damit Zurück-Taste und Lesezeichen funktionieren.
  var AREAS = [
    { id: "start", label: "Start", icon: "home", pages: [["start", "Übersicht"]] },
    { id: "bildschirm", label: "Bildschirm", icon: "monitor", pages: [["module", "Übersicht"], ["uhr", "Uhr", null, "clock"], ["wetter", "Wetter"],
      ["spruche", "Sprüche", "hasFamily", "compliments"], ["kalender", "Kalender", "hasCal", "calendar"], ["news", "Nachrichten", null, "news"],
      ["bildschirm", "Dauerschleife"], ["klingel", "Türklingel", null, "doorbell"]] },
    { id: "extras", label: "Extras", icon: "grid", special: true, pages: [["familienplan", "Familienplan", "hasFamily", "familyPlan"], ["todo", "To-do", null, "todo"]] },
    { id: "alarm", label: "Alarm", icon: "flame", need: "hasAlarm", pages: [["alarm", "Alarm", null, "alarm"]] },
    { id: "einstellungen", label: "Einstellungen", icon: "gear", pages: [["standort", "Ort"], ["wlan", "WLAN"], ["sicherheit", "Sicherheit & Geräte"],
      ["info", "Updates & System"], ["app", "Als App"]] },
    { id: "familie", label: "Familie", icon: "users", need: "hasFamily", menu: true, pages: [["familie", "Besondere Tage"]] }
  ];
  // Alte Adressen (Lesezeichen, App) führen weiter
  var PAGE_ALIAS = { wetteranzeige: "wetter", wetterkarte: "wetter" };
  var currentPage = "";
  var updCount = 0;

  function moduleByKey(key) { return MODULE_LIST.filter(function (m) { return m.key === key; })[0]; }
  function pageOn(p) { return !p[3] || !SETTINGS || !moduleByKey(p[3]) || moduleOn(moduleByKey(p[3])); }

  // Alle Bereiche dieser Edition (zum Ansteuern per Adresse) …
  function editionAreas() {
    var flags = STATUS.edition.flags;
    return AREAS.filter(function (a) { return !a.need || flags[a.need]; }).map(function (a) {
      return { id: a.id, label: a.label, icon: a.icon, menu: !!a.menu, special: !!a.special, pages: a.pages.filter(function (p) { return !p[2] || flags[p[2]]; }) };
    }).filter(function (a) { return a.pages.length; });
  }

  // … und was davon in der Navigation steht (ohne ausgeschaltete Module)
  var SPECIAL_ICON = { familienplan: "users", todo: "check" };

  // Hauptmodul der Extras (öffnet beim Tippen, gibt das Symbol) – je Browser,
  // damit dafür nicht MagicMirror neu starten muss
  function extrasMain() { try { return localStorage.getItem("lumira-extras-main") || ""; } catch (e) { return ""; } }
  function setExtrasMain(page) { try { localStorage.setItem("lumira-extras-main", page); } catch (e) {} }

  // Wie viele Spezialmodule (Extras) an sind – ab zweien heißt der Bereich „Extras“
  function specialCount(s) {
    if (!s) return 0;
    var fp = STATUS.edition.flags.hasFamily && !!(s.familyPlan && s.familyPlan.enabled);
    return (fp ? 1 : 0) + (s.modules && s.modules.todo === true ? 1 : 0);
  }
  // Vor dem Einschalten des zweiten Spezialmoduls kurz warnen (Navigation ändert sich) → Promise<bool>
  function confirmExtras(after) {
    if (specialCount(SETTINGS) >= 2 || specialCount(after) < 2) return Promise.resolve(true);
    return window.LumiraOverlay.ask({
      title: "Zweites Spezialmodul einschalten?",
      text: "Damit sind Familienplan und To-do-Liste an. In der Navigation steht dann statt „Familienplan“ der Bereich „Extras“ mit beiden Modulen als Reiter.",
      mark: "restart", ok: "Einschalten"
    });
  }

  function navAreas() {
    return editionAreas().filter(function (a) { return !a.menu; }).map(function (a) {
      var pages = a.pages.filter(pageOn);
      var single = a.special && pages.length === 1;
      // Extras mit mehreren Modulen: das gewählte Hauptmodul zuerst, mit seinem Symbol
      var main = a.special && !single ? extrasMain() : "";
      if (main && pages.some(function (p) { return p[0] === main; })) {
        pages = pages.filter(function (p) { return p[0] === main; }).concat(pages.filter(function (p) { return p[0] !== main; }));
      } else main = "";
      return Object.assign({}, a, { label: single ? pages[0][1] : a.label, icon: single || main ? SPECIAL_ICON[pages[0][0]] || a.icon : a.icon, pages: pages });
    }).filter(function (a) { return a.pages.length; });
  }

  function areaOf(page) {
    return editionAreas().filter(function (a) { return a.pages.some(function (p) { return p[0] === page; }); })[0] || null;
  }

  function svgIcon(name) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "ic");
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#i-" + name);
    svg.appendChild(use);
    return svg;
  }

  function goPage(name) {
    name = PAGE_ALIAS[name] || name;
    var area = areaOf(name);
    if (!area) { name = "start"; area = areaOf("start"); }
    currentPage = name;
    if (name === "klingel" && window.LumiraDoorbell) window.LumiraDoorbell.reload();
    if (name === "wetter" && window.LumiraWeather) window.LumiraWeather.show(name);
    if (name === "uhr" && window.LumiraClock) window.LumiraClock.show();
    if (name === "kalender" && window.LumiraCalendar) window.LumiraCalendar.show();
    if (name === "news" && window.LumiraNews) window.LumiraNews.show();
    if (name === "todo" && window.LumiraTodo) window.LumiraTodo.show();
    if (name === "module" && window.LumiraLayout) window.LumiraLayout.show();
    if (name === "spruche" && window.LumiraSpruche) window.LumiraSpruche.show();
    $all(".page").forEach(function (p) { p.classList.toggle("active", p.getAttribute("data-page") === name); });
    $all("[data-area-btn]").forEach(function (b) {
      var on = b.getAttribute("data-area-btn") === area.id;
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    renderTabs(name, area);
    if (location.hash !== "#" + name) {
      try { history.replaceState(null, "", "#" + name); } catch (e) { location.hash = name; }
    }
    window.scrollTo(0, 0);
    mirrorKick();
  }

  // Reiter des Bereichs (die sichtbaren Seiten, die aktuelle immer) und Kopfzeile
  function renderTabs(name, area) {
    var nav = navAreas().filter(function (a) { return a.id === area.id; })[0];
    var tabs = area.pages.filter(function (p) { return p[0] === name || (nav && nav.pages.some(function (q) { return q[0] === p[0]; })); });
    // Reihenfolge wie in der Navigation (Extras: Hauptmodul vorn)
    var at = function (p) { var i = nav ? nav.pages.map(function (q) { return q[0]; }).indexOf(p[0]) : -1; return i === -1 ? 99 : i; };
    tabs.sort(function (x, y) { return at(x) - at(y); });
    var sub = $("#subnav");
    sub.innerHTML = "";
    sub.hidden = tabs.length < 2;
    tabs.forEach(function (p) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", p[0] === name ? "true" : "false");
      b.textContent = p[1];
      b.addEventListener("click", function () { goPage(p[0]); });
      sub.appendChild(b);
    });
    // Extras: aktuelle Seite als Hauptmodul festlegen
    if (area.special && tabs.length > 1) {
      var isMain = nav && nav.icon !== area.icon && nav.pages[0][0] === name;
      var star = document.createElement("button");
      star.type = "button";
      star.className = "subnav-star";
      star.setAttribute("aria-pressed", isMain ? "true" : "false");
      star.title = isMain ? "Öffnet beim Tippen auf Extras" : "Beim Tippen auf Extras diese Seite öffnen (und ihr Symbol zeigen)";
      star.textContent = isMain ? "★ Hauptseite" : "☆ Als Hauptseite";
      star.addEventListener("click", function () { setExtrasMain(isMain ? "" : name); renderNav(); renderTabs(name, area); });
      sub.appendChild(star);
    }
    // Kopfzeile
    if (name === "start") {
      renderGreeting();
    } else {
      var title = area.pages.filter(function (p) { return p[0] === name; })[0][1];
      // Spezialmodule: „Extras“ erst ab zweien, sonst heißt der Bereich wie das Modul (auch wenn es gerade aus ist)
      $("#area-eyebrow").textContent = nav ? nav.label : area.special ? title : area.label;
      $("#area-title").textContent = title;
      $("#area-sub").textContent = "";
    }
  }

  // Leiste und Tab-Leiste aufbauen – neu bei jeder Änderung der Module
  function renderNav() {
    ["rail", "tabbar"].forEach(function (kind) {
      var host = $('[data-areas="' + kind + '"]');
      host.innerHTML = "";
      navAreas().forEach(function (a) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = kind === "rail" ? "rail-btn" : "tab-btn";
        b.setAttribute("data-area-btn", a.id);
        b.setAttribute("aria-label", a.label);
        b.appendChild(svgIcon(a.icon));
        var lbl = document.createElement("span");
        lbl.className = "lbl";
        lbl.textContent = a.label;
        b.appendChild(lbl);
        if (a.id === "einstellungen") {
          var badge = document.createElement("span");
          badge.className = "nav-badge area-badge";
          badge.hidden = !updCount;
          badge.textContent = String(updCount);
          b.appendChild(badge);
        }
        if (currentPage && areaOf(currentPage) && areaOf(currentPage).id === a.id) {
          b.classList.add("active");
          b.setAttribute("aria-current", "page");
        }
        b.addEventListener("click", function () { goPage(a.pages[0][0]); });
        host.appendChild(b);
      });
    });
  }

  function wireNav() {
    renderNav();
    // Links innerhalb der Seiten (#seite) und Zurück-Taste
    window.addEventListener("hashchange", function () {
      var target = location.hash.replace(/^#/, "");
      if (target && target !== currentPage) goPage(target);
    });
    $("#upd-bell").addEventListener("click", function () { goPage("info"); });
    goPage(location.hash.replace(/^#/, "") || "start");
  }

  // Familien-Menü hinter den Avataren oben rechts
  // Familien-Overlay an den Avataren: wer gehört dazu, was steht an, was kann ich tun
  // (concept/overlays.md §4). Später kommt oben „angemeldet als …“ dazu.
  function wireMemberMenu() {
    var chip = $("#member-chip");
    chip.addEventListener("click", function () {
      window.LumiraOverlay.popover(chip, buildFamilyPanel, { cls: "fam-pop", label: "Familie" });
    });
  }

  function openMembers(then) {
    goPage("familienplan");
    if (window.LumiraFamilyPlan && window.LumiraFamilyPlan.showTab) window.LumiraFamilyPlan.showTab("mitglieder");
    setTimeout(then, 0);
  }

  function buildFamilyPanel(panel, close) {
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var head = panel.appendChild(el("div", "fam-head"));
    head.appendChild(el("b", null, "Familie"));
    head.appendChild(el("span", null, MEMBERS.length === 1 ? "1 Person" : MEMBERS.length + " Personen"));
    // Geburtstag je Mitglied (verknüpft, sonst gleicher Name)
    var bday = {};
    (((SETTINGS && SETTINGS.family) || {}).birthdays || []).forEach(function (b) {
      bday[b.memberId || "n:" + b.name.trim().toLowerCase()] = daysUntilMMDD(b.date, today);
    });
    var list = panel.appendChild(el("div", "fam-list"));
    MEMBERS.forEach(function (m, i) {
      var row = list.appendChild(el("button", "fam-row")); row.type = "button";
      row.appendChild(memberAvatar(m));
      var t = row.appendChild(el("span", "fam-t"));
      t.appendChild(el("b", null, m.name));
      var d = m.id in bday ? bday[m.id] : bday["n:" + m.name.trim().toLowerCase()];
      t.appendChild(el("small", d >= 0 && d <= 14 ? "is-soon" : null, (m.role === "adult" ? "Erwachsen" : "Kind") + (d >= 0 && d <= 14 ? " · Geburtstag " + whenText(d) : "")));
      row.appendChild(el("span", "fam-go", "›"));
      row.setAttribute("aria-label", m.name + " bearbeiten");
      row.addEventListener("click", function () {
        close();
        openMembers(function () { var ins = $all(".fp-name-in"); if (ins[i]) { ins[i].scrollIntoView({ block: "center" }); ins[i].focus(); } });
      });
    });
    if (!MEMBERS.length) list.appendChild(el("p", "save-hint", "Noch niemand angelegt."));
    var next = nextItems(today).filter(function (it) { return it.icon !== "refresh"; }).slice(0, 2);
    if (next.length) {
      panel.appendChild(el("p", "fam-sub", "Als Nächstes"));
      next.forEach(function (it) { panel.appendChild(nextRow(it)); });
    }
    var acts = panel.appendChild(el("div", "fam-acts"));
    function act(label, run) {
      var b = acts.appendChild(el("button", "btn small", label)); b.type = "button";
      b.addEventListener("click", function () { close(); run(); });
    }
    act("+ Mitglied", function () {
      openMembers(function () {
        var add = $all('.page[data-page="familienplan"] .btn-add').filter(function (b) { return /Mitglied/.test(b.textContent); })[0];
        if (add && !add.disabled) add.click();
      });
    });
    act("Besondere Tage", function () { goPage("familie"); });
    if (SETTINGS && SETTINGS.familyPlan && SETTINGS.familyPlan.enabled) act("Familienplan", function () {
      goPage("familienplan");
      if (window.LumiraFamilyPlan && window.LumiraFamilyPlan.showTab) window.LumiraFamilyPlan.showTab("uebersicht");
    });
  }

  // Hell / Dunkel / Auto (System), gemerkt im Browser
  function wireTheme() {
    var stored = "auto";
    try { stored = localStorage.getItem("lumira-theme") || "auto"; } catch (e) {}
    function apply(mode) {
      if (mode === "light" || mode === "dark") document.documentElement.setAttribute("data-theme", mode);
      else document.documentElement.removeAttribute("data-theme");
      $all("[data-theme-set]").forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-theme-set") === mode ? "true" : "false");
      });
      try { localStorage.setItem("lumira-theme", mode); } catch (e) {}
    }
    $all("[data-theme-set]").forEach(function (b) {
      b.addEventListener("click", function () { apply(b.getAttribute("data-theme-set")); });
    });
    apply(stored);
  }

  function wireLogout() {
    var btn = $("#logout-btn");
    btn.hidden = !(SETTINGS.portal && SETTINGS.portal.pinSet);
    btn.addEventListener("click", function () {
      api("/api/auth/logout", { method: "POST" }).then(function () { location.reload(); }).catch(function () { location.reload(); });
    });
  }

  // ---------------------------------------------------------------------
  // Speichern
  // ---------------------------------------------------------------------
  function wireSaves() {
    $all("[data-save]").forEach(function (btn) {
      btn.addEventListener("click", function () { save(btn.getAttribute("data-save"), btn); });
    });
  }

  function patchFor(section) {
    if (section === "familie") {
      return { family: { birthdays: collectBdays(), anniversaries: collectAnniversaries(), countdowns: collectCountdowns() } };
    }
    if (section === "standort") {
      return {
        location: { name: $("#loc-name").value.trim(), lat: Number($("#loc-lat").value), lon: Number($("#loc-lon").value) }
      };
    }
    if (section === "module") {
      var mods = Object.assign({}, (SETTINGS && SETTINGS.modules) || {});
      var patch = {};
      $all("#module-list-extra [data-module]").forEach(function (sw) {
        var m = MODULE_LIST.filter(function (x) { return x.key === sw.getAttribute("data-module"); })[0];
        if (!m) return;
        if (m.where) patch[m.where] = { enabled: switchOn(sw) }; else mods[m.key] = switchOn(sw);
      });
      patch.modules = mods;
      return patch;
    }
    if (section === "alarm") {
      return {
        person: { name: $("#personName").value.trim() },
        alarm: {
          title: $("#alarmTitle").value.trim(),
          alarmDuration: Number($("#alarmDuration").value),
          infoDuration: Number($("#infoDuration").value),
          returnDuration: Number($("#returnDuration").value),
          playSound: switchOn($("#sw-sound")),
          haWebhookUrl: $("#haWebhookUrl").value.trim(),
          relayUrl: $("#relayUrl").value.trim()
        }
      };
    }
    return {};
  }

  function save(section, btn) {
    var hint = $('[data-savehint="' + section + '"]');
    var body = patchFor(section);
    (section === "module" ? confirmExtras(Object.assign({}, SETTINGS, body)) : Promise.resolve(true)).then(function (ok) { if (ok) send(); });
    function send() {
      btn.disabled = true;
      if (hint) hint.textContent = "Speichere …";
      api("/api/settings", { method: "POST", body: body }).then(function (settings) {
        SETTINGS = settings;
        btn.disabled = false;
        applyModuleState();
        if (window.LumiraDoorbell) window.LumiraDoorbell.reload();
        renderStartNext();
        renderGreeting();
        if (hint) hint.textContent = "Gespeichert – MagicMirror startet neu.";
        toast("Gespeichert");
      }).catch(function (err) {
        btn.disabled = false;
        if (hint) hint.textContent = "Fehler: " + err.message;
      });
    }
  }

  // ---------------------------------------------------------------------
  // Steuerung: Alarm-Proxy & Kompliments
  // ---------------------------------------------------------------------
  function wireSteuerung() {
    $("#alarm-home").addEventListener("click", function () {
      api("/api/proxy/alarm/home", { method: "POST" }).then(function () { toast("Zuhause ausgelöst"); refreshStatus(); }).catch(function (err) { toast(err.message, "error"); });
    });
    $("#alarm-clear").addEventListener("click", function () {
      api("/api/proxy/alarm/clear", { method: "POST" }).then(function () { toast("Einsatz beendet"); refreshStatus(); }).catch(function (err) { toast(err.message, "error"); });
    });
    $("#alarm-test").addEventListener("click", function () {
      window.LumiraOverlay.ask({ title: "Testalarm auslösen?", text: "Wer vor dem Bildschirm steht, sieht und hört einen Alarm wie im Ernstfall.", mark: "alarm", ok: "Testalarm auslösen" }).then(function (ok) {
        if (ok) api("/api/proxy/alarm/test", { method: "POST" }).then(function () { toast("Testalarm ausgelöst"); refreshStatus(); }).catch(function (err) { toast(err.message, "error"); });
      });
    });
    $("#compliments-toggle").addEventListener("click", function () {
      api("/api/proxy/compliments/toggle", { method: "POST" }).then(function () { refreshStatus(); }).catch(function (err) { toast(err.message, "error"); });
    });
    $("#pi-reboot").addEventListener("click", function () {
      window.LumiraOverlay.ask({ title: "Gerät neu starten?", text: "Bildschirm und Portal sind kurz weg und kommen von selbst wieder.", mark: "reboot", ok: "Neu starten", danger: true }).then(function (ok) {
        if (!ok) return;
        toast("Neustart wird ausgelöst …");
        api("/api/system/reboot", { method: "POST" }).catch(function () {});
      });
    });
  }

  // ---------------------------------------------------------------------
  // Steuerung der Module: Platzhalter-Liste + rein visuelle Vorschau
  // ---------------------------------------------------------------------
  // Bildschirm → Übersicht: was auf den Bildschirm kommt (lib/generate-config.js).
  // where: "modules" = settings.modules[key], sonst eigenes enabled-Feld;
  // page: Einstellungsseite (Zahnrad)
  var MODULE_LIST = [
    { key: "clock", label: "Uhr", desc: "16 Designs, frei platzierbar", page: "uhr" },
    { key: "familyPlan", where: "familyPlan", need: "hasFamily", label: "Familienplan", desc: "Wochendienste", page: "familienplan" },
    { key: "todo", label: "To-do-Liste", desc: "Aufgaben und Listen, 12 Designs", page: "todo" },
    { key: "compliments", need: "hasFamily", label: "Sprüche", desc: "Sprüche, Geburtstage, Hinweise", page: "spruche" },
    { key: "calendar", need: "hasCal", label: "Kalender", desc: "eure Kalender-Abos, 12 Designs", page: "kalender" },
    { key: "news", label: "Nachrichten", desc: "Feeds ganz unten, Leiste oder Karten", page: "news" },
    { key: "alarm", need: "hasAlarm", label: "Alarmierung", desc: "aus: kein Alarm auf dem Bildschirm", page: "alarm" },
    { key: "doorbell", label: "Türklingel", desc: "Ring – Meldung und Live-Video beim Klingeln", page: "klingel" },
    { key: "statusHint", label: "Portal-Hinweis", desc: "kleine Zeile mit der Portal-Adresse" }
  ];
  var WX = null; // Stand von /api/weather (Wetter-Teile)

  // Wetter: welche Teile sind auf dem Bildschirm?
  var CLK = null; // Uhr (GET /api/clock) für die Aufbau-Ansicht
  var CAL = null; // Kalender (GET /api/calendar), ebenso
  var TODO = null; // To-do (GET /api/todo), ebenso
  function weatherParts() {
    if (!WX) return null;
    var parts = [];
    if (WX.weather && WX.weather.enabled) parts.push("Aktuell & Vorhersage");
    if (WX.enabled && WX.radar && WX.radar.enabled) parts.push("Regenradar");
    if (WX.enabled && WX.warnings && WX.warnings.enabled) parts.push("Warnungen");
    return parts;
  }

  function gearButton(page, label) {
    var a = document.createElement("a");
    a.className = "gear-btn";
    a.href = "#" + page;
    a.title = label + " einstellen";
    a.setAttribute("aria-label", label + " einstellen");
    a.appendChild(svgIcon("gear"));
    return a;
  }

  function moduleOn(m) {
    if (!SETTINGS) return true;
    if (m.where) return !!(SETTINGS[m.where] && SETTINGS[m.where].enabled);
    return !(SETTINGS.modules && SETTINGS.modules[m.key] === false);
  }

  function alarmEnabled() {
    return !!STATUS.edition.flags.hasAlarm && !(SETTINGS && SETTINGS.modules && SETTINGS.modules.alarm === false);
  }

  function renderModuleList() {
    var wrap = $("#module-list-extra");
    if (!wrap) return;
    wrap.innerHTML = "";
    var flags = STATUS.edition.flags;
    MODULE_LIST.forEach(function (m) {
      if (m.need && !flags[m.need]) return;
      var row = document.createElement("div");
      row.className = "toggle mod-row";
      var tl = document.createElement("span"); tl.className = "tl2"; tl.textContent = m.label;
      var small = document.createElement("small"); small.textContent = m.desc; tl.appendChild(small);
      var act = document.createElement("span"); act.className = "mod-act";
      var sw = document.createElement("button"); sw.type = "button"; sw.className = "sw";
      sw.setAttribute("role", "switch"); sw.setAttribute("aria-label", m.label);
      sw.setAttribute("data-module", m.key);
      setSwitch(sw, moduleOn(m)); // setSwitch schaltet beim Klick selbst um
      act.appendChild(sw);
      if (m.page) act.appendChild(gearButton(m.page, m.label));
      row.appendChild(tl); row.appendChild(act);
      wrap.appendChild(row);
    });
    // Module mit eigenem Schalter auf ihrer Seite (wirken sofort, ohne Neustart)
    var parts = weatherParts();
    [
      { label: "Wetter", page: "wetter", desc: parts === null ? "…" : parts.length ? parts.join(" · ") : "aus" },
      { label: "Dauerschleife", page: "bildschirm", desc: $("#start-amb-sub") ? $("#start-amb-sub").textContent : "" }
    ].forEach(function (m) {
      var row = document.createElement("div");
      row.className = "toggle mod-row";
      var tl = document.createElement("span"); tl.className = "tl2"; tl.textContent = m.label;
      var small = document.createElement("small"); small.textContent = m.desc + " · Schalter auf der Seite"; tl.appendChild(small);
      var act = document.createElement("span"); act.className = "mod-act";
      act.appendChild(gearButton(m.page, m.label));
      row.appendChild(tl); row.appendChild(act);
      wrap.appendChild(row);
    });
  }

  // Alles, was am Modul-Stand hängt, nach dem Laden bzw. Speichern auffrischen
  function applyModuleState(fromFamilyPlan) {
    var on = alarmEnabled();
    var flags = STATUS.edition.flags;
    if (flags.hasAlarm) {
      $("#tile-alarm").hidden = !on;
      $("#card-alarm-actions").hidden = !on;
    }
    // Aus heißt weg: Familienplan aus → keine Karte auf Start
    if (flags.hasFamily) $("#start-fp").hidden = !moduleOn(moduleByKey("familyPlan"));
    renderModuleList();
    renderModulePreview();
    renderNav();
    // Reiter neu (z. B. gerade ein Modul ausgeschaltet)
    if (currentPage && areaOf(currentPage)) renderTabs(currentPage, areaOf(currentPage));
    // Familienplan-Seite zeichnet ihren Schalter selbst neu, außer sie hat gerade gespeichert
    if (!fromFamilyPlan && window.LumiraFamilyPlan && window.LumiraFamilyPlan.refresh) window.LumiraFamilyPlan.refresh();
    if (window.LumiraClock) window.LumiraClock.refresh();
    if (window.LumiraCalendar) window.LumiraCalendar.refresh();
    if (window.LumiraNews) window.LumiraNews.refresh();
    if (window.LumiraTodo) window.LumiraTodo.refresh();
    if (window.LumiraLayout) window.LumiraLayout.refresh();
  }

  // ---------------------------------------------------------------------
  // Spiegel live: alle 5 s ein Bild vom Spiegel (MMM-LumiraStatus), aber nur
  // solange Start offen und der Tab sichtbar ist – sonst ruht der Pi.
  // ---------------------------------------------------------------------
  var MIRROR = { view: "live", timer: null, url: null, at: 0, busy: false, failing: false, error: "", wired: false, full: false };
  var MIRROR_EVERY_MS = 5000;
  var MIRROR_FULL_MS = 3000; // im Vollbild etwas öfter
  var MIRROR_RETRY_MS = 15000;

  function wireMirrorLive() {
    try {
      var v = localStorage.getItem("lumira-mirror-view");
      if (v === "live" || v === "layout") MIRROR.view = v;
    } catch (e) {}
    $all("#mirror-view [data-view]").forEach(function (b) {
      b.addEventListener("click", function () {
        MIRROR.view = b.getAttribute("data-view");
        try { localStorage.setItem("lumira-mirror-view", MIRROR.view); } catch (e) {}
        applyMirrorView();
        mirrorKick();
      });
    });
    document.addEventListener("visibilitychange", mirrorKick);
    setInterval(renderMirrorAge, 1000);
    wireMirrorFull();
    MIRROR.wired = true;
    applyMirrorView();
    mirrorKick();
  }

  function mirrorActive() {
    return (MIRROR.full || (MIRROR.view === "live" && currentPage === "start")) && !document.hidden;
  }

  // ---------------------------------------------------------------------
  // Live-Bild im Vollbild: echtes Vollbild, wo der Browser es kann (PC,
  // Android – dort auch Querformat), sonst füllt die Ebene das Fenster (iPhone)
  // ---------------------------------------------------------------------
  function wireMirrorFull() {
    var layer = $("#mirror-full");
    $("#mirror-full-btn").addEventListener("click", openMirrorFull);
    $("#mirror-img").addEventListener("click", openMirrorFull);
    $("#mirror-full-close").addEventListener("click", function (e) { e.stopPropagation(); closeMirrorFull(); });
    layer.addEventListener("click", function (e) { if (e.target === layer || e.target.id === "mirror-full-img") closeMirrorFull(); });
    document.addEventListener("fullscreenchange", function () {
      // Vollbild über die Browser-Taste verlassen → Ebene ebenfalls zu
      if (MIRROR.full && !document.fullscreenElement && MIRROR.nativeFull) closeMirrorFull();
    });
  }

  function openMirrorFull() {
    if (!MIRROR.url) return;
    var layer = $("#mirror-full");
    $("#mirror-full-img").src = MIRROR.url;
    layer.hidden = false;
    MIRROR.full = true;
    MIRROR.nativeFull = false;
    document.body.classList.add("mirror-full-open");
    if (layer.requestFullscreen) {
      layer.requestFullscreen({ navigationUI: "hide" }).then(function () {
        MIRROR.nativeFull = true;
        // Handy: wenn möglich ins Querformat (der Spiegel ist quer)
        try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(function () {}); } catch (e) {}
      }).catch(function () { /* z. B. iPhone: Ebene füllt das Fenster */ });
    }
    $("#mirror-full-close").focus();
    MIRROR.unmodal = window.LumiraOverlay.modal(layer, closeMirrorFull);
    renderMirrorAge();
    mirrorKick();
  }

  function closeMirrorFull() {
    if (!MIRROR.full) return;
    MIRROR.full = false;
    if (MIRROR.unmodal) { MIRROR.unmodal(); MIRROR.unmodal = null; }
    $("#mirror-full").hidden = true;
    document.body.classList.remove("mirror-full-open");
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    MIRROR.nativeFull = false;
    var b = $("#mirror-full-btn");
    if (b) b.focus();
    mirrorKick();
  }

  function mirrorKick() {
    if (!MIRROR.wired) return;
    clearTimeout(MIRROR.timer);
    if (mirrorActive()) mirrorFetch();
  }

  function applyMirrorView() {
    var live = MIRROR.view === "live";
    $all("#mirror-view [data-view]").forEach(function (b) {
      b.setAttribute("aria-selected", b.getAttribute("data-view") === MIRROR.view ? "true" : "false");
    });
    var showImg = live && !!MIRROR.url;
    $("#mp-live").hidden = !showImg;
    $("#mp-layout").hidden = showImg;
    var note = $("#mp-note");
    note.hidden = !live || showImg;
    note.textContent = MIRROR.failing ? MIRROR.error + " Hier der Aufbau:" : "Live-Bild wird geladen …";
    renderMirrorAge();
  }

  function mirrorFetch() {
    if (MIRROR.busy) return;
    MIRROR.busy = true;
    fetch("/api/mirror/screenshot", { credentials: "same-origin", cache: "no-store" }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (d) {
          var err = new Error(res.status === 503 ? "Der Bildschirm liefert gerade kein Bild."
            : res.status === 401 ? "Bitte neu anmelden."
            : "LUMIRA ist nicht erreichbar – aus oder startet gerade.");
          err.detail = d.error || ("HTTP " + res.status);
          throw err;
        });
      }
      return res.blob().then(function (blob) {
        var old = MIRROR.url;
        MIRROR.url = URL.createObjectURL(blob);
        $("#mirror-img").src = MIRROR.url;
        if (MIRROR.full) $("#mirror-full-img").src = MIRROR.url;
        if (old) setTimeout(function () { URL.revokeObjectURL(old); }, 1000);
        // Empfangszeit statt Aufnahmezeit: die Uhr des Pi kann ohne RTC abweichen
        MIRROR.at = Date.now();
        MIRROR.failing = false;
        MIRROR.error = "";
      });
    }).catch(function (err) {
      MIRROR.failing = true;
      MIRROR.error = err.detail ? err.message : "LUMIRA ist nicht erreichbar – aus oder startet gerade.";
      $("#mp-note").title = err.detail || err.message;
    }).then(function () {
      MIRROR.busy = false;
      applyMirrorView();
      clearTimeout(MIRROR.timer);
      if (mirrorActive()) MIRROR.timer = setTimeout(mirrorFetch, MIRROR.failing ? MIRROR_RETRY_MS : MIRROR.full ? MIRROR_FULL_MS : MIRROR_EVERY_MS);
    });
  }

  function renderMirrorAge() {
    if (!MIRROR.url) return;
    var s = Math.max(0, Math.round((Date.now() - MIRROR.at) / 1000));
    var age = s <= 2 ? "gerade eben" : s < 60 ? "vor " + s + " s" : "vor " + Math.round(s / 60) + " min";
    var fresh = !MIRROR.failing && s < 15;
    var text = MIRROR.failing ? "Verbindung unterbrochen · Stand " + age
      : mirrorActive() ? "Live · " + age : "Pausiert · Stand " + age;
    $("#mirror-age").textContent = text;
    $("#mirror-dot").className = "dot" + (fresh ? " live" : "");
    if (MIRROR.full) {
      $("#mirror-full-age").textContent = text;
      $("#mirror-full-dot").className = "dot" + (fresh ? " live" : "");
    }
  }

  // Startseite, Karte Spiegel: Schnellschalter für die Dauerschleife
  function renderAmbientStart(s, media) {
    $("#start-amb-sw").setAttribute("aria-checked", s.enabled ? "true" : "false");
    $("#start-amb-sub").textContent = s.enabled ? media.name + (s.mode === "background" ? " · Hintergrund" : " · Vollbild") : "aus · " + media.name;
  }

  function renderModulePreview() {
    var flags = STATUS.edition.flags;
    function mod(key) { return moduleOn(MODULE_LIST.filter(function (x) { return x.key === key; })[0]); }
    var fpOn = flags.hasFamily && mod("familyPlan");
    var cells = { top_left: [], top_center: [], top_right: [], bottom_left: [], bottom_right: [] };
    // Uhr: „Wie bisher“ oben links, frei platziert im nächstgelegenen Feld
    var clockOn = mod("clock");
    if (clockOn) cells[previewRegion(CLK && CLK.anchor)].push("Uhr");
    if (fpOn) cells.top_left.push("Familienplan");
    var todoOn = mod("todo");
    if (todoOn) cells[previewRegion(TODO && TODO.display ? TODO.display.anchor : "middle_right")].push("To-do");
    var compOn = flags.hasFamily && mod("compliments");
    if (compOn) cells.top_center.push("Sprüche");
    var right = weatherParts() || [];
    if (right.length) cells.top_right.push("Wetter");
    var calOn = flags.hasCal && mod("calendar");
    if (calOn) cells[CAL && CAL.anchor && CAL.anchor !== "auto" ? previewRegion(CAL.anchor) : "bottom_left"].push("Kalender");
    if (mod("statusHint")) cells.bottom_right.push("Status");
    Object.keys(cells).forEach(function (r) { setPreviewCell(r, cells[r].join(" · ")); });
    var left = (clockOn ? ["Uhr"] : []).concat(fpOn ? ["Familienplan"] : []);
    var newsOn = mod("news");
    $("#mp-bottombar").textContent = newsOn ? "Nachrichten" : "";
    $("#mp-bottombar").hidden = !newsOn;
    var overlay = $("#mp-overlay");
    overlay.textContent = "Alarmierung – Vollbild bei Alarm";
    overlay.hidden = !alarmEnabled();
    var visible = (todoOn ? 1 : 0) + left.length + right.length + (compOn ? 1 : 0) + (calOn ? 1 : 0) + (newsOn ? 1 : 0) + (mod("statusHint") ? 1 : 0);
    $("#mirror-sub").textContent = visible + " Module sichtbar";
  }
  function previewRegion(anchor) {
    if (!anchor || anchor === "auto") return "top_left";
    var a = anchor.split("_");
    if (a[0] === "bottom") return a[1] === "right" ? "bottom_right" : "bottom_left";
    return "top_" + a[1];
  }
  function setPreviewCell(region, text) {
    var cell = $('.mp-cell[data-region="' + region + '"]');
    if (cell) cell.textContent = text;
  }

  function setTile(id, state) {
    var t = $(id);
    if (!t) return;
    t.classList.remove("warn", "err", "off");
    if (state) t.classList.add(state);
  }

  function refreshStatus() {
    api("/api/status").then(function (status) {
      STATUS = status;
      var ipv4 = (status.network.ipv4 || [])[0];
      $("#net-state-text").textContent = status.network.online ? "Heimnetz" : "getrennt";
      $("#net-sub").textContent = (status.network.ssid || "") + (ipv4 ? (status.network.ssid ? " · " : "") + ipv4.address : "") || "–";
      setTile("#tile-network", status.network.online ? "" : "warn");
      $("#wlan-status-v").textContent = status.network.online ? "verbunden" : "getrennt";
      $("#wlan-ssid-v").textContent = status.network.ssid || "–";
      renderIpInfo();
    }).catch(function () {});

    // Der Spiegel gilt als "läuft", wenn eines seiner Module antwortet
    // (Sprüche-Schalter bzw. Alarm-Webhook laufen im MagicMirror-Prozess).
    var flags = STATUS.edition.flags;
    var checks = [];
    if (alarmEnabled()) {
      checks.push(api("/api/proxy/alarm/health").then(function (data) {
        $("#alarm-state-text").textContent = "bereit";
        $("#alarm-sub").textContent = data.module || "MMM-aPagerAlarm";
        setTile("#tile-alarm", "");
        return true;
      }).catch(function () {
        $("#alarm-state-text").textContent = "nicht erreichbar";
        $("#alarm-sub").textContent = "Alarm-Modul antwortet nicht";
        setTile("#tile-alarm", "err");
        return false;
      }));
    }
    checks.push(api("/api/proxy/compliments/status").then(function (data) {
      $("#compliments-state").textContent = data.enabled === false ? "Aus" : "An";
      return true;
    }).catch(function () {
      $("#compliments-state").textContent = "–";
      return false;
    }));
    Promise.all(checks).then(function (results) {
      // Ein frisches Live-Bild ist auch ein Lebenszeichen des Bildschirms
      var up = results.some(Boolean) || (!!MIRROR.url && !MIRROR.failing && Date.now() - MIRROR.at < 20000);
      $("#mirror-state-text").textContent = up ? "läuft" : "nicht erreichbar";
      setTile("#tile-mirror", up ? "" : "err");
    });
  }

  // ---------------------------------------------------------------------
  // Startseite: Begrüßung, Updates-Kachel, Familienplan, Als Nächstes, Wetter
  // ---------------------------------------------------------------------
  var WEATHER_NOW = null;
  var START_PLAN = null;
  var MEMBERS = []; // aktive Familienmitglieder (Kopfzeile, Familien-Overlay)
  var WEEKDAYS_LONG = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  var MONTHS_LONG = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

  function renderGreeting() {
    if (currentPage !== "start") return;
    var now = new Date();
    var h = now.getHours();
    var hello = h < 5 ? "Gute Nacht" : h < 11 ? "Guten Morgen" : h < 17 ? "Hallo" : h < 22 ? "Guten Abend" : "Gute Nacht";
    $("#area-eyebrow").textContent = "Start";
    $("#area-title").textContent = hello + (STATUS.edition.flags.hasFamily ? ", Familie" : "");
    var parts = [WEEKDAYS_LONG[now.getDay()] + ", " + now.getDate() + ". " + MONTHS_LONG[now.getMonth()]];
    if (SETTINGS && SETTINGS.location && SETTINGS.location.name) {
      parts.push(SETTINGS.location.name.split(",")[0] + (WEATHER_NOW !== null ? " " + Math.round(WEATHER_NOW) + "°" : ""));
    }
    $("#area-sub").textContent = parts.join(" · ");
  }

  function renderUpdateTile(s) {
    var n = (s && s.available) || 0;
    $("#upd-tile-text").textContent = n ? n + " verfügbar" : (s && s.checkedAt ? "aktuell" : "noch nicht geprüft");
    var names = (s && s.components || []).filter(function (c) { return c.updateAvailable; }).map(function (c) { return c.name; });
    $("#upd-tile-sub").textContent = names.length ? names.join(", ") : "MagicMirror² & Module";
    setTile("#tile-updates", n ? "warn" : (s && s.checkedAt ? "" : "off"));
    updCount = n;
    $all(".area-badge").forEach(function (b) { b.hidden = !n; b.textContent = String(n); });
  }

  function textOnColor(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return "#121214";
    var c = [1, 3, 5].map(function (i) { var v = parseInt(hex.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.3 ? "#14161a" : "#ffffff";
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function memberAvatarSrc(m) {
    return m.avatar && m.avatar.type === "preset" ? "/avatars/" + m.avatar.value + ".jpg"
      : m.avatar && m.avatar.type === "upload" ? "/avatar-uploads/" + m.avatar.file + "?v=" + (m.avatar.v || 0) : null;
  }

  // Rundes Mitglieder-Bild (eigenes Avatar, Foto oder Anfangsbuchstabe)
  function memberAvatar(m) {
    var av = el("span", "mini-av", (m.name || "?").charAt(0).toUpperCase());
    av.style.background = m.color; av.style.color = textOnColor(m.color);
    var src = memberAvatarSrc(m);
    if (src) { var img = el("img"); img.alt = ""; img.src = src; img.onerror = function () { img.remove(); }; av.appendChild(img); }
    return av;
  }

  // Kopfzeile: Familienmitglieder statt Edition (die Editionen sind im
  // Hintergrund, siehe concept/produktvarianten.md)
  function renderMemberChip(members) {
    var stack = $("#member-stack");
    stack.replaceChildren();
    var list = (members || []).filter(function (m) { return !m.deleted; });
    MEMBERS = list;
    list.slice(0, 4).forEach(function (m) {
      var av = memberAvatar(m);
      av.title = m.name;
      stack.appendChild(av);
    });
    if (list.length > 4) stack.appendChild(el("span", "mini-av more", "+" + (list.length - 4)));
    $("#member-label").textContent = !list.length ? "Familie anlegen" : list.length === 1 ? "1 Mitglied" : list.length + " Mitglieder";
    $("#member-chip").title = list.length ? list.map(function (m) { return m.name; }).join(", ") + " – verwalten" : "Familienmitglieder anlegen";
  }

  // [1,2,3,4,5] → "Mo–Fr" (wie im Familienplan)
  function startDaysText(days) {
    var short = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
    var idx = [1, 2, 3, 4, 5, 6, 0].filter(function (n) { return days.indexOf(n) !== -1; }).map(function (n) { return (n + 6) % 7; });
    var runs = [];
    idx.forEach(function (i) { var l = runs[runs.length - 1]; if (l && i === l[1] + 1) l[1] = i; else runs.push([i, i]); });
    function nm(i) { return short[(i + 1) % 7]; }
    return runs.map(function (r) { return r[1] - r[0] >= 2 ? nm(r[0]) + "–" + nm(r[1]) : r[0] === r[1] ? nm(r[0]) : nm(r[0]) + ", " + nm(r[1]); }).join(", ");
  }

  function renderStartFamily(plan) {
    START_PLAN = plan;
    var wrap = $("#start-fp-rows");
    if (!wrap) return;
    wrap.innerHTML = "";
    var w = plan.currentWeek;
    $("#start-fp-week").textContent = w ? "KW " + w.kw : "";
    if (!w) {
      wrap.appendChild(el("p", "save-hint", plan.members && plan.members.length ? "Die erste Woche wird gleich angelegt." : "Noch keine Familie angelegt – unter Familien-Menü oben rechts → Mitglieder geht es los."));
      renderStartNext();
      return;
    }
    var duties = {};
    (plan.allDuties || []).forEach(function (d) { duties[d.id] = d; });
    var order = (plan.allMembers || []).map(function (m) { return m.id; });
    // Wie der Spiegel: Wochendienste plus die Tagesdienste von heute
    var today = w.today || null;
    var ids = Object.keys(w.assign);
    if (today) Object.keys(today).forEach(function (id) { if (ids.indexOf(id) === -1) ids.push(id); });
    ids.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); }).forEach(function (id) {
      var m = (plan.allMembers || []).filter(function (x) { return x.id === id; })[0];
      if (!m) return;
      var row = el("div", "mini-row");
      row.appendChild(memberAvatar(m));
      var nm = el("span", "mini-name");
      nm.appendChild(el("b", null, m.name));
      nm.appendChild(el("span", null, m.role === "child" ? "Kind" : "Erwachsener"));
      row.appendChild(nm);
      var chips = el("span", "chips");
      var items = today ? (today[id] || []) : (w.assign[id] || []).map(function (did) { return { dutyId: did, day: false }; });
      items.forEach(function (it) {
        var d = duties[it.dutyId]; if (!d) return;
        var chip = el("span", "chip");
        var dot = el("i", "d"); dot.style.background = d.color;
        chip.appendChild(dot);
        chip.appendChild(document.createTextNode(d.name));
        // Feste Tage: heute fällig hervorheben, sonst die Tage dahinter
        var days = Array.isArray(d.days) ? d.days : [];
        if (it.day) {
          chip.appendChild(el("span", "chip-days", it.all ? "heute · alle" : "heute"));
          chip.classList.add("is-today");
        } else if (days.length && days.length < 7) {
          var today = days.indexOf(new Date().getDay()) !== -1;
          chip.appendChild(el("span", "chip-days", today ? "heute" : startDaysText(days)));
          if (today) chip.classList.add("is-today");
        }
        chips.appendChild(chip);
      });
      var hasDays = Object.keys(w.days || {}).some(function (did) { return Object.keys(w.days[did]).some(function (k) { return w.days[did][k] === id; }); });
      var away = (w.away || []).indexOf(id) !== -1;
      if (!items.length) chips.appendChild(el("span", "save-hint", away ? "heute nicht da" : (w.assign[id] || []).length || hasDays ? "heute frei" : "diese Woche frei"));
      else if (away) chips.appendChild(el("span", "save-hint", "heute nicht da"));
      row.appendChild(chips);
      wrap.appendChild(row);
    });
    renderStartNext();
  }

  // Nächste Termine aus „Wichtige Termine“ + Wochenwechsel des Familienplans
  function daysUntilMMDD(mmdd, today) {
    var p = /^(\d{2})-(\d{2})$/.exec(String(mmdd || ""));
    if (!p) return -1;
    var t = new Date(today.getFullYear(), Number(p[1]) - 1, Number(p[2]));
    if (t < today) t = new Date(today.getFullYear() + 1, Number(p[1]) - 1, Number(p[2]));
    return Math.round((t - today) / 864e5);
  }
  function whenText(days) {
    return days === 0 ? "heute" : days === 1 ? "morgen" : "in " + days + " Tagen";
  }

  function renderStartNext() {
    var list = $("#start-next-list");
    if (!list || !SETTINGS) return;
    var now = new Date();
    var items = nextItems(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
    list.innerHTML = "";
    if (!items.length) { list.appendChild(el("p", "save-hint", "Noch keine Termine eingetragen.")); return; }
    items.slice(0, 4).forEach(function (it) { list.appendChild(nextRow(it)); });
  }

  function nextRow(it) {
    var row = el("div", "next-row");
    var ic = el("span", "next-ic"); ic.appendChild(svgIcon(it.icon));
    row.appendChild(ic);
    row.appendChild(el("b", null, it.title));
    row.appendChild(el("span", null, it.when || whenText(it.days)));
    return row;
  }

  // Besondere Tage + Wochenwechsel, nach Nähe sortiert (Start und Familien-Overlay)
  function nextItems(today) {
    var items = [];
    var fam = SETTINGS.family || {};
    (fam.birthdays || []).forEach(function (b) {
      var d = daysUntilMMDD(b.date, today);
      if (d >= 0) items.push({ days: d, title: "Geburtstag " + b.name, icon: "cake" });
    });
    anniversariesOf(fam).forEach(function (a) {
      var ad = daysUntilMMDD(String(a.date).slice(5), today);
      var label = a.type === "other" ? a.label : ANN_LABEL[a.type];
      if (ad >= 0 && label) items.push({ days: ad, title: label, icon: "heart" });
    });
    (fam.countdowns || []).forEach(function (c) {
      var d = daysUntilMMDD(c.date, today);
      if (d >= 0) items.push({ days: d, title: c.label, icon: "hourglass", when: d === 0 ? "heute" : "noch " + d + (d === 1 ? " Tag" : " Tage") });
    });
    if (START_PLAN && START_PLAN.preview && START_PLAN.preview[0]) {
      var p = START_PLAN.preview[0].start.split("-");
      var start = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
      var dd = Math.round((start - today) / 864e5);
      items.push({ days: dd, title: "Wochenwechsel Familienplan", icon: "refresh",
        when: WEEKDAYS_LONG[start.getDay()].slice(0, 2) + ", " + p[2] + "." + p[1] + "." });
    }
    items.sort(function (a, b) { return a.days - b.days; });
    return items;
  }

  // Wetter direkt vom Browser bei Open-Meteo (kostenlos, ohne Schlüssel) –
  // ohne Internet bleibt die Karte einfach ausgeblendet.
  function weatherIcon(code) {
    if (code === 0 || code === 1) return "sun";
    if (code === 2) return "cloudsun";
    if (code === 3) return "cloud";
    if (code === 45 || code === 48) return "fog";
    if (code >= 71 && code <= 77 || code === 85 || code === 86) return "snow";
    if (code >= 95) return "storm";
    if (code >= 51) return "rain";
    return "cloud";
  }

  function loadWeather() {
    var loc = SETTINGS && SETTINGS.location;
    if (!loc || !isFinite(loc.lat) || !isFinite(loc.lon)) return;
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(loc.lat) + "&longitude=" + encodeURIComponent(loc.lon) +
      "&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code&forecast_hours=6&timezone=auto";
    fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (d) {
      WEATHER_NOW = d.current && typeof d.current.temperature_2m === "number" ? d.current.temperature_2m : null;
      var row = $("#start-weather-row");
      row.innerHTML = "";
      var cells = [{ t: "Jetzt", code: d.current.weather_code, temp: d.current.temperature_2m, now: true }];
      (d.hourly.time || []).slice(1, 6).forEach(function (iso, i) {
        cells.push({ t: iso.slice(11, 13) + " Uhr", code: d.hourly.weather_code[i + 1], temp: d.hourly.temperature_2m[i + 1] });
      });
      cells.forEach(function (c) {
        var cell = el("div", "wx" + (c.now ? " now" : ""));
        cell.appendChild(el("span", null, c.t));
        cell.appendChild(svgIcon(weatherIcon(c.code)));
        cell.appendChild(el("b", null, Math.round(c.temp) + "°"));
        row.appendChild(cell);
      });
      $("#start-weather-place").textContent = (loc.name || "").split(",")[0];
      $("#start-weather").hidden = false;
      renderGreeting();
    }).catch(function () { /* kein Internet: Wetter-Karte bleibt aus */ });
  }

  // ---------------------------------------------------------------------
  // Standort suchen (ersetzt die frühere Geocoding-Frage im install.sh-Assistenten)
  // ---------------------------------------------------------------------
  function wireStandortSearch() {
    $("#loc-search-btn").addEventListener("click", searchLocation);
    $("#loc-search").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); searchLocation(); } });
  }

  function searchLocation() {
    var query = $("#loc-search").value.trim();
    var results = $("#loc-results");
    if (!query) return;
    results.hidden = false;
    results.innerHTML = '<div class="save-hint">Suche läuft…</div>';
    api("/api/geocode?q=" + encodeURIComponent(query)).then(function (data) {
      var list = data.results || [];
      if (!list.length) {
        results.innerHTML = '<div class="save-hint">Nichts gefunden.</div>';
        return;
      }
      results.innerHTML = "";
      list.forEach(function (r) {
        var row = document.createElement("div");
        row.className = "wifi-item";
        row.innerHTML = '<span class="ssid">' + escapeHtml(r.name) + '</span>' +
          '<span class="sig">' + r.lat.toFixed(2) + ", " + r.lon.toFixed(2) + '</span>';
        row.addEventListener("click", function () {
          $("#loc-name").value = r.name;
          $("#loc-lat").value = r.lat;
          $("#loc-lon").value = r.lon;
          results.hidden = true;
          $("#loc-search").value = "";
        });
        results.appendChild(row);
      });
    }).catch(function (err) {
      results.innerHTML = '<div class="save-hint">' + escapeHtml(err.message) + "</div>";
    });
  }

  // ---------------------------------------------------------------------
  // WLAN ändern
  // ---------------------------------------------------------------------
  function wireWlan() {
    $("#wlan-change-btn").addEventListener("click", function () {
      window.LumiraOverlay.ask({ title: "WLAN neu einrichten?", text: "LUMIRA trennt sich vom WLAN und öffnet das eigene Netz „LUMIRA-Setup“. Verbinde dich danach damit, um das neue WLAN zu wählen.", mark: "network", ok: "WLAN neu einrichten", danger: true }).then(function (ok) {
        if (!ok) return;
        api("/api/setup-mode", { method: "POST" }).then(function () {
          toast("Setup-Modus aktiv – Seite lädt neu …");
          setTimeout(function () { location.reload(); }, 1500);
        }).catch(function (err) { toast(err.message, "error"); });
      });
    });
  }

  // ---------------------------------------------------------------------
  // Als App (Startbildschirm), siehe Seite „Als App“
  // ---------------------------------------------------------------------
  // Chrome/Edge bieten das Installieren nur über HTTPS (oder localhost) an –
  // dann kommt dieses Ereignis und wir zeigen einen eigenen Knopf. Im
  // Heimnetz per http bleibt es aus, dafür gibt es die Anleitung.
  var installPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    installPrompt = e;
    var b = document.getElementById("app-install");
    if (b) b.hidden = false;
  });

  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && (window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: window-controls-overlay)").matches));
  }

  function detectOs() {
    var ua = navigator.userAgent || "";
    // iPadOS meldet sich als Mac, hat aber Touch
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
    if (/Android/.test(ua)) return "android";
    return "desktop";
  }

  function showOsSteps(os) {
    $all("#app-os [data-os]").forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-os") === os ? "true" : "false"); });
    $all("[data-os-steps]").forEach(function (ol) { ol.hidden = ol.getAttribute("data-os-steps") !== os; });
  }

  function wireAppPage() {
    var os = detectOs();
    var standalone = isStandalone();
    var portalHost = (STATUS.portalUrl || "").replace(/^https?:\/\//, "");
    var ip = ((STATUS.network && STATUS.network.ipv4) || [])[0];
    var port = (portalHost.match(/:(\d+)$/) || [])[1] || "8092";

    $("#app-mode").textContent = standalone ? "LUMIRA läuft als App" : "LUMIRA läuft im Browser";
    $("#app-mode-sub").textContent = standalone
      ? "Alles erledigt – das Portal ist auf diesem Gerät als App abgelegt."
      : "Mit der Anleitung unten liegt LUMIRA in einer Minute auf deinem Startbildschirm.";
    $all("[data-app-host]").forEach(function (e) { e.textContent = portalHost || "lumira.local:8092"; });
    $all("[data-app-ip]").forEach(function (e) { e.textContent = ip ? ip.address + ":" + port : "siehe Info"; });
    $("#app-origin").textContent = location.host;

    showOsSteps(os);
    $all("#app-os [data-os]").forEach(function (b) {
      b.addEventListener("click", function () { showOsSteps(b.getAttribute("data-os")); });
    });

    var install = $("#app-install");
    install.hidden = !installPrompt || standalone;
    install.addEventListener("click", function () {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt.userChoice.then(function (r) {
        if (r && r.outcome === "accepted") { install.hidden = true; toast("LUMIRA wird installiert"); }
        installPrompt = null;
      });
    });

    // Hinweis auf der Startseite: nur auf Handy/Tablet im Browser, bis man ihn wegklickt
    var dismissed = false;
    try { dismissed = localStorage.getItem("lumira-app-hint") === "off"; } catch (e) {}
    $("#app-hint").hidden = standalone || dismissed || os === "desktop";
    $("#app-hint-close").addEventListener("click", function () {
      $("#app-hint").hidden = true;
      try { localStorage.setItem("lumira-app-hint", "off"); } catch (e) {}
    });
  }

  // ---------------------------------------------------------------------
  // Sicherheit / PIN
  // ---------------------------------------------------------------------
  function loadSessions() {
    var pinSet = !!(SETTINGS.portal && SETTINGS.portal.pinSet);
    $("#sessions-card").hidden = !pinSet;
    if (!pinSet) return;
    api("/api/auth/sessions").then(function (r) {
      $("#sessions-count").textContent = r.count === 1
        ? "Nur dieses Gerät ist angemeldet."
        : r.count + " Geräte bzw. Browser sind angemeldet (inklusive diesem).";
      $("#sessions-clear").disabled = r.count < 2;
    }).catch(function () { $("#sessions-card").hidden = true; });
  }

  function wireSicherheit() {
    $("#pin-save").addEventListener("click", function () {
      var pin = $("#pin-new").value.trim();
      var hint = $("#pin-hint");
      api("/api/auth/set-pin", { method: "POST", body: { pin: pin } }).then(function () {
        hint.textContent = "PIN gespeichert. Andere Geräte müssen sich neu anmelden.";
        $("#pin-new").value = "";
        $("#pin-remove").hidden = false;
        SETTINGS.portal = SETTINGS.portal || {};
        SETTINGS.portal.pinSet = true;
        loadSessions();
      }).catch(function (err) { hint.textContent = "Fehler: " + err.message; });
    });
    $("#pin-remove").hidden = !(SETTINGS.portal && SETTINGS.portal.pinSet);
    loadSessions();
    $("#sessions-clear").addEventListener("click", function () {
      window.LumiraOverlay.ask({ title: "Alle anderen Geräte abmelden?", text: "Dort muss dann wieder der PIN eingegeben werden. Dieses Gerät bleibt angemeldet.", mark: "lock", ok: "Abmelden" }).then(function (ok) {
        if (!ok) return;
        api("/api/auth/logout-others", { method: "POST" }).then(function () {
          $("#sessions-hint").textContent = "Erledigt.";
          loadSessions();
        }).catch(function (err) { $("#sessions-hint").textContent = "Fehler: " + err.message; });
      });
    });
    $("#pin-remove").addEventListener("click", function () {
      window.LumiraOverlay.ask({ title: "PIN entfernen?", text: "Das Portal ist danach ohne Anmeldung für jeden im Heimnetz erreichbar.", mark: "lock", ok: "PIN entfernen", danger: true }).then(function (ok) {
        if (!ok) return;
        var hint = $("#pin-remove-hint");
        api("/api/auth/remove-pin", { method: "POST" }).then(function () {
          hint.textContent = "PIN entfernt.";
          $("#pin-remove").hidden = true;
          SETTINGS.portal.pinSet = false;
          loadSessions();
        }).catch(function (err) { hint.textContent = "Fehler: " + err.message; });
      });
    });
  }

  // ---------------------------------------------------------------------
  // Eigener Alarmton (Upload/Zurücksetzen)
  // ---------------------------------------------------------------------
  function wireAlarmSound() {
    $("#alarm-sound-upload").addEventListener("click", function () {
      var input = $("#alarm-sound-file");
      var file = input.files && input.files[0];
      var hint = $("#alarm-sound-hint");
      if (!file) { hint.textContent = "Bitte zuerst eine Datei auswählen."; return; }
      var form = new FormData();
      form.append("sound", file);
      hint.textContent = "Lade hoch …";
      fetch("/api/alarm/sound", { method: "POST", body: form, credentials: "same-origin" })
        .then(function (res) { return res.json().then(function (data) { if (!res.ok) throw new Error(data.error || "Fehler"); return data; }); })
        .then(function (data) {
          SETTINGS.alarm.soundFile = data.soundFile;
          hint.textContent = "Eigener Ton: " + data.soundFile;
          $("#alarm-sound-reset").hidden = false;
          input.value = "";
          toast("Alarmton hochgeladen");
        }).catch(function (err) { hint.textContent = "Fehler: " + err.message; });
    });
    $("#alarm-sound-reset").addEventListener("click", function () {
      var hint = $("#alarm-sound-hint");
      fetch("/api/alarm/sound", { method: "DELETE", credentials: "same-origin" })
        .then(function (res) { if (!res.ok) throw new Error("Fehler beim Zurücksetzen"); return res.json(); })
        .then(function () {
          SETTINGS.alarm.soundFile = "";
          hint.textContent = "Standardton";
          $("#alarm-sound-reset").hidden = true;
          toast("Alarmton zurückgesetzt");
        }).catch(function (err) { hint.textContent = "Fehler: " + err.message; });
    });
  }

  boot();
})();
