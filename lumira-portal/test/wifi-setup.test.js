// WLAN-Wechsel in der Ersteinrichtung (lib/wifi-setup.js) und die Übersetzung
// der nmcli-Fehler (lib/net.js wifiError) – ohne echtes nmcli
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createWifiSetup } = require("../lib/wifi-setup");
const { wifiError } = require("../lib/net");

function fakes(connect) {
	const calls = [];
	let mode = { mode: "SETUP", apSsid: "LUMIRA-Setup", apPsk: "geheim123" };
	let settings = { network: {} };
	const net = {
		connectWifi: async (ssid, psk) => { calls.push(["connect", ssid]); return connect(ssid, psk); },
		stopHotspot: async () => { calls.push(["stop"]); },
		startHotspot: async (ssid, psk) => { calls.push(["start", ssid, psk]); }
	};
	const modeLib = {
		MODES: { FAMILY: "FAMILY", SETUP: "SETUP" },
		get: () => mode,
		set: (m, extra) => { mode = Object.assign({}, mode, extra, { mode: m }); return mode; }
	};
	const settingsLib = {
		load: () => settings,
		patch: (p) => { settings = { network: Object.assign({}, settings.network, p.network) }; }
	};
	const log = { error: () => {} };
	const ws = createWifiSetup({ net, modeLib, settingsLib, delayMs: 0, log });
	return { ws, calls, mode: () => mode, settings: () => settings };
}

test("Prüft vor dem Umschalten: Netzwerk, Passwortlänge, kein Doppelversuch", () => {
	const f = fakes(async () => ({ ok: true }));
	assert.throws(() => f.ws.start("", "x"), (e) => e.status === 400);
	assert.throws(() => f.ws.start("Heim", "kurz"), /8 bis 63/);
	assert.throws(() => f.ws.start("Heim", "x".repeat(64)), /8 bis 63/);
	assert.equal(f.calls.length, 0, "bei Eingabefehlern bleibt das Setup-WLAN an");
	f.ws.start("Heim", "richtig123");
	assert.throws(() => f.ws.start("Heim", "richtig123"), (e) => e.status === 409);
});

test("Erfolg: Antwort sofort, danach Heimnetz gespeichert, Modus FAMILY, Hotspot aus", async () => {
	const f = fakes(async () => ({ ok: true }));
	const { attempt, done } = f.ws.start("Heim", "richtig123");
	assert.equal(attempt.state, "connecting", "Antwort kommt vor dem Umschalten");
	assert.ok(f.mode().connectingUntil > Date.now(), "Watchdog lässt den Hotspot in Ruhe");
	await done;
	assert.equal(f.ws.status().state, "connected");
	assert.equal(f.settings().network.homeSsid, "Heim");
	assert.equal(f.mode().mode, "FAMILY");
	assert.equal(f.mode().connectingUntil, 0);
	assert.deepEqual(f.calls.map((c) => c[0]), ["connect", "stop"]);
});

test("Falsches Passwort: Setup-WLAN wieder an, Grund lesbar, neuer Versuch möglich", async () => {
	const f = fakes(async (ssid) => { throw wifiError(ssid, { stderr: "Error: Connection activation failed: Secrets were required, but not provided." }); });
	await f.ws.start("Heim", "falsch1234").done;
	const s = f.ws.status();
	assert.equal(s.state, "failed");
	assert.equal(s.reason, "password");
	assert.match(s.message, /Passwort für „Heim“ stimmt nicht/);
	assert.deepEqual(f.calls[1], ["start", "LUMIRA-Setup", "geheim123"], "derselbe Setup-Zugang wie vorher");
	assert.equal(f.mode().mode, "SETUP");
	assert.equal(f.mode().connectingUntil, 0);
	assert.equal(f.settings().network.homeSsid, undefined, "nichts Falsches gespeichert");
	assert.doesNotThrow(() => f.ws.start("Heim", "richtig123"), "zweiter Versuch geht");
});

test("nmcli-Fehler → Ursache", () => {
	assert.equal(wifiError("Heim", { stderr: "Error: No network with SSID 'Heim' found." }).reason, "not-found");
	assert.equal(wifiError("Heim", { killed: true, message: "Command failed" }).reason, "timeout");
	const other = wifiError("Heim", { stderr: "Error: irgendwas" });
	assert.equal(other.reason, "other");
	assert.equal(other.detail, "Error: irgendwas", "Rohtext nur fürs Log");
	assert.doesNotMatch(other.message, /irgendwas/, "kein nmcli-Text fürs Handy");
});
