// ═════════════════════════════════════════════════════════════════
//  .صندوق (06/12، طلب بابا) — صندوق حظ مرة باليوم لكل شخص (على كل المنصات، بتوقيت الاردن)
//   مصاري قليلة/كتير، لقب "📦 محظوظ اليوم" 24 ساعة، ولا شي، او خسارة صغيرة 😂
//  shared/box.json { "plat:uid": "اليوم" }
// ═════════════════════════════════════════════════════════════════
const path = require("path");
const K = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "صندوق",
	aliases: ["صندوق_الحظ", "افتح", "box"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "Codorix",
	description: "صندوق حظ يومي: مصاري، لقب، ولا شي 😂",
	commandCategory: "البنك",
	usages: "",
	cooldowns: 5,
};

const FILE = require("path").join(process.cwd(), "data", "lulu-kit", "box.json");
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const EMPTY = ["📭 فاضي! بس فيه ورقة مكتوب عليها: 'جرب بكرة' 😂", "🕸️ فاضي… في عنكبوت ساكن فيه بس 🕷️", "🎈 طلع بالون وطار 😂 ولا شي", "🧦 جراب واحد… وين التاني؟ 🤔"];

module.exports.run = async function ({ api, event, Users }) {
	const tid = String(event.threadID), uid = String(event.senderID), key = `${K.plat()}:${uid}`;
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	const B = K.readJson(FILE, {}), day = K.today();
	if (B[key] === day) {
		const n = K.jo(); const left = 24 * 60 - (n.getUTCHours() * 60 + n.getUTCMinutes());
		return send(`📦 فتحت صندوقك اليوم! الجاي بعد ${Math.floor(left / 60)} ساعة و${left % 60} دقيقة`);
	}
	B[key] = day; K.writeJson(FILE, B);
	const C = K.cur(), name = K.first((await Users.getNameUser(uid).catch(() => "")) || K.nameOf(uid));
	const r = Math.random();
	let out;
	if (r < 0.04) { const m = rnd(100, 150); await C.increaseMoney(uid, m); out = `💎💎 جاكبوت!! ${m} لولو 🤑`; }
	else if (r < 0.16) { const m = rnd(40, 80); await C.increaseMoney(uid, m); out = `💰 كنز صغير: ${m} لولو`; }
	else if (r < 0.56) { const m = rnd(10, 30); await C.increaseMoney(uid, m); out = `🪙 ${m} لولو`; }
	else if (r < 0.66 && event.isGroup) {
		try {
			const F = path.join(process.cwd(), "data", "titles.json"), t = K.readJson(F, {}), g = (t[tid] ||= {}); g.titles ||= {};
			const cur = g.titles[uid];
			if (!cur || !(cur.until > Date.now())) { g.titles[uid] = { title: "📦 محظوظ اليوم", until: Date.now() + 864e5, price: 0, name }; K.writeJson(F, t); out = "🏷️ لقب \"📦 محظوظ اليوم\" لـ 24 ساعة (بيطلع ببطاقتك)"; }
		} catch (e) {}
		if (!out) { const m = rnd(40, 80); await C.increaseMoney(uid, m); out = `🪙 ${m} لولو`; }
	}
	else if (r < 0.88) out = EMPTY[Math.floor(Math.random() * EMPTY.length)];
	else {
		const have = Number(((await C.getData(uid).catch(() => null)) || {}).money || 0), m = Math.min(have, rnd(50, 200));
		if (m > 0) { await C.decreaseMoney(uid, m); out = `🐍 فخ! طلعت حية وسرقت ${m} لولو 😂`; } else out = EMPTY[0];
	}
	return send(`📦 ${name} فتح صندوق الحظ…\n━━━━━━━━━━━━\n${out}\n━━━━━━━━━━━━\n⏰ الصندوق الجاي بكرة`);
};
