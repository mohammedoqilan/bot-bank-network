"use strict";
// ═════════════════════════════════════════════════════════════════
//  قاطع الأمان (13/12، طلب بابا): ما في ربح كل ثانية، ولا مبالغ ضخمة
//   - على الشخص: الربح الزيادة بينرفض بهدوء (فاصل بين الأرباح + عدد بالـ10 دقايق + سقف يومي)
//   - على الفرع: علامات تلاعب واضحة → المفتاح بيوقف + تنبيه لصاحب الشبكة + رسالة لمطوّر البوت
//   - الفرع الأساسي (بوتاتنا) ما بيوقف لحاله أبداً: تنبيه بس
// ═════════════════════════════════════════════════════════════════
const D = require("./db");
const q = D.q;

const CFG = {
	gapMs: 5e3,           // اقل فاصل بين ربحين لنفس الشخص (بعض الألعاب بتدفع دفعتين ورا بعض)
	per10: 30,            // اكتر شي ارباح بالـ10 دقايق للشخص
	dayMax: 30000,        // اكتر شي بيوصل شخص من الألعاب/الجوائز باليوم
	hugeX: 20,            // طلب جائزة اكبر من 20 ضعف سقف اللعبة …
	hugeMin: 50000,       // … وفوق 50,000 = تلاعب (النسخة الرسمية ما بتطلب هيك)
	// علامات على الفرع بالـ10 دقايق
	denied10: 40,         // محاولات بأوامر ممنوعة/مش معروفة
	rate10: 80,           // ارباح انرفضت لأنها اسرع من الطبيعي
	big10: 3,             // اشخاص وصلوا السقف اليومي
};
const win = () => Math.floor(Date.now() / 600e3);
const day = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const mem = new Map(); // who → [اوقات الارباح]
for (const sql of ["ALTER TABLE banks ADD COLUMN frozen_reason TEXT", "ALTER TABLE banks ADD COLUMN frozen_at INTEGER"]) { try { D.db.exec(sql); } catch (e) {} }

const homeId = () => (q("SELECT MIN(id) id FROM banks").get() || {}).id;
const alerted = new Map();
function alertOwner(text) {
	try {
		const C = require("./core");
		for (const o of q("SELECT user_id FROM net_owners").all()) C.notifyUser(o.user_id, text);
	} catch (e) { console.error("[حماية]", e.message); }
}
function strike(bank, kind, detail) {
	D.audit("guard", "strike", { bank: bank.id, kind, detail });
	if (bank.id === homeId()) { // بوتاتنا: تنبيه مرة بالساعة لكل نوع
		const k = bank.id + ":" + kind;
		if (Date.now() - (alerted.get(k) || 0) < 3600e3) return;
		alerted.set(k, Date.now());
		return alertOwner(`⚠️ قاطع الأمان: نشاط غريب بالفرع الأساسي (${kind})\n${detail}\nما وقّفته لأنه فرعنا. شوف السجل.`);
	}
	freeze(bank, kind, detail);
}
function freeze(bank, kind, detail) {
	const b = q("SELECT * FROM banks WHERE id=?").get(bank.id);
	if (!b || b.status === "frozen") return;
	q("UPDATE banks SET status='frozen', frozen_reason=?, frozen_at=? WHERE id=?").run(kind, Date.now(), b.id);
	D.audit("guard", "freeze", { bank: b.id, kind, detail });
	console.log(`[حماية] جمّدت الفرع ${b.code} (${b.name}): ${kind} — ${detail}`);
	alertOwner(`🚨 قاطع الأمان وقّف مفتاح فرع «${b.name}» (${b.code})\nالسبب: ${kind}\n${detail}\nراجعه من .بنك شبكة — بيضل موقف لحد ما ترجّعه إنت.`);
}
const FROZEN_TEXT = "⛔ تم إيقاف مفتاحك لأنه تم اكتشاف نشاط مشبوه على بوتك.\nراجع المطوّر واطلب مرة تانية.";

function bump(bank, k) { return D.counter(`guard:${bank.id}:${k}:${win()}`, 1); }

// قبل الدفع: { ok:false, reason } = ارفض بهدوء
function before(bank, ident, pol, amount, cmd) {
	if (pol.kind === "deny" || pol.kind === "sink") {
		if (pol.kind === "deny" && bump(bank, "denied") === CFG.denied10) strike(bank, "اوامر ممنوعة كتير", `${CFG.denied10} محاولة دفع بأوامر ممنوعة او مش معروفة بـ10 دقايق (آخرها ${cmd || "؟"})`);
		return { ok: true };
	}
	if ((pol.kind === "prize" || pol.kind === "luck") && pol.max && amount > pol.max * CFG.hugeX && amount > CFG.hugeMin) {
		strike(bank, "مبلغ ضخم", `طلب ${amount} من ${cmd} وسقفها ${pol.max}`);
		return { ok: false, reason: "HUGE" };
	}
	if (pol.kind === "stake" || pol.kind === "invest") return { ok: true }; // من فلوس اللاعبين نفسهم (صندوق)
	const who = bank.id + ":" + ident.id, now = Date.now();
	const t = (mem.get(who) || []).filter((x) => now - x < 600e3);
	if ((t.length && now - t[t.length - 1] < CFG.gapMs) || t.length >= CFG.per10) {
		if (bump(bank, "rate") === CFG.rate10) strike(bank, "ربح سريع", `${CFG.rate10} ربح انرفض لأنه اسرع من الطبيعي بـ10 دقايق`);
		return { ok: false, reason: "RATE" };
	}
	const got = D.counter(`guard:day:${ident.id}:${day()}`);
	if (got >= CFG.dayMax) return { ok: false, reason: "DAY_MAX" };
	return { ok: true, room: CFG.dayMax - got };
}
// بعد الدفع
function after(bank, ident, paid, pol) {
	if (!paid || pol.kind === "stake" || pol.kind === "invest") return;
	const who = bank.id + ":" + ident.id, t = (mem.get(who) || []).filter((x) => Date.now() - x < 600e3);
	t.push(Date.now()); mem.set(who, t);
	if (mem.size > 20000) mem.clear();
	const k = `guard:day:${ident.id}:${day()}`, b4 = D.counter(k), now2 = D.counter(k, paid);
	if (b4 < CFG.dayMax && now2 >= CFG.dayMax && bump(bank, "big") === CFG.big10) strike(bank, "ارباح ضخمة", `${CFG.big10} اشخاص وصلوا سقف ${CFG.dayMax} باليوم خلال 10 دقايق`);
}
module.exports = { CFG, before, after, freeze, strike, FROZEN_TEXT };
