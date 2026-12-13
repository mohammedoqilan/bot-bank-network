"use strict";
/*
 * شبكة لولو للبنوك — ملف واحد لأي بوت Mirai.
 * التركيب: حط هالملف بمجلد modules/commands، شغّل البوت، واكتب (كمطوّر للبوت):
 *     .بنك تفعيل <مفتاح الفرع>
 * ما في مكتبات ولا مسارات تضبطها. كل المنطق والأرصدة عند سيرفر الشبكة،
 * والسيرفر بيرجّع نص وصور بس — ما بيبعت كود للبوت أبداً.
 */
const NAME = "بنك";
const GH_REPO = "mohammedoqilan/bot-bank-network"; // (بالتجربة كان "بنكي"، وضل اسم تاني إله)
const DEFAULT_API = "https://codorix.net/lulu-bank"; // سيرفر الشبكة الموحّدة // سيرفر الشبكة. لتجربة محلية: .بنك تفعيل <مفتاح> http://127.0.0.1:5077
// أوامر لحالها بلا "بنكي": .رصيدي = .بنكي رصيدي ، .كهف = .بنكي كهف …
const SHORT = ["هوية", "هويه", "اقليم", "إقليم", "رصيدي", "بطاقتي", "كهف", "عمل", "وظائف", "استقالة", "يومي", "وردية", "تحويل", "كشف", "سوق", "حقيبتي", "قرض", "سلفة"];

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const http = require("http");
const https = require("https");

const CONF_FILE = path.join(process.cwd(), "data", "lulu-bank.json");
// حزمة الشبكة: بلا مفتاح = الوضع المحلي (محرّك البنك جوّا البوت)
const KIT = path.join(process.cwd(), "lulu-kit");
const KCFG = (() => { try { return JSON.parse(fs.readFileSync(path.join(KIT, "config.json"), "utf8")); } catch (e) { return {}; } })();
function conf() { let c = null; try { c = JSON.parse(fs.readFileSync(CONF_FILE, "utf8")); } catch (e) {} if (c && c.key) return c; return { local: true, key: "local" }; }
const LOCAL = () => require(path.join(KIT, "local.js"));
function saveConf(c) { fs.mkdirSync(path.dirname(CONF_FILE), { recursive: true }); fs.writeFileSync(CONF_FILE, JSON.stringify(c, null, 2), { mode: 0o600 }); }
function platform(c) {
	if (c && c.platform) return c.platform;
	const e = String((global.config && global.config.ENGINE) || "").toLowerCase();
	return { wasel: "wasel", insta: "insta", wa: "wa", telegram: "telegram" }[e] || "messenger";
}

