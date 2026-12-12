"use strict";
/*
 * شبكة لولو للبنوك — ملف واحد لأي بوت Mirai.
 * التركيب: حط هالملف بمجلد modules/commands، شغّل البوت، واكتب (كمطوّر للبوت):
 *     .بنك تفعيل <مفتاح الفرع>
 * ما في مكتبات ولا مسارات تضبطها. كل المنطق والأرصدة عند سيرفر الشبكة،
 * والسيرفر بيرجّع نص وصور بس — ما بيبعت كود للبوت أبداً.
 */
const NAME = "بنك"; // (بالتجربة كان "بنكي"، وضل اسم تاني إله)
const DEFAULT_API = "https://codorix.net/lulu-bank"; // سيرفر الشبكة. لتجربة محلية: .بنك تفعيل <مفتاح> http://127.0.0.1:5077
// أوامر لحالها بلا "بنكي": .رصيدي = .بنكي رصيدي ، .كهف = .بنكي كهف …
const SHORT = ["رصيدي", "بطاقتي", "كهف", "عمل", "وظائف", "استقالة", "يومي", "وردية", "تحويل", "كشف", "سوق", "حقيبتي", "قرض", "سلفة"];

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const http = require("http");
const https = require("https");

const CONF_FILE = path.join(process.cwd(), "data", "lulu-bank.json");
function conf() { try { return JSON.parse(fs.readFileSync(CONF_FILE, "utf8")); } catch (e) { return null; } }
function saveConf(c) { fs.mkdirSync(path.dirname(CONF_FILE), { recursive: true }); fs.writeFileSync(CONF_FILE, JSON.stringify(c, null, 2), { mode: 0o600 }); }
function platform(c) {
	if (c && c.platform) return c.platform;
	const e = String((global.config && global.config.ENGINE) || "").toLowerCase();
	return { wasel: "wasel", insta: "insta", wa: "wa", telegram: "telegram" }[e] || "messenger";
}

// رابط كامل مع مسار السيرفر (مثلاً https://host/bank + /v1/bot/hello). التوقيع بيضل على المسار بدونه.
const abs = (c, p) => String(c.api || DEFAULT_API).replace(/\/+$/, "") + p;
function request(c, method, p, data) {
	return new Promise((ok, bad) => {
		const body = data ? JSON.stringify(data) : "";
		const [keyId, secret] = String(c.key || "").split(".");
		const ts = String(Math.floor(Date.now() / 1000)), nonce = crypto.randomBytes(12).toString("hex");
		const sig = crypto.createHmac("sha256", secret || "").update([ts, nonce, method, p, crypto.createHash("sha256").update(body).digest("hex")].join("\n")).digest("hex");
		const u = new URL(abs(c, p));
		const req = (u.protocol === "https:" ? https : http).request(u, { method, timeout: 15000, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), "X-Bank-Key": keyId, "X-Timestamp": ts, "X-Nonce": nonce, "X-Signature": sig } }, (res) => {
			const parts = []; res.on("data", (d) => parts.push(d));
			res.on("end", () => { try { ok(JSON.parse(Buffer.concat(parts).toString("utf8"))); } catch (e) { bad(new Error("BAD_RESPONSE " + res.statusCode)); } });
		});
		req.on("timeout", () => req.destroy(new Error("TIMEOUT")));
		req.on("error", bad);
		req.end(body);
	});
}
function download(c, url) {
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

async function who(event, Users) {
	let name = "";
	try { name = Users && Users.getNameUser ? await Users.getNameUser(event.senderID) : ""; } catch (e) {}
	const mentions = Object.entries(event.mentions || {}).map(([id, n]) => ({ id: String(id), name: String(n || "").replace(/^@/, "") }));
	// الرد على رسالة شخص = هو المقصود (تحويل له، مختبر…)
	let reply = null;
	const mr = event.messageReply;
	if (mr && mr.senderID) {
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
			for (const it of r.items) { await new Promise((ok) => api.sendMessage(it.text, it.thread, () => ok())); done.push(it.id); }
			await request(c, "POST", "/v1/bot/ack", { ids: done });
		} catch (e) {}
	}, 5000).unref();
}

module.exports.config = {
	name: NAME,
	aliases: [...SHORT, "بنكي"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "شبكة لولو للبنوك",
	description: "حسابك البنكي: رصيد، تحويل، بطاقة، دفع، مكافآت وألعاب. نفس الحساب على كل البوتات المشتركة.",
	commandCategory: "البنك",
	usages: "[تسجيل | تحويل @شخص مبلغ | كشف | بطاقة | فاتورة مبلغ | يومي | روليت مبلغ لون | مساعدة]",
	cooldowns: 2,
	dm: true, // بيشتغل بالخاص (التسجيل والبطاقة والربط لازم بالخاص)
};

module.exports.onLoad = () => startPolling();

// ── بوابة الاقتصاد لباقي أوامر البوت ──
// shared/unified-currencies.js بيسأل: هالشخص على البنك الجديد؟ إذا إيه، الزيادة/النقص بتروح للسيرفر
// (والسيرفر بيقرر قديش حسب سياسة الأمر). غير هيك: المحفظة القديمة متل ما هي.
const modeCache = new Map();
async function econ(op, uid, extra = {}) {
	const c = conf(); if (!c || !c.key) return { ok: false, error: "OFF" };
	return request(c, "POST", "/v1/bot/econ", { op, platform: platform(c), uid: String(uid), ...extra });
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
	async debit(uid, amount, cmd, thread) { const r = await econ("debit", uid, { amount, cmd, thread }); if (!r.ok) throw new Error(r.error); return r; },
};

module.exports.run = async function ({ api, event, args, Users }) {
	startPolling();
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
			const r = await request(c, "GET", "/v1/bot/hello");
			if (!r.ok) return api.sendMessage("المفتاح مرفوض: " + (r.error || ""), threadID, messageID);
			saveConf(c);
			return api.sendMessage(`✅ تم ربط البوت بالشبكة: ${r.bank.name} — فرع ${r.bank.code}`, threadID, messageID);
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
	const c = conf();
	if (!c || !c.key) return admins.includes(String(senderID)) ? api.sendMessage(`البنك مش مفعّل. اكتب: .${NAME} تفعيل <المفتاح>`, threadID, messageID) : undefined;
	try {
		const r = await request(c, "POST", "/v1/bot/command", { ...(await who(event, Users)), text: (args || []).join(" ") });
		if (!r.ok) return console.error("[بنك]", r.error);
		if (!r.actions || !r.actions.length) return api.sendMessage("🏦 هالأمر صار جزء من بنك لولو الجديد، وعم نجهّزه ✨ قريباً", threadID, messageID);
		await act(api, c, r.actions, threadID, messageID, senderID);
	} catch (e) {
		console.error("[بنك]", e.message);
		api.sendMessage("البنك مش متاح هلق، جرّب بعد شوي.", threadID, messageID);
	}
};

module.exports.handleReply = async function ({ api, event, handleReply, Users }) {
	if (String(event.senderID) !== String(handleReply.author)) return;
	const c = conf(); if (!c) return;
	const L = global.client.handleReply; const i = L.indexOf(handleReply); if (i >= 0) L.splice(i, 1);
	try {
		const r = await request(c, "POST", "/v1/bot/reply", { ...(await who(event, Users)), token: handleReply.token, text: event.body || "" });
		if (r.ok) await act(api, c, r.actions, event.threadID, event.messageID, event.senderID);
	} catch (e) { api.sendMessage("البنك مش متاح هلق، جرّب بعد شوي.", event.threadID, event.messageID); }
};
