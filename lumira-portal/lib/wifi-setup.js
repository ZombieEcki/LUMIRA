// LUMIRA – WLAN-Wechsel in der Ersteinrichtung (Setup-Bildschirm).
//
// Der Pi hat nur einen WLAN-Chip: Sobald er sich mit dem Heimnetz verbindet,
// ist „LUMIRA-Setup“ weg – und mit ihm das Handy, das gerade fragt. Deshalb
// antwortet das Portal zuerst und schaltet erst danach um. Klappt die
// Verbindung nicht (z. B. falsches Passwort), geht das Setup-WLAN von selbst
// wieder an und status() sagt, woran es lag. Das Handy fragt status() abwechselnd
// im Setup-WLAN und unter der Heimnetz-Adresse ab (public/app.js waitForWifi).
"use strict";

// So lange lässt der Watchdog (provision.js) den Hotspot in Ruhe
const GUARD_MS = 3 * 60 * 1000;

function httpError(status, message) {
	const err = new Error(message);
	err.status = status;
	return err;
}

function createWifiSetup({ net, settingsLib, modeLib, delayMs = 1500, now = Date.now, log = console }) {
	let attempt = { state: "idle" };

	function status() {
		return attempt;
	}

	// Prüft und merkt den Versuch; die Umschaltung läuft nach delayMs (Antwort ist dann raus).
	function start(rawSsid, rawPsk) {
		const ssid = String(rawSsid || "").trim();
		const psk = String(rawPsk || "");
		if (!ssid) throw httpError(400, "Bitte zuerst ein Netzwerk auswählen.");
		if (ssid.length > 32) throw httpError(400, "Der WLAN-Name ist zu lang (höchstens 32 Zeichen).");
		// WPA2/WPA3-Personal: 8 bis 63 Zeichen – kürzer kann nur falsch sein, also gar nicht erst umschalten
		if (psk && (psk.length < 8 || psk.length > 63)) throw httpError(400, "Ein WLAN-Passwort hat 8 bis 63 Zeichen. Bitte prüfen.");
		if (attempt.state === "connecting") throw httpError(409, "LUMIRA verbindet sich gerade schon – bitte kurz warten.");
		attempt = { state: "connecting", ssid, at: new Date(now()).toISOString() };
		modeLib.set(modeLib.get().mode, { connectingUntil: now() + GUARD_MS });
		const done = new Promise((resolve) => setTimeout(resolve, delayMs)).then(() => run(ssid, psk));
		return { attempt, done };
	}

	async function run(ssid, psk) {
		const at = () => new Date(now()).toISOString();
		try {
			await net.connectWifi(ssid, psk);
			settingsLib.patch({ network: { homeSsid: ssid, homePsk: psk, mode: "family" } });
			modeLib.set(modeLib.MODES.FAMILY, { reason: "wifi-connected", connectingUntil: 0 });
			await net.stopHotspot().catch(() => {});
			attempt = { state: "connected", ssid, at: at() };
		} catch (err) {
			if (err.detail) log.error("[wifi-setup] nmcli:", err.detail);
			attempt = { state: "failed", ssid, reason: err.reason || "other", message: err.reason ? err.message : `LUMIRA konnte sich nicht mit „${ssid}“ verbinden. Bitte erneut versuchen.`, at: at() };
			// Setup-WLAN wieder öffnen, damit das Handy zurückkommt und den Grund sieht
			const m = modeLib.get();
			const n = (settingsLib.load().network) || {};
			const apSsid = m.apSsid || n.apSsid || "LUMIRA-Setup";
			const apPsk = m.apPsk || n.apPsk;
			try {
				await net.startHotspot(apSsid, apPsk);
			} catch (e) {
				log.error("[wifi-setup] Setup-WLAN ließ sich nicht wieder starten:", e.message);
			}
			modeLib.set(modeLib.MODES.SETUP, { reason: "wifi-failed", connectingUntil: 0, apSsid, apPsk });
		}
	}

	return { start, status };
}

module.exports = { createWifiSetup, GUARD_MS };
