// LUMIRA – nmcli-Wrapper (Access Point, WLAN-Scan/-Verbindung, Watchdog).
// Siehe concept/selfservice.md Abschnitt 7 ("nmcli … hotspot" / "nmcli dev
// wifi …") – NetworkManager ist der Bookworm-Standard auf Raspberry Pi OS.
//
// WICHTIG: alle nmcli-Aufrufe laufen über execFile() mit einem Argument-
// Array, NIEMALS über exec() mit zusammengebautem String – SSID/Passwort
// kommen vom Kunden (Formular bzw. später Captive Portal) und dürfen nicht
// in eine Shell interpoliert werden (Command-Injection-Risiko).
//
// Ungetestet auf echter Hardware in dieser Entwicklungsumgebung (kein Pi,
// kein nmcli hier verfügbar) – vor dem produktiven Einsatz auf einem
// Raspberry Pi mit Raspberry Pi OS Bookworm gegenprüfen.
"use strict";

const { execFile } = require("child_process");
const crypto = require("crypto");

const WIFI_IFACE = process.env.LUMIRA_WIFI_IFACE || "wlan0";
const AP_CON_NAME = "lumira-ap";
const AP_IP = "192.168.4.1";
const NMCLI_TIMEOUT_MS = 25000;

function run(args, { timeout = NMCLI_TIMEOUT_MS } = {}) {
	return new Promise((resolve, reject) => {
		execFile("nmcli", args, { timeout }, (err, stdout, stderr) => {
			if (err) {
				err.stderr = stderr;
				reject(err);
				return;
			}
			resolve(stdout);
		});
	});
}

// nmcli --terse trennt Felder mit ":" und escaped ein echtes ":" im Wert als
// "\:". Diese Funktion zerlegt eine terse-Zeile korrekt.
function splitTerse(line) {
	const fields = [];
	let cur = "";
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === "\\" && line[i + 1] === ":") {
			cur += ":";
			i++;
		} else if (ch === ":") {
			fields.push(cur);
			cur = "";
		} else {
			cur += ch;
		}
	}
	fields.push(cur);
	return fields;
}

async function checkConnectivity() {
	try {
		const out = await run(["networking", "connectivity", "check"], { timeout: 8000 });
		const state = out.trim();
		return { online: state === "full" || state === "limited", state };
	} catch (err) {
		return { online: false, state: "unknown", error: err.message };
	}
}

async function getActiveSsid() {
	try {
		const out = await run(["-t", "-f", "active,ssid", "dev", "wifi"]);
		for (const line of out.split("\n")) {
			if (!line.trim()) continue;
			const [active, ssid] = splitTerse(line);
			if (active === "yes") return ssid;
		}
		return null;
	} catch (err) {
		return null;
	}
}

async function scanWifi() {
	try {
		await run(["dev", "wifi", "rescan"], { timeout: 10000 }).catch(() => {});
		const out = await run(["-t", "-f", "ssid,signal,security", "dev", "wifi", "list"]);
		const seen = new Set();
		const networks = [];
		for (const line of out.split("\n")) {
			if (!line.trim()) continue;
			const [ssid, signal, security] = splitTerse(line);
			if (!ssid || seen.has(ssid)) continue;
			seen.add(ssid);
			networks.push({ ssid, signal: Number(signal) || 0, secure: !!security && security !== "--" });
		}
		networks.sort((a, b) => b.signal - a.signal);
		return networks;
	} catch (err) {
		throw new Error(`WLAN-Scan fehlgeschlagen: ${err.message}`);
	}
}