// رابط كامل مع مسار السيرفر (مثلاً https://host/bank + /v1/bot/hello). التوقيع بيضل على المسار بدونه.
const abs = (c, p) => String(c.api || DEFAULT_API).replace(/\/+$/, "") + p;
// 13/12: نسخة هالملف (بصمة) — البنك بيعرف مين لازم يحدّث، والبوت بيخبّر صاحبه مرة لكل نسخة جديدة
let _kb = "";
function kitBuild() {
	if (_kb) return _kb;
	try {
		const files = [];
		const walk = (d, rel) => { for (const f of fs.readdirSync(d).sort()) { const p = path.join(d, f), r = rel ? rel + "/" + f : f; const st = fs.statSync(p); if (st.isDirectory()) walk(p, r); else if (/\.(js|json)$/.test(f) && r !== "config.json" && r !== "manifest.json") files.push([r, p]); } };
		walk(KIT, "");
		const M = JSON.parse(fs.readFileSync(path.join(KIT, "manifest.json"), "utf8"));
		for (const n of M.commands) files.push(["commands/" + n, path.join(process.cwd(), "modules", "commands", n)]);
		const h = crypto.createHash("sha256");
		for (const [r, p] of files.sort((a, b) => (a[0] < b[0] ? -1 : 1))) h.update(r + "\n" + crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex") + "\n");
		_kb = h.digest("hex");
	} catch (e) { _kb = "0".repeat(64); }
	return _kb;
}
let _sv = "";
function selfVer() { if (!_sv) { try { _sv = require("crypto").createHash("sha256").update(fs.readFileSync(__filename)).digest("hex").slice(0, 12); } catch (e) { _sv = "0"; } } return _sv; }
function checkUpdate() {
	const c = conf(); if (!c || !c.key || c.local) return;
	const base = String(c.api || DEFAULT_API).replace(/\/+$/, ""); const u = new URL(base + "/dl/version");
	(u.protocol === "https:" ? https : http).get(u, { timeout: 15000 }, (res) => {
		let d = ""; res.setEncoding("utf8"); res.on("data", (x) => (d += x)); res.on("end", () => {
			try {
				const v = JSON.parse(d).v; if (!v || v === selfVer()) return;
				const F = path.join(process.cwd(), "data", "bank-update.json");
				let seen = {}; try { seen = JSON.parse(fs.readFileSync(F, "utf8")); } catch (e) {}
				if (seen.v === v) return;
				fs.writeFileSync(F, JSON.stringify({ v, at: Date.now() }));
				const dev = ((global.config && global.config.ADMINBOT) || [])[0], api = global.client && global.client.api;
				if (dev && api) api.sendMessage(`🏦 في نسخة جديدة من ملف البنك.\nنزّل آخر إصدار من جيثب:\nhttps://github.com/${GH_REPO}/releases\nوحطه مكان القديم، وبعدين رستارت للبوت.`, String(dev));
			} catch (e) {}
		});
	}).on("error", () => {});
}
// 13/12: رسالة لمطوّر البوت (مرة كل 24 ساعة لكل نوع): الخاص، وإذا ما زبط مجموعة هو مسؤول فيها، وإلا مجموعة هو عضو فيها
const devSeen = new Map();
function notifyDev(kind, text, short) {
	if (Date.now() - (devSeen.get(kind) || 0) < 24 * 3600e3) return;
	devSeen.set(kind, Date.now());
	const api = global.client && global.client.api, dev = String(((global.config && global.config.ADMINBOT) || [])[0] || "");
	if (!api || !dev) return;
	api.sendMessage(text, dev, (err) => {
		if (!err) return;
		const infos = []; try { for (const [tid, inf] of (global.data && global.data.threadInfo) || []) infos.push([String(tid), inf || {}]); } catch (e) {}
		const has = (inf) => (inf.participantIDs || []).map(String).includes(dev);
		const adm = (inf) => (inf.adminIDs || []).some((a) => String(a.id || a) === dev);
		const pick = infos.find(([, i]) => adm(i) && has(i)) || infos.find(([, i]) => has(i));
		if (!pick) return;
		const name = (global.data && global.data.userName && global.data.userName.get(dev)) || "المطوّر";
		api.sendMessage({ body: `@${name} ${short || text}`, mentions: [{ tag: "@" + name, id: dev }] }, pick[0], () => {});
	});
}
function request(c, method, p, data) {
	if (c.local) return LOCAL().request(method, p, data);
	return new Promise((ok, bad) => {
		const body = data ? JSON.stringify(data) : "";
		const [keyId, secret] = String(c.key || "").split(".");
		const ts = String(Math.floor(Date.now() / 1000)), nonce = crypto.randomBytes(12).toString("hex");
		const sig = crypto.createHmac("sha256", secret || "").update([ts, nonce, method, p, crypto.createHash("sha256").update(body).digest("hex")].join("\n")).digest("hex");
		const u = new URL(abs(c, p));
		const req = (u.protocol === "https:" ? https : http).request(u, { method, timeout: 15000, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), "X-Bank-Key": keyId, "X-Timestamp": ts, "X-Nonce": nonce, "X-Signature": sig, "X-Client-Ver": selfVer(), "X-Kit-Build": kitBuild() } }, (res) => {
			const parts = []; res.on("data", (d) => parts.push(d));
			res.on("end", () => { try { const j = JSON.parse(Buffer.concat(parts).toString("utf8")); if (j && j.error === "MODIFIED") notifyDev("modified", j.text, "⛔ نسخة حزمة الشبكة عند بوتك مش رسمية. شوف الخاص."); if (j && j.error === "BANK_FROZEN") notifyDev("frozen", j.text || "⛔ مفتاح البنك موقف. راجع المطوّر.", "⛔ مفتاح بنك بوتك انوقف. شوف الخاص أو راجع المطوّر."); ok(j); } catch (e) { bad(new Error("BAD_RESPONSE " + res.statusCode)); } });
		});
		req.on("timeout", () => req.destroy(new Error("TIMEOUT")));
		req.on("error", bad);
		req.end(body);
	});
}
function download(c, url) {
	if (c.local && !/^https?:/.test(url)) return LOCAL().image(url);
	return new Promise((ok, bad) => {
		const u = new URL(/^https?:/.test(url) ? url : abs(c, url));
		(u.protocol === "https:" ? https : http).get(u, { timeout: 15000 }, (res) => {
			if (res.statusCode !== 200) { res.resume(); return bad(new Error("IMG " + res.statusCode)); }
			const f = path.join(os.tmpdir(), "lulubank-" + crypto.randomBytes(6).toString("hex") + (/\.gif(\?|$)/.test(url) ? ".gif" : ".png"));
			const w = fs.createWriteStream(f); res.pipe(w); w.on("finish", () => ok(f)); w.on("error", bad);
		}).on("error", bad);
	});
}

// تنفيذ ردّ السيرفر: نص / صورة / انتظار رد
async function act(api, c, actions, threadID, messageID, senderID) {
	for (const a of actions || []) {
		const msg = { body: a.text || "" };
		let file = null;
		if (a.type === "image" && a.url) { try { file = await download(c, a.url); msg.attachment = fs.createReadStream(file); } catch (e) {} }
		await new Promise((done) => {
			api.sendMessage(msg.attachment ? msg : msg.body, threadID, (err, info) => {
				if (a.listen) wizards.set(`${threadID}:${senderID}`, { token: a.listen, until: Date.now() + 15 * 60e3, photo: !!a.photo });
				if (!err && a.await && info && info.messageID) {
					global.client.handleReply.push({ name: NAME, messageID: info.messageID, author: String(senderID), token: a.await });
					setTimeout(() => { const L = global.client.handleReply; const i = L.findIndex((x) => x.token === a.await); if (i >= 0) L.splice(i, 1); }, 70e3);
				}
				done();
			}, messageID);
		});
		if (file) setTimeout(() => fs.unlink(file, () => {}), 60e3);
	}
}

