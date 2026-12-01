// Alarm-Weiterleitung (modules/MMM-aPagerAlarm/relay.js): Der Alarm kommt beim
// Ziel genau so an, wie die Melde-App ihn geschickt hat; keine Schleifen.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const path = require("path");
const { buildRelay, relay } = require(path.join(__dirname, "..", "..", "modules", "MMM-aPagerAlarm", "relay.js"));

const quiet = { error: () => {} };

function receiver() {
	return new Promise((resolve) => {
		const got = [];
		const srv = http.createServer((req, res) => {
			let body = "";
			req.on("data", (c) => (body += c));
			req.on("end", () => {
				got.push({ method: req.method, url: req.url, type: req.headers["content-type"], relay: req.headers["x-lumira-relay"], body });
				res.end("ok");
				if (srv.onGot) srv.onGot();
			});
		});
		srv.listen(0, "127.0.0.1", () => resolve({ srv, got, base: "http://127.0.0.1:" + srv.address().port }));
	});
}

function next(srv) { return new Promise((r) => { srv.onGot = r; }); }

test("POST: gleicher Body-Text und Content-Type, Ziel-Parameter bleiben", async () => {
	const { srv, got, base } = await receiver();
	const raw = '{"keyword":"B3 Wohnhaus","unit":"HLF 20","extra":{"lat":48.4}}';
	const done = next(srv);
	relay(base + "/hook?key=abc", { method: "POST", url: "/alarm?quelle=apager", headers: { "content-type": "application/json; charset=utf-8" }, rawBody: Buffer.from(raw) }, quiet);
	await done;
	srv.close();
	assert.deepEqual(got[0], { method: "POST", url: "/hook?key=abc&quelle=apager", type: "application/json; charset=utf-8", relay: "1", body: raw });
});

test("Formular-Alarm bleibt Formular, GET bleibt GET mit Query", async () => {
	const { srv, got, base } = await receiver();
	let done = next(srv);
	relay(base + "/hook", { method: "POST", url: "/alarm", headers: { "content-type": "application/x-www-form-urlencoded" }, rawBody: Buffer.from("stichwort=THL+1&einheit=LF") }, quiet);
	await done;
	done = next(srv);
	relay(base + "/hook", { method: "GET", url: "/alarm?keyword=Test&unit=MTW", headers: {} }, quiet);
	await done;
	srv.close();
	assert.equal(got[0].body, "stichwort=THL+1&einheit=LF");
	assert.equal(got[0].type, "application/x-www-form-urlencoded");
	assert.equal(got[1].method, "GET");
	assert.equal(got[1].url, "/hook?keyword=Test&unit=MTW");
});

test("Nicht weiterleiten: leer, ungültig, kein http(s), schon weitergeleitet", () => {
	const req = { method: "POST", url: "/alarm", headers: {}, rawBody: Buffer.from("{}") };
	assert.equal(buildRelay("", req), null);
	assert.equal(buildRelay("kein link", req), null);
	assert.equal(buildRelay("ftp://x/y", req), null);
	assert.equal(buildRelay("http://x/y", Object.assign({}, req, { headers: { "x-lumira-relay": "1" } })), null, "keine Schleife zwischen zwei Geräten");
});

test("Ziel nicht erreichbar: kein Absturz, Alarm läuft weiter", async () => {
	const errors = [];
	const sent = relay("http://127.0.0.1:1/hook?key=geheim", { method: "POST", url: "/alarm", headers: { "content-type": "application/json" }, rawBody: Buffer.from("{}") }, { error: (m) => errors.push(m) });
	assert.equal(sent, true);
	await new Promise((r) => setTimeout(r, 300));
	assert.equal(errors.length, 1);
	assert.doesNotMatch(errors[0], /geheim/, "Schlüssel aus der URL nicht im Log");
});
