"use strict";
// بوابة الاقتصاد: كل فلوس أوامر البوت (ألعاب، متجر، غرامات…) بتمر من هون.
// البوت بيقول "زيد فلان X من أمر كذا" — السيرفر بيقرر قديش فعلاً حسب سياسة الأمر:
//   prize : جايزة من ميزانية الفرع، بحد للمرة وسقف يومي للشخص حسب الفئة
//   stake : رهانات — الربح بيطلع من صندوق الرهانات بنفس الأمر والمحادثة بس (ما في فلوس من الهوا)
//   luck  : متل stake + شوية من الميزانية (جاكبوت صغير) بسقف
//   invest: مزرعة/بورصة — الربح ما بيتعدى (اللي حطه الشخص × مضاعف) خلال مدة
//   sink  : بياخد بس (متجر، غرامات) — الفلوس بتروح للمركزي
//   deny  : ممنوع (هدية عشوائية، سرقة، قرض قديم…)
const crypto = require("crypto");
const D = require("./db");
const { q, BankError } = D;
const U = require("./util");

D.db.exec(`
CREATE TABLE IF NOT EXISTS pots (k TEXT PRIMARY KEY, amount INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pending (ident_id INTEGER PRIMARY KEY, amount INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL);
`);

// السقف اليومي لكل شخص (من كل البوتات سوا) حسب الفئة
const CAPS = { games: 300, group: 600, luck: 500, events: 1500, invest: 3000, other: 200 };
const P = (kind, cat, max, extra = {}) => ({ kind, cat, max, ...extra });
// المفتاح = اسم ملف الأمر بلا .js
const POLICY = {
	// ألعاب المعرفة
	"G-عواصم": P("prize", "games", 25), "G-اعلام": P("prize", "games", 25), "G-ايموجي": P("prize", "games", 25),
	"T-شخصيات": P("prize", "games", 25), "T-قافية": P("prize", "games", 25), "T-قصة": P("prize", "games", 30),
	"T-سلسلة": P("prize", "games", 40), "T-مين_قالها": P("prize", "games", 25), "T-من_انا": P("prize", "games", 30),
	"T-كلمة": P("prize", "games", 25), "T-كنز": P("prize", "events", 200), "T-مناظرة": P("prize", "games", 50),
	// ألعاب جماعية
	"T-مافيا": P("prize", "group", 150), "T-جاسوس": P("prize", "group", 120), "T-برا": P("prize", "group", 120), "T-حرب": P("prize", "group", 150),
	// رهانات وحظ
	"T-روليت": P("stake", "luck", 0), "T-سباق": P("stake", "luck", 0), "T-عصابة": P("stake", "luck", 0),
	"T-مزاد": P("stake", "luck", 0), "T-مزاد_اعمى": P("stake", "luck", 0), "T-محكمة": P("stake", "other", 0),
	"G-صيد": P("luck", "luck", 60), "T-حيوان": P("luck", "luck", 60), "T-صندوق": P("prize", "luck", 150),
	"T-يانصيب": P("stake", "luck", 0, { potTTL: 3 * 864e5, potScope: "cmd" }),
	// استثمار
	"T-مزرعة": P("invest", "invest", 0, { mult: 2.5, window: 14 * 864e5 }), "T-بورصة": P("invest", "invest", 0, { mult: 3, window: 30 * 864e5 }),
	// فعاليات (من ميزانية الفرع)
	"T-بطولة": P("prize", "events", 1000), "T-تحدي_الشهر": P("prize", "events", 1000), "T-سؤال_اليوم": P("prize", "events", 100),
	"T-نجم": P("prize", "events", 300), "T-اوسمة": P("prize", "events", 300), "T-عيدي": P("prize", "events", 500), "T-مهمات": P("prize", "events", 150),
	// ألعاب جديدة (12/12)
	"T-استنتاج": P("prize", "games", 60), "T-الدخيل": P("prize", "games", 25), "T-امتحان": P("prize", "games", 50), "T-تشفير": P("prize", "games", 40),
	"T-جسور": P("prize", "games", 60), "T-شيفرة": P("prize", "games", 100), "T-لغزي": P("prize", "games", 30), "T-لو_كنت": P("prize", "games", 50),
	"T-محقق": P("prize", "games", 100), "T-معضلة": P("prize", "games", 90), "T-ممنوع_حرف": P("prize", "games", 20), "T-نيم": P("prize", "games", 30), "T-شطرنج": P("prize", "games", 100),
	"T-الرقم_الذهبي": P("prize", "group", 100), "T-تحدي_صور": P("prize", "group", 100), "T-جريمة": P("prize", "group", 100), "T-جزيرة": P("prize", "group", 200),
	"T-كلمة_ممنوعة": P("prize", "group", 150), "T-وحش": P("prize", "group", 100),
	"Ch-بيوت": P("prize", "events", 100), "Ch-هدف": P("prize", "events", 100), "Ch-موسم": P("prize", "events", 1500),
	// بياخد بس
	"T-متجر": P("sink"), "Ch-غرامة": P("sink"), "Ch-مكافأة": P("sink"), "T-شخصيتي": P("sink"),
	// ممنوع
	"B-بنك_هدية": P("deny"), "B-بنك_سرقة": P("deny"), "B-تاريخ": P("deny"), "T-قرض": P("deny"), "A-زيادة": P("deny"),
	"B-بنك_تحويل": P("deny"), "B-بنك_دفع": P("deny"), "B-بنك": P("deny"),
};
const policy = (cmd) => POLICY[cmd] || P("deny"); // أمر مش معروف: ما بيطبع فلوس

