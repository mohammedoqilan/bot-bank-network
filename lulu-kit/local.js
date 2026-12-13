"use strict";
// ═════════════════════════════════════════════════════════════════
//  الوضع المحلي (بلا مفتاح): نفس محرّك بنك الشبكة بالزبط، شغّال جوّا البوت بقاعدة بيانات عنده
//  data/lulu-kit/bank.db — الفلوس هون بتضل ببوتك بس (ما بتنتقل لبوتات الشبكة)
// ═════════════════════════════════════════════════════════════════
const fs = require("fs");
const path = require("path");

const DATA = path.join(process.cwd(), "data", "lulu-kit");
fs.mkdirSync(DATA, { recursive: true });
process.env.BANK_DATA = DATA;
process.env.BANK_LOCAL = "1";
process.env.BANK_MAIL = "log";
process.env.BANK_PUBLIC_URL = "";
if (!process.env.CANVAS_PATH) { try { process.env.CANVAS_PATH = require.resolve("canvas", { paths: [process.cwd()] }); } catch (e) {} }
if (!process.env.QRCODE_PATH) { try { process.env.QRCODE_PATH = require.resolve("qrcode", { paths: [process.cwd()] }); } catch (e) {} }

const CFG = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "config.json"), "utf8")); } catch (e) { return {}; } })();
const E = path.join(__dirname, "engine");
const D = require(E + "/db"), C = require(E + "/core"), API = require(E + "/botapi"), BOT = require(E + "/bot");

let B = null;
function bank() {
	if (B && Date.now() - B.t < 30e3) return B.b;
	let b = D.q("SELECT * FROM banks ORDER BY id LIMIT 1").get();
	if (!b) {
		const r = C.createBank({ code: "00001", name: String(CFG.bank_name || "البنك").slice(0, 30), color1: CFG.color1, color2: CFG.color2, cmd: "بنك", status: "live" });
		b = r.bank;
		try { D.q("UPDATE banks SET prize_budget=? WHERE id=?").run(Math.max(1000, Number(CFG.daily_prize_budget) || 20000), b.id); } catch (e) {}
		try { const ID = require(E + "/ident"); ID.region(b); ID.setRegion(b, "رمز", String(CFG.region_code || "LK").slice(0, 2).toUpperCase()); ID.setRegion(b, "اسم", CFG.region_name || "الإقليم"); if (CFG.region_motto) ID.setRegion(b, "عبارة", CFG.region_motto); } catch (e) { console.log("[حزمة الشبكة] الإقليم:", e.message); }
		b = D.q("SELECT * FROM banks WHERE id=?").get(b.id);
	}
	B = { b, t: Date.now() }; return b;
}
// مطوّر البوت = مسؤول البنك المحلي
function adminSync(data) {
	try {
		const admins = ((global.config && global.config.ADMINBOT) || []).map(String);
		if (data && data.uid && admins.includes(String(data.uid))) D.q("UPDATE identities SET admin=1 WHERE bank_id=? AND uid=?").run(bank().id, String(data.uid));
	} catch (e) {}
}
async function request(method, p, data) {
	const u = new URL("http://local" + p);
	const b = bank();
	if (u.pathname === "/v1/bot/hello") return { ok: true, local: true, bank: { code: b.code, name: b.name, cmd: b.cmd, status: b.status } };
	if (data && data.uid) { try { C.identity(b, data.platform, data.uid, data.name, data.thread); } catch (e) {} adminSync(data); }
	const r = await API.call(b, u.pathname, u.searchParams, data || {}, {});
	return { status: r.status, ...r.body };
}
// صور البطاقات: من الذاكرة مباشرة (ما في موقع)
function image(url) {
	const m = String(url).match(/\/img\/([A-Za-z0-9_-]+)\.(png|gif)/);
	const it = m && BOT.images.get(m[1]);
	if (!it) return Promise.reject(new Error("no image"));
	const f = path.join(require("os").tmpdir(), "lulukit-" + m[1] + "." + m[2]);
	fs.writeFileSync(f, it.buf);
	return Promise.resolve(f);
}
// المؤقتات (نفس السيرفر): الورديات، القروض، المزادات، السوق، الضريبة، الهويات
let started = false;
function start() {
	if (started) return; started = true;
	const t = (ms, fn) => setInterval(() => { try { fn(); } catch (e) { console.log("[حزمة الشبكة]", e.message); } }, ms).unref();
	t(30e3, () => C.expireIntents());
	t(30e3, () => require(E + "/jobs").settle(C));
	t(30e3, () => require(E + "/auction").make(C).settle());
	t(10 * 60e3, () => require(E + "/loans").make(C).collect());
	t(10 * 60e3, () => require(E + "/market").make(C).autoRelease());
	t(10 * 60e3, () => require(E + "/market").make(C).expireRentals());
	t(10 * 60e3, () => C.econ().sweep());
	t(3600e3, () => require(E + "/tax").make(C).run(bank()));
	t(3600e3, () => { const ID = require(E + "/ident"); ID.backfill(bank()); });
}
module.exports = { request, image, start, bank };