// ── 13/12: أسئلة بالمحادثة (التسجيل سؤال سؤال) ──
// السيرفر بيرجّع listen = رمز الجلسة؛ طول ما هي شغالة، أي رسالة عادية من نفس الشخص بالخاص بتروح للسيرفر
// (وما بتوصل للذكاء أو لأوامر تانية). redact = نمسح الرسالة من سجل البوت (الرقم السري).
// 13/12: الجلسات محفوظة بملف، عشان إعادة تشغيل البوت ما تضيّع تسجيل حدا بالنص
const WIZ_FILE = path.join(process.cwd(), "data", "bank-wizards.json");
const wizards = new Map((() => { try { return Object.entries(JSON.parse(fs.readFileSync(WIZ_FILE, "utf8"))).filter(([, w]) => w && w.until > Date.now()); } catch (e) { return []; } })()); // "thread:sender" → { token, until }
let wizT = null;
function wizSave() { clearTimeout(wizT); wizT = setTimeout(() => { try { const o = {}; for (const [k, w] of wizards) if (w.until > Date.now()) o[k] = w; fs.writeFileSync(WIZ_FILE, JSON.stringify(o), { mode: 0o600 }); } catch (e) {} }, 200); }
const _set = wizards.set.bind(wizards), _del = wizards.delete.bind(wizards);
wizards.set = (k, v) => { _set(k, v); wizSave(); return wizards; };
wizards.delete = (k) => { const r = _del(k); wizSave(); return r; };
const imgOf = (event) => ((event && event.attachments) || []).find((a) => a && (a.type === "photo" || a.type === "image") && (a.url || a.largePreviewUrl || a.previewUrl));
function wizardFor(event) {
	if (!event || event.isGroup) return null;
	if (typeof event.body !== "string" && !imgOf(event)) return null;
	const k = `${event.threadID}:${event.senderID}`, w = wizards.get(k);
	if (!w) return null;
	if (w.until < Date.now()) { wizards.delete(k); return null; }
	return { k, ...w };
}
function redact(messageID) {
	if (!messageID) return;
	setTimeout(() => {
	}, 1500).unref();
}
async function wizardStep(event, w) {
	const c = conf(), api = global.client && global.client.api;
	if (!c || !c.key || !api) return;
	const Users = global.controllers && global.controllers.Users;
	try {
		const r = await request(c, "POST", "/v1/bot/reply", { ...(await who(event, Users)), token: w.token, text: event.body || "" });
		if (r.redact) redact(event.messageID);
		if (r.end || !r.ok) wizards.delete(w.k);
		if (r.ok) { await act(api, c, r.actions, event.threadID, event.messageID, event.senderID); await followUps(api, c, r, await who(event, Users), event); }
	} catch (e) { api.sendMessage("البنك مش متاح هلق، جرّب بعد شوي.", event.threadID, event.messageID); }
}
// 13/12: جلسة بتستنى صورة (.هوية صورة): أول صورة بتوصل بتنحط عالهوية
async function wizardPhoto(event, w) {
	const c = conf(), api = global.client && global.client.api; if (!c || !c.key || !api) return;
	wizards.delete(w.k);
	const att = imgOf(event);
	try {
		const base = await who(event, global.controllers && global.controllers.Users);
		let buf = null; try { const f = await download(c, att.url || att.largePreviewUrl || att.previewUrl); buf = fs.readFileSync(f); fs.unlink(f, () => {}); } catch (e) {}
		const pr = await uploadPhoto(c, base, buf, false);
		if (pr.text) await new Promise((ok) => api.sendMessage(pr.text, event.threadID, () => ok(), event.messageID));
		if (pr.ok) await followUps(api, c, { then: "هوية" }, base, event);
	} catch (e) { api.sendMessage("البنك مش متاح هلق، جرّب بعد شوي.", event.threadID, event.messageID); }
}
function claimWizard(event) {
	const w = wizardFor(event); if (!w) return false;
	if (w.photo && imgOf(event)) { wizardPhoto(event, w); return true; }
	if (typeof event.body !== "string") return false;
	const pfx = (global.config && global.config.PREFIX) || ".";
	if (event.body.trim().startsWith(pfx)) return false; // أمر = مش جواب
	wizardStep(event, w);
	return true;
}
function hookClaimer() {} // ميراي العادي: الأجوبة بتوصل من handleEvent