const potKey = (bank, cmd, pol, thread, userId) =>
	pol.kind === "invest" ? `inv:${cmd}:${userId}` : pol.potScope === "cmd" ? `pot:${bank.id}:${cmd}` : `pot:${bank.id}:${cmd}:${thread || "-"}`;
function potGet(k, ttl) {
	const r = q("SELECT * FROM pots WHERE k=?").get(k);
	if (!r) return 0;
	if (ttl && D.now() - r.updated > ttl) return 0;
	return r.amount;
}
function potAdd(k, n) {
	q("INSERT INTO pots (k, amount, updated) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET amount=MAX(0, amount+excluded.amount), updated=excluded.updated").run(k, n, D.now());
}
const capLeft = (cat, who) => Math.max(0, (CAPS[cat] || 0) - D.counter(`econ:${cat}:${who}:${U.day()}`));
const capUse = (cat, who, n) => D.counter(`econ:${cat}:${who}:${U.day()}`, n);
const CAT_AR = { games: "الألعاب", group: "الألعاب الجماعية", luck: "الحظ", events: "الفعاليات", other: "الجوايز" };
// وصل حد اليوم: منقلّه مرة وحدة باليوم لكل نوع، حتى ما يفكر إنه انضافله
function capNote(bank, ident, cat, thread) {
	if (!ident.user_id || !ident.platform) return;
	const k = `econ:note:${cat}:u${ident.user_id}:${U.day()}`;
	if (D.counter(k)) return; D.counter(k, 1);
	q("INSERT INTO outbox (bank_id, platform, uid, thread, text, created) VALUES (?,?,?,?,?,?)").run(bank.id, ident.platform, ident.uid, thread || null,
		`🏦 ${ident.name ? ident.name + "، " : ""}وصلت حد جوايز ${CAT_AR[cat] || "اليوم"} لليوم (${U.fmt(CAPS[cat])} لولو).\nاللي بتربحه بعدها ما بينضاف لحد بكرا. بتقدر تشتغل: .عمل`, D.now());
}