async function connectWifi(ssid, psk) {
	if (!ssid) throw new Error("SSID fehlt");
	// Die Kurzform "nmcli device wifi connect <ssid> password <psk>" verlässt
	// sich darauf, dass nmcli den Sicherheitstyp (WPA/WPA2) automatisch aus
	// dem WLAN-Scan-Cache erkennt. Das ist unzuverlässig (z.B. bei veraltetem
	// Scan-Cache) und führt dann zu "802-11-wireless-security.key-mgmt:
	// property is missing". Deshalb wie schon bei ensureApProfile() unten:
	// Profil explizit anlegen und wifi-sec.key-mgmt selbst setzen, statt
	// nmclis Automatik zu vertrauen. Ein evtl. vorhandenes gleichnamiges
	// Profil (z.B. von Raspberry Pi Imager) wird vorher entfernt, damit immer
	// frisch angelegt wird.
	const CON_NAME = ssid;
	await run(["connection", "delete", CON_NAME]).catch(() => {});
	try {
		await run(["connection", "add", "type", "wifi", "con-name", CON_NAME, "ifname", WIFI_IFACE, "ssid", ssid], { timeout: 15000 });
		if (psk) {
			await run(["connection", "modify", CON_NAME, "wifi-sec.key-mgmt", "wpa-psk", "wifi-sec.psk", psk], { timeout: 15000 });
		}
		await run(["connection", "up", CON_NAME], { timeout: 30000 });
		const active = await getActiveSsid();
		if (active !== ssid) throw Object.assign(new Error(`verbunden mit "${active}" statt "${ssid}"`), { stderr: "" });
		return { ok: true, ssid: active };
	} catch (err) {
		// Profil mit falschem Passwort nicht liegen lassen – sonst versucht
		// NetworkManager es immer wieder und stört das Setup-WLAN
		await run(["connection", "delete", CON_NAME]).catch(() => {});
		throw wifiError(ssid, err);
	}
}

// nmcli-Fehler in eine verständliche Ursache übersetzen (reason + Satz fürs Handy)
function wifiError(ssid, err) {
	const text = String((err && (err.stderr || err.message)) || "");
	let reason = "other";
	let message = `LUMIRA konnte sich nicht mit „${ssid}“ verbinden. Bitte erneut versuchen.`;
	if (/secrets were required|no secrets|wrong password|4-way handshake/i.test(text)) {
		reason = "password";
		message = `Das WLAN-Passwort für „${ssid}“ stimmt nicht. Bitte erneut eingeben.`;
	} else if (/no network with ssid|could not be found/i.test(text)) {
		reason = "not-found";
		message = `„${ssid}“ ist nicht in Reichweite. Steht LUMIRA nah genug am Router?`;
	} else if (err && err.killed) {
		reason = "timeout";
		message = `„${ssid}“ hat nicht geantwortet. Passwort und Abstand zum Router prüfen und erneut versuchen.`;
	}
	const e = new Error(message);
	e.reason = reason;
	e.detail = text.trim();
	return e;
}

async function ensureApProfile(ssid, psk) {
	try {
		await run(["con", "show", AP_CON_NAME]);
	} catch (err) {
		await run(["con", "add", "type", "wifi", "ifname", WIFI_IFACE, "con-name", AP_CON_NAME, "autoconnect", "no", "ssid", ssid]);
	}
	await run([
		"con", "modify", AP_CON_NAME,
		"802-11-wireless.mode", "ap",
		"802-11-wireless.band", "bg",
		"802-11-wireless.ssid", ssid,
		"ipv4.method", "shared",
		"ipv4.addresses", `${AP_IP}/24`,
		"wifi-sec.key-mgmt", "wpa-psk",
		"wifi-sec.psk", psk
	]);
}

async function startHotspot(ssid, psk) {
	if (!ssid || !psk || psk.length < 8) {
		throw new Error("AP-SSID und ein mindestens 8-stelliges AP-Passwort werden benötigt");
	}
	await ensureApProfile(ssid, psk);
	await run(["con", "up", AP_CON_NAME], { timeout: 20000 });
	return { ssid, ip: AP_IP };
}

async function stopHotspot() {
	try {
		await run(["con", "down", AP_CON_NAME]);
	} catch (err) {
		// bereits inaktiv – kein Fehler
	}
}

async function isHotspotActive() {
	try {
		const out = await run(["-t", "-f", "NAME", "con", "show", "--active"]);
		return out.split("\n").some((l) => l.trim() === AP_CON_NAME);
	} catch (err) {
		return false;
	}
}

function generatePassword(length = 12) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
	const bytes = crypto.randomBytes(length);
	let out = "";
	for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
	return out;
}

module.exports = {
	WIFI_IFACE,
	AP_CON_NAME,
	AP_IP,
	checkConnectivity,
	getActiveSsid,
	scanWifi,
	connectWifi,
	wifiError,
	startHotspot,
	stopHotspot,
	isHotspotActive,
	generatePassword
};