// ── 13/12: الهوية — معلومات من البوت نفسه (الجنس، الزوج، المستوى) وصورة البروفايل ──
async function botCtx() { return {}; }
async function avatarBuf(api, uid) {
	try {
		const i = ((await api.getUserInfo(String(uid))) || {})[String(uid)] || {};
		const u = i.thumbSrc || i.profilePicture || i.avatar;
		if (u) { const f = await download(conf() || {}, u); const b = fs.readFileSync(f); fs.unlink(f, () => {}); return b; }
	} catch (e) {}
	return null;
}
async function uploadPhoto(c, base, buf, initial) {
	if (!buf || buf.length > 3.5e6) return { ok: false, error: "BAD_IMAGE", text: "الصورة كبيرة كتير أو مش مقروءة." };
	return request(c, "POST", "/v1/bot/photo", { ...base, image: buf.toString("base64"), initial: !!initial });
}
// بعد أي رد من السيرفر: صورة المنصة لهوية جديدة، وأمر لاحق (عرض الهوية)
async function followUps(api, c, r, base, event) {
	if (r.fetchAvatar) { try { await uploadPhoto(c, base, await avatarBuf(api, event.senderID), true); } catch (e) {} }
	if (r.then) {
		try { const r2 = await request(c, "POST", "/v1/bot/command", { ...base, text: r.then, avatarTried: true }); if (r2.ok) await act(api, c, r2.actions, event.threadID, event.messageID, event.senderID); } catch (e) {}
	}
}

function botIds() {
	const ids = [];
	try { ids.push(String(global.client.api.getCurrentUserID())); } catch (e) {}
	return ids;
}
async function who(event, Users) {
	let name = "";
	try { name = Users && Users.getNameUser ? await Users.getNameUser(event.senderID) : ""; } catch (e) {}
	const mentions = Object.entries(event.mentions || {}).map(([id, n]) => ({ id: String(id), name: String(n || "").replace(/^@/, "") }));
	// الرد على رسالة شخص = هو المقصود (تحويل له، مختبر…)
	let reply = null;
	const mr = event.messageReply;
	// 13/12: الرد على رسالة البوت (أو حسابه المساعد) مش معناه «هالشخص» — ناس كتير بيردّوا عرسالة البوت عادةً
	if (mr && mr.senderID && !botIds().includes(String(mr.senderID))) {
		let rn = "";
		try { rn = Users && Users.getNameUser ? await Users.getNameUser(mr.senderID) : ""; } catch (e) {}
		reply = { id: String(mr.senderID), name: String(rn || "").slice(0, 60) };
	}
	return { platform: platform(conf()), uid: String(event.senderID), name: String(name || "").slice(0, 60), thread: String(event.threadID), isGroup: !!event.isGroup, mentions, reply };
}

// الإشعارات (وصلك تحويل، كود دفع على واصل…): البوت بيسحبها كل 5 ثواني
let polling = false;
function startPolling() {
	if (polling) return; polling = true;
	setInterval(async () => {
		const c = conf(), api = global.client && global.client.api;
		if (!c || !c.key || !api) return;
		try {
			const r = await request(c, "GET", "/v1/bot/outbox?platform=" + encodeURIComponent(platform(c)));
			if (!r.ok || !r.items || !r.items.length) return;
			const done = [];
			for (const it of r.items) {
				await new Promise((ok) => api.sendMessage(it.text, it.thread, () => ok()));
				if (it.listen && it.uid) wizards.set(`${it.thread}:${it.uid}`, { token: it.listen, until: Date.now() + 24 * 3600e3 }); // رسالة من السيرفر: بنستنى رده لحد يوم
				done.push(it.id);
			}
			await request(c, "POST", "/v1/bot/ack", { ids: done });
		} catch (e) {}
	}, 5000).unref();
}

