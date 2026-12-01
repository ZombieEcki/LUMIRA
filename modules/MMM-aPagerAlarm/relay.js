/* MMM-aPagerAlarm – Alarm unverändert an einen weiteren Webhook weiterleiten.
 *
 * Der eingehende Alarm (z. B. von aPager PRO) geht 1:1 weiter: gleiche Methode,
 * gleiche Query, gleicher Body-Text und Content-Type – so, als hätte die
 * Melde-App ihn direkt an das Ziel geschickt. Der Kopf X-Lumira-Relay markiert
 * weitergeleitete Alarme; die werden nicht noch einmal weitergeleitet (keine
 * Schleife, wenn zwei Geräte aufeinander zeigen).
 *
 * By Liam Eckhof
 * MIT Licensed.
 */

const http = require("http");
const https = require("https");
const { URL } = require("url");

const RELAY_HEADER = "x-lumira-relay";
const TIMEOUT_MS = 5000;

// Was an das Ziel geht – reine Funktion, damit testbar. null = nicht weiterleiten.
function buildRelay(target, req) {
	if (!target) return null;
	if (req.headers && req.headers[RELAY_HEADER]) return null;
	let url;
	try {
		url = new URL(target);
	} catch (err) {
		return null;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return null;
	// Query der Melde-App anhängen (Ziel-URL darf eigene Parameter haben, z. B. einen Schlüssel)
	const q = (req.originalUrl || req.url || "").split("?")[1];
	if (q) url.search = url.search ? url.search + "&" + q : "?" + q;
	const headers = { "X-Lumira-Relay": "1" };
	const body = req.method === "GET" ? null : (req.rawBody || Buffer.alloc(0));
	if (body) {
		headers["Content-Type"] = (req.headers && req.headers["content-type"]) || "application/octet-stream";
		headers["Content-Length"] = body.length;
	}
	return { url, method: req.method === "GET" ? "GET" : "POST", headers, body };
}

// Schickt ab und wartet nicht – der Alarm auf dem Bildschirm hängt nie davon ab.
function relay(target, req, log) {
	const r = buildRelay(target, req);
	if (!r) return false;
	const lib = r.url.protocol === "https:" ? https : http;
	const out = lib.request(r.url, { method: r.method, headers: r.headers, timeout: TIMEOUT_MS }, (res) => {
		res.resume();
		if (res.statusCode >= 400) log.error("MMM-aPagerAlarm: Weiterleitung an " + r.url.host + " → HTTP " + res.statusCode);
	});
	out.on("timeout", () => out.destroy(new Error("keine Antwort nach " + TIMEOUT_MS / 1000 + " s")));
	// Nur der Rechnername ins Log – die URL kann einen Schlüssel enthalten
	out.on("error", (err) => log.error("MMM-aPagerAlarm: Weiterleitung an " + r.url.host + " fehlgeschlagen: " + err.message));
	out.end(r.body || undefined);
	return true;
}

module.exports = { buildRelay, relay, RELAY_HEADER };