// C = core (بنمرره لنتجنب الدوران)
function make(C) {
	// صندوق الرهانات/الاستثمار: حساب نظام "pots"؛ المعلّق لغير المسجّلين: "pending"
	const sys = (n) => D.sysAccount(n);
	const target = (ident) => ident.user_id ? C.mainAccount(ident.user_id) : null;

	function balance(ident) { const a = target(ident); return a ? a.balance - a.hold : 0; }

	function credit(bank, ident, amount, cmd, thread) {
		amount = Math.floor(Number(amount) || 0);
		if (amount <= 0) return { paid: 0 };
		const pol = policy(cmd), who = ident.user_id ? "u" + ident.user_id : "i" + ident.id;
		let fromPot = 0, fromBudget = 0;
		// 13/12: قاطع الأمان (سرعة، سقف يومي، مبالغ ضخمة، أوامر ممنوعة)
		const G = require("./guard"), gb = G.before(bank, ident, pol, amount, cmd);
		if (!gb.ok) return { paid: 0, reason: gb.reason };
		const res = credit0();
		try { G.after(bank, ident, res.paid || 0, pol); } catch (e) {}
		return res;
		function credit0() { return D.tx(() => {
			if (pol.kind === "deny" || pol.kind === "sink") return { paid: 0, reason: "DENIED" };
			if (pol.kind === "stake" || pol.kind === "luck" || pol.kind === "invest") {
				const k = potKey(bank, cmd, pol, thread, ident.user_id || "i" + ident.id);
				const ttl = pol.kind === "invest" ? pol.window : pol.potTTL || 2 * 3600e3;
				fromPot = Math.min(amount, potGet(k, ttl));
				if (fromPot) potAdd(k, -fromPot);
			}
			const rest = amount - fromPot;
			if (rest > 0 && (pol.kind === "prize" || pol.kind === "luck")) fromBudget = Math.max(0, Math.min(rest, pol.max, capLeft(pol.cat, who), gb.room ?? Infinity));
			let paid = fromPot + fromBudget;
			if ((pol.kind === "prize" || pol.kind === "luck") && rest > 0 && fromBudget < Math.min(rest, pol.max)) capNote(bank, ident, pol.cat, thread);
			if (!ident.user_id) { // غير مسجّل: معلّق لحد 2000 بس
				const room = Math.max(0, 2000 - pendingOf(ident.id));
				if (paid > room) { const cut = paid - room; const back = Math.min(cut, fromBudget); fromBudget -= back; fromPot -= cut - back; paid = room; if (cut - back) potAdd(potKey(bank, cmd, pol, thread, "i" + ident.id), cut - back); }
			}
			if (!paid) return { paid: 0, reason: "CAP" };
			const to = target(ident) || sys("pending");
			const lines = [{ account: to.id, amount: paid }];
			if (fromPot) lines.push({ account: sys("pots").id, amount: -fromPot });
			if (fromBudget) {
				const k = `prize:${bank.id}:${U.day()}`;
				if (D.counter(k) + fromBudget > bank.prize_budget) throw new BankError("PRIZE_BUDGET");
				D.counter(k, fromBudget); capUse(pol.cat, who, fromBudget);
				lines.push({ account: sys("central").id, amount: -fromBudget });
			}
			D.post({ type: "game", bankId: bank.id, lines, meta: { cmd, thread, pot: fromPot, budget: fromBudget, asked: amount, ident: ident.id } });
			if (!ident.user_id) q("INSERT INTO pending (ident_id, amount, updated) VALUES (?, ?, ?) ON CONFLICT(ident_id) DO UPDATE SET amount=amount+excluded.amount, updated=excluded.updated").run(ident.id, paid, D.now());
			return { paid, pending: !ident.user_id };
		}); }
	}

	function debit(bank, ident, amount, cmd, thread) {
		amount = Math.floor(Number(amount) || 0);
		if (amount <= 0) return { taken: 0 };
		const acc = target(ident);
		if (!acc) throw new BankError("NO_ACCOUNT");
		const pol = policy(cmd);
		return D.tx(() => {
			const pooled = pol.kind === "stake" || pol.kind === "luck" || pol.kind === "invest";
			const to = pooled ? sys("pots") : sys("central");
			D.post({ type: pooled ? "stake" : "spend", bankId: bank.id, lines: [{ account: acc.id, amount: -amount }, { account: to.id, amount }], meta: { cmd, thread, ident: ident.id } });
			if (pooled) {
				const k = potKey(bank, cmd, pol, thread, ident.user_id);
				// الاستثمار: الربح ما بيتعدى المضاعف
				if (pol.kind !== "invest") potAdd(k, amount);
				if (pol.kind === "invest") {
					// الفرق بين المضاعف والمبلغ بيندفع من الميزانية وقت البيع، فمنحطه بالصندوق كإذن صرف
					const extra = Math.floor(amount * (pol.mult - 1));
					const k2 = `prize:${bank.id}:${U.day()}`;
					const allow = Math.max(0, Math.min(extra, bank.prize_budget - D.counter(k2), capLeft(pol.cat, "u" + ident.user_id)));
					if (allow) { D.counter(k2, allow); capUse(pol.cat, "u" + ident.user_id, allow); D.post({ type: "invest", bankId: bank.id, lines: [{ account: sys("central").id, amount: -allow }, { account: sys("pots").id, amount: allow }], meta: { cmd } }); }
					potAdd(k, amount + allow);
				}
			}
			return { taken: amount };
		});
	}

	// صناديق الرهانات اللي نسيت (أكتر من مدتها) بترجع للمركزي
	function sweep() {
		const old = q("SELECT * FROM pots WHERE amount>0").all();
		for (const r of old) {
			const cmd = r.k.split(":")[r.k.startsWith("inv:") ? 1 : 2], pol = policy(cmd);
			const ttl = pol.kind === "invest" ? pol.window : pol.potTTL || 2 * 3600e3;
			if (D.now() - r.updated <= ttl) continue;
			D.tx(() => {
				q("UPDATE pots SET amount=0 WHERE k=?").run(r.k);
				D.post({ type: "sweep", lines: [{ account: sys("pots").id, amount: -r.amount }, { account: sys("central").id, amount: r.amount }], meta: { k: r.k } });
			});
		}
	}

	// لما الشخص يسجّل/يربط: المعلّق بيتحوّل لحسابه
	function claim(identId, userId) {
		const r = q("SELECT * FROM pending WHERE ident_id=?").get(identId);
		if (!r || r.amount <= 0) return 0;
		D.post({ type: "claim", lines: [{ account: sys("pending").id, amount: -r.amount }, { account: C.mainAccount(userId).id, amount: r.amount }], meta: { ident: identId } });
		q("DELETE FROM pending WHERE ident_id=?").run(identId);
		return r.amount;
	}
	const pendingOf = (identId) => (q("SELECT amount FROM pending WHERE ident_id=?").get(identId) || { amount: 0 }).amount;

	return { balance, credit, debit, sweep, claim, pendingOf };
}

module.exports = { make, POLICY, CAPS, policy };