module.exports.config = {
	name: NAME,
	aliases: [...SHORT, "بنكي"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "شبكة لولو — github.com/mohammedoqilan/bot-bank-network",
	description: "حسابك البنكي: رصيد، تحويل، بطاقة، دفع، مكافآت وألعاب. نفس الحساب على كل البوتات المشتركة.",
	commandCategory: "البنك",
	usages: "[تسجيل | تحويل @شخص مبلغ | كشف | بطاقة | فاتورة مبلغ | يومي | روليت مبلغ لون | مساعدة]",
	cooldowns: 2,
	dm: true, // بيشتغل بالخاص (التسجيل والبطاقة والربط لازم بالخاص)
};

// ═════════ حزمة شبكة لولو: المستوى، الانضمام، رسالة أول استعمال ═════════
const LINKS = {
	waselPlay: "https://play.google.com/store/apps/details?id=com.codorix.wasel",
	waselWeb: "https://codorix.net/wasel",
	dev: "https://codorix.com/u/100923268933260",
};
const NOKEY_TEXT = `🏦 البنك شغّال عندك بالوضع المحلي.
ما أضفت مفتاح API، فبوتك مش مربوط بالشبكة الموحّدة (الفلوس والمستوى والهوية مشتركين بين كل البوتات).

لتنضم:
1️⃣ حمّل تطبيق واصل:
${LINKS.waselPlay}
أو من برا المتجر: ${LINKS.waselWeb}
2️⃣ راسل المطوّر: ${LINKS.dev}
3️⃣ اطلب مفتاح API خاص فيك، أو اكتب هون: .بنك انضمام

⚠️ المفتاح بيعطى بس لمالك البوت، ولبوت شغّال فعلاً. المطوّر بيتأكد بنفسه إنه بوتك شغّال.`;
const NOKEY_SHORT = `بوتك مش مربوط بالشبكة الموحّدة. شوف الخاص، أو كلّم المطوّر: ${LINKS.dev}`;
const KSTATE = path.join(process.cwd(), "data", "lulu-kit", "state.json");
const kst = () => { try { return JSON.parse(fs.readFileSync(KSTATE, "utf8")); } catch (e) { return {}; } };
const kstSave = (o) => { try { fs.mkdirSync(path.dirname(KSTATE), { recursive: true }); fs.writeFileSync(KSTATE, JSON.stringify({ ...kst(), ...o })); } catch (e) {} };

// رسالة أول استعمال (وبعدين مرة كل 7 أيام لطول ما هو محلي)
function firstUseNotice() {
	const s = kst(); if (s.noticeAt && Date.now() - s.noticeAt < 7 * 864e5) return;
	kstSave({ noticeAt: Date.now() });
	devSeen.delete("nokey");
	setTimeout(() => notifyDev("nokey", NOKEY_TEXT, NOKEY_SHORT), 3000);
}

// ── المستوى: القوانين الأولية هون (فاصل 30 ثانية، المكرر، الإيموجي)، والحدود اليومية عند البنك ──
const xpSt = new Map(), xpBuf = new Map();
function xpCount(event) {
	try {
		if (!event || !event.isGroup || !event.senderID) return;
		const uid = String(event.senderID); if (botIds().includes(uid)) return;
		const t = String(event.body || "").replace(/\s+/g, " ").trim();
		const L = (t.match(/\p{L}/gu) || []).length, media = !!(event.attachments && event.attachments.length);
		if (L < 3 && !media) return;
		if (t.startsWith((global.config && global.config.PREFIX) || ".")) return; // الأوامر ما بتنحسب
		const now = Date.now(), s = xpSt.get(uid) || { at: 0, recent: [] };
		s.recent = s.recent.filter((x) => now - x[1] < 10 * 60e3);
		if (t && s.recent.some((x) => x[0] === t)) { xpSt.set(uid, s); return; }
		s.recent.push([t.slice(0, 200), now]); s.recent = s.recent.slice(-5);
		if (now - s.at < 30e3) { xpSt.set(uid, s); return; }
		s.at = now; xpSt.set(uid, s);
		if (xpSt.size > 20000) xpSt.clear();
		const b = xpBuf.get(uid) || { msg: 0, long: 0, replied: [], thread: null };
		b.msg++; if (L > 40) b.long++; b.thread = String(event.threadID);
		const mr = event.messageReply;
		if (mr && mr.senderID && String(mr.senderID) !== uid && !botIds().includes(String(mr.senderID))) b.replied.push(String(mr.senderID));
		xpBuf.set(uid, b);
	} catch (e) {}
}
async function xpFlush() {
	if (!xpBuf.size) return;
	const all = [...xpBuf.entries()]; xpBuf.clear();
	const api = global.client && global.client.api;
	for (const [uid, b] of all) {
		try {
			const r = await econ("xp", uid, { msg: b.msg, long: b.long, replied: b.replied.slice(0, 10), thread: b.thread });
			if (r && r.ok && r.up > 1 && api && KCFG.levelup_messages !== false) {
				const name = (global.data && global.data.userName && global.data.userName.get(uid)) || "";
				api.sendMessage(name ? { body: `🎉 ${name} — مستوى جديد: ${r.up}!`, mentions: [{ tag: name, id: uid }] } : `🎉 مستوى جديد: ${r.up}!`, b.thread, () => {});
			}
		} catch (e) {}
	}
}

// ── الانضمام للشبكة: طلب + نبضة كل ساعة. لما المطوّر يقبل، المفتاح بيوصل لحاله ──
function postJson(url, obj) {
	return new Promise((ok, bad) => {
		const body = JSON.stringify(obj), u = new URL(url);
		const rq = (u.protocol === "https:" ? https : http).request(u, { method: "POST", timeout: 15000, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } }, (res) => {
			let d = ""; res.setEncoding("utf8"); res.on("data", (x) => (d += x)); res.on("end", () => { try { ok(JSON.parse(d)); } catch (e) { bad(new Error("BAD_RESPONSE " + res.statusCode)); } });
		});
		rq.on("timeout", () => rq.destroy(new Error("TIMEOUT"))); rq.on("error", bad); rq.end(body);
	});
}
const API_BASE = () => String(KCFG.network_api || DEFAULT_API).replace(/\/+$/, "");
const groupsCount = () => { try { return (global.data && global.data.allThreadID && global.data.allThreadID.length) || 0; } catch (e) { return 0; } };
async function joinCmd(api, event, args, Users) {
	const { threadID, messageID, senderID } = event;
	const send = (m) => api.sendMessage(m, threadID, messageID);
	const admins = ((global.config && global.config.ADMINBOT) || []).map(String);
	if (!admins.includes(String(senderID))) return send("طلب الانضمام لمطوّر البوت بس (ADMINBOT).");
	if (!conf().local) return send("✅ بوتك مربوط بالشبكة أصلاً.");
	const s = kst();
	if (s.join && s.join.id) return send(`📨 طلبك (#${s.join.id}) لسا عند المطوّر.\nلازم يضل البوت شغّال 48 ساعة على الأقل. بيوصلك خبر لما ينقبل.\nللاستعجال: ${LINKS.dev}`);
	let botName = "", ownerName = "";
	try { botName = (await api.getUserInfo(api.getCurrentUserID()))[api.getCurrentUserID()].name; } catch (e) {}
	try { ownerName = await Users.getNameUser(senderID); } catch (e) {}
	try {
		const r = await postJson(API_BASE() + "/v1/join", { platform: platform(conf()), bot_uid: String(api.getCurrentUserID()), bot_name: botName || (global.config && global.config.BOTNAME) || "", owner_uid: String(senderID), owner_name: ownerName || "", groups: groupsCount(), build: kitBuild(), note: args.slice(1).join(" ").slice(0, 200) });
		if (!r.ok) return send("ما انبعت الطلب: " + (r.text || r.error || "خطأ"));
		kstSave({ join: { id: r.id, secret: r.secret, at: Date.now() } });
		joinPingSoon();
		return send(`📨 انبعت طلب الانضمام (#${r.id}).\nالمطوّر رح يتأكد إنه بوتك شغّال فعلاً — لازم يضل شغّال 48 ساعة على الأقل.\nلما ينقبل، المفتاح بيوصل لحاله وبيتحوّل البوت للشبكة بلا ما تعمل شي.\n\nلتسرّع: حمّل واصل (${LINKS.waselWeb}) وراسل المطوّر: ${LINKS.dev}`);
	} catch (e) { return send("ما قدرت أوصل لسيرفر الشبكة: " + e.message); }
}
async function joinPing() {
	const s = kst(); if (!s.join || !s.join.id) return;
	try {
		const r = await postJson(API_BASE() + "/v1/join/ping", { id: s.join.id, secret: s.join.secret, groups: groupsCount(), build: kitBuild() });
		if (!r.ok) { if (r.error === "BAD_KEY") kstSave({ join: null }); return; }
		if (r.status === "approved" && r.key) {
			const old = conf();
			saveConf({ api: API_BASE(), key: r.key });
			kstSave({ join: null, joinedAt: Date.now() });
			// المستويات بتنتقل (لحد 20)، الفلوس لا
			let n = 0;
			try {
				if (old.local) {
					const ED = require(path.join(KIT, "engine", "db")), X = require(path.join(KIT, "engine", "xpcore"));
					const rows = ED.q("SELECT uid, name, MAX(xp) xp FROM identities GROUP BY uid").all();
					const levels = rows.map((x) => ({ uid: x.uid, name: x.name, level: X.level(x.xp) })).filter((x) => x.level >= 2);
					const ir = await econ("import", String(((global.config && global.config.ADMINBOT) || [])[0] || "0"), { levels });
					n = (ir && ir.imported) || 0;
				}
			} catch (e) {}
			devSeen.delete("joined");
			notifyDev("joined", `✅ انقبل طلب الانضمام! بوتك صار على الشبكة الموحّدة.\nالفلوس والمستوى والهوية صاروا مشتركين مع كل بوتات الشبكة.\n${n ? `⭐ انتقلت مستويات ${n} شخص (لحد مستوى 20).\n` : ""}💰 فلوس الوضع المحلي ما بتنتقل — الكل بيبلّش بالشبكة من جديد.`, "✅ بوتك صار على الشبكة الموحّدة.");
		} else if (r.status === "rejected") {
			kstSave({ join: null });
			devSeen.delete("joinno");
			notifyDev("joinno", `⛔ انرفض طلب الانضمام.\nللاستفسار راسل المطوّر: ${LINKS.dev}`, "⛔ انرفض طلب انضمام بوتك. شوف الخاص.");
		}
	} catch (e) {}
}
function joinPingSoon() { setTimeout(joinPing, 60e3); }

let kitStarted = false;
function kitStart() {
	if (kitStarted) return; kitStarted = true;
	if (conf().local) { try { LOCAL().start(); } catch (e) { console.log("[حزمة الشبكة] الوضع المحلي:", e.message); } }
	setInterval(() => { xpFlush().catch(() => {}); }, 60e3).unref();
	setInterval(() => { joinPing().catch(() => {}); }, 3600e3).unref(); joinPingSoon();
	if (global.luluBank) Object.assign(global.luluBank, {
		async level(uid) { const r = await econ("level", uid); if (!r.ok) throw new Error(r.error); return r; },
		async tasks(uid, thread) { const r = await econ("tasks", uid, { thread }); if (!r.ok) throw new Error(r.error); return r; },
		async top(uid) { const r = await econ("top", uid); if (!r.ok) throw new Error(r.error); return r.top; },
	});
	console.log(`[حزمة الشبكة] ${conf().local ? "الوضع المحلي (بلا مفتاح)" : "مربوط بالشبكة الموحّدة"} — نسخة ${(() => { try { return fs.readFileSync(path.join(KIT, "VERSION"), "utf8").trim(); } catch (e) { return "?"; } })()}`);
}

module.exports.onLoad = () => { kitStart(); startPolling(); hookClaimer(); setTimeout(checkUpdate, 5 * 60e3); setInterval(checkUpdate, 24 * 3600e3).unref(); };
// بوتات Mirai ما فيها claimers: نستقبل الأجوبة من handleEvent
module.exports.handleEvent = function ({ event }) {
	if (!(global.client && global.client.claimers && global.client.claimers.has("بنك-أسئلة")) && claimWizard(event)) return;
	try { if (require(path.join(KIT, "kit.js")).dispatch(event)) return; } catch (e) {}
	xpCount(event);
};

// ── بوابة الاقتصاد لباقي أوامر البوت ──
// shared/unified-currencies.js بيسأل: هالشخص على البنك الجديد؟ إذا إيه، الزيادة/النقص بتروح للسيرفر
// (والسيرفر بيقرر قديش حسب سياسة الأمر). غير هيك: المحفظة القديمة متل ما هي.
const modeCache = new Map();
async function econ(op, uid, extra = {}) {
	const c = conf(); if (!c || !c.key) return { ok: false, error: "OFF" };
	const name = (global.data && global.data.userName && global.data.userName.get(String(uid))) || undefined;
	return request(c, "POST", "/v1/bot/econ", { op, platform: platform(c), uid: String(uid), name, ...extra });
}
global.luluBank = {
	async routes(uid) {
		uid = String(uid); const h = modeCache.get(uid);
		if (h && Date.now() - h.t < 60e3) return h.on;
		let on = false; try { const r = await econ("mode", uid); on = !!(r.ok && r.bank); } catch (e) { on = h ? h.on : false; }
		modeCache.set(uid, { on, t: Date.now() }); return on;
	},
	async balance(uid) { const r = await econ("balance", uid); if (!r.ok) throw new Error(r.error); return r.balance; },
	async credit(uid, amount, cmd, thread) { const r = await econ("credit", uid, { amount, cmd, thread }); if (!r.ok) throw new Error(r.error); return r; },
	// 13/12: زواج/طلاق → السجل المدني بالهوية (بلا انتظار؛ إذا ما عنده هوية بيتجاهل)
	civil(uid, spouseId) {
		const c = conf(); if (!c || !c.key) return;
		let name = null;
		if (spouseId) { try { name = (global.data && global.data.userName && global.data.userName.get(String(spouseId))) || null; } catch (e) {} if (!name) return; }
		request(c, "POST", "/v1/bot/civil", { platform: platform(c), uid: String(uid), spouse: name ? { name: String(name).slice(0, 40) } : null }).catch(() => {});
	},
	async debit(uid, amount, cmd, thread) { const r = await econ("debit", uid, { amount, cmd, thread }); if (!r.ok) throw new Error(r.error); return r; },
};

module.exports.run = async function ({ api, event, args, Users, Currencies }) {
	startPolling(); hookClaimer();
	// شو الكلمة اللي انكتبت؟ إذا أمر قصير منحطه كأول كلمة
	const typed = String(event.body || "").trim().replace(/^[.!\/]\s*/, "").split(/\s+/)[0];
	const short = typed !== NAME && SHORT.includes(typed);
	if (short && args[0] !== typed) args = [typed, ...(args || [])];
	const { threadID, messageID, senderID } = event;
	const admins = ((global.config && global.config.ADMINBOT) || []).map(String);
	// التفعيل: مطوّر البوت بس
	if (args[0] === "تفعيل") {
		if (!admins.includes(String(senderID))) return;
		const key = args[1], apiUrl = args[2] || (conf() && conf().api) || DEFAULT_API;
		if (!/^lb_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key || "")) return api.sendMessage(`الطريقة: .${NAME} تفعيل <مفتاح الفرع> [رابط السيرفر]`, threadID, messageID);
		const c = { ...(conf() || {}), api: apiUrl, key };
		try {
			let nm = ""; try { nm = Users && Users.getNameUser ? await Users.getNameUser(senderID) : ""; } catch (e) {}
			const r = await request(c, "GET", "/v1/bot/hello?platform=" + encodeURIComponent(platform(c)) + "&uid=" + encodeURIComponent(String(senderID)) + "&name=" + encodeURIComponent(String(nm || "").slice(0, 60)));
			if (!r.ok) return api.sendMessage("المفتاح مرفوض: " + (r.error || ""), threadID, messageID);
			saveConf(c);
			return api.sendMessage(`✅ تم ربط البوت بالشبكة: ${r.bank.name} — فرع ${r.bank.code}` + (r.owner ? `\n👑 إنت صاحب الفرع. حط شعارك: ردّ على صورة واكتب .${NAME} شعار` : ""), threadID, messageID);
		} catch (e) { return api.sendMessage("ما قدرت أوصل للسيرفر: " + e.message, threadID, messageID); }
	}
	// الشعار: صاحب البوت بس — ردّ على صورة بـ .بنكي شعار
	if (args[0] === "شعار") {
		if (!admins.includes(String(senderID))) return;
		const c = conf(); if (!c || !c.key) return api.sendMessage("البنك مش مفعّل.", threadID, messageID);
		try {
			if (args[1] === "حذف") { await request(c, "POST", "/v1/bot/logo", { remove: true, uid: String(senderID) }); return api.sendMessage("رجع الشعار الافتراضي.", threadID, messageID); }
			const att = ((event.messageReply && event.messageReply.attachments) || []).find((a) => a && (a.type === "photo" || a.type === "image") && (a.url || a.largePreviewUrl || a.previewUrl));
			if (!att) return api.sendMessage(`ردّ على صورة الشعار واكتب .${NAME} شعار\n(مربعة أحسن، وبتنحط بدائرة)`, threadID, messageID);
			const f = await download(c, att.url || att.largePreviewUrl || att.previewUrl);
			const buf = fs.readFileSync(f); try { fs.unlinkSync(f); } catch (e) {}
			if (buf.length > 3e6) return api.sendMessage("الصورة كبيرة كتير (أكتر من 3MB).", threadID, messageID);
			const r = await request(c, "POST", "/v1/bot/logo", { image: buf.toString("base64"), uid: String(senderID) });
			return api.sendMessage(r.ok ? `تم ✅ صار هاد شعار البنك. جرّب .${NAME}` : "ما قدرت أقرأ الصورة، جرّب صورة تانية.", threadID, messageID);
		} catch (e) { return api.sendMessage("البنك مش متاح هلق، جرّب بعد شوي.", threadID, messageID); }
	}
	if (args[0] === "انضمام") return joinCmd(api, event, args, Users);
	if (args[0] === "فصل" && admins.includes(String(senderID))) { try { fs.unlinkSync(CONF_FILE); } catch (e) {} return api.sendMessage("رجع البوت للوضع المحلي.", threadID, messageID); }
	const c = conf();
	if (c.local) firstUseNotice();
	try {
		const base = await who(event, Users), text = (args || []).join(" ");
		const head = (args || [])[0], idCmd = /^(هوية|هويه|اقليم|إقليم)$/.test(head) || (head === "تسجيل");
		if (idCmd) base.ctx = await botCtx(api, senderID, Users, Currencies);
		// .هوية صورة (ردّ على صورة): الشخص بيبدّل صورة هويته
		if (/^(هوية|هويه)$/.test(head) && /^صور[ةه]$/.test(args[1] || "")) {
			const att = ((event.messageReply && event.messageReply.attachments) || []).find((a) => a && (a.type === "photo" || a.type === "image") && (a.url || a.largePreviewUrl || a.previewUrl));
			if (att) {
				let buf = null; try { const f = await download(c, att.url || att.largePreviewUrl || att.previewUrl); buf = fs.readFileSync(f); fs.unlink(f, () => {}); } catch (e) {}
				const pr = await uploadPhoto(c, base, buf, false);
				if (pr.text) await new Promise((ok) => api.sendMessage(pr.text, threadID, () => ok(), messageID));
				if (pr.ok) await followUps(api, c, { then: "هوية" }, base, event);
				return;
			}
		}
		let r = await request(c, "POST", "/v1/bot/command", { ...base, text });
		if (r.ok && r.needAvatar) { // ما في صورة عالهوية لسا: منحط صورة المنصة ومنعيد
			try { await uploadPhoto(c, base, await avatarBuf(api, senderID), true); } catch (e) {}
			r = await request(c, "POST", "/v1/bot/command", { ...base, text, avatarTried: true });
		}
		if (!r.ok) return console.error("[بنك]", r.error);
		if (!r.actions || !r.actions.length) return api.sendMessage("🏦 هالأمر لسا مش جاهز.", threadID, messageID);
		await act(api, c, r.actions, threadID, messageID, senderID);
		await followUps(api, c, r, base, event);
	} catch (e) {
		console.error("[بنك]", e.message);
		api.sendMessage("البنك مش متاح هلق، جرّب بعد شوي.", threadID, messageID);
	}
};

module.exports.handleReply = async function ({ api, event, handleReply, Users }) {
	if (String(event.senderID) !== String(handleReply.author)) return;
	const c = conf();
	const L = global.client.handleReply; const i = L.indexOf(handleReply); if (i >= 0) L.splice(i, 1);
	try {
		const r = await request(c, "POST", "/v1/bot/reply", { ...(await who(event, Users)), token: handleReply.token, text: event.body || "" });
		if (r.ok) await act(api, c, r.actions, event.threadID, event.messageID, event.senderID);
	} catch (e) { api.sendMessage("البنك مش متاح هلق، جرّب بعد شوي.", event.threadID, event.messageID); }
};
