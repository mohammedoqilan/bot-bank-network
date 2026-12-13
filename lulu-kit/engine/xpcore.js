"use strict";
// ═════════════════════════════════════════════════════════════════
//  المستوى على السيرفر (13/12) — للفروع الخارجية وللوضع المحلي بحزمة الشبكة
//  نفس قوانين shared/xp.js (بوتاتنا الأربعة)، بس محفوظ بقاعدة البنك على الهوية (identities.xp)
//  البوت بيبعت كل دقيقة دفعة: { msg, long, replied:[uid] } — السيرفر بيطبّق الحدود اليومية
//  المهمات اليومية بتنحسب وبتندفع هون (البوت ما بيقرر شي)
// ═════════════════════════════════════════════════════════════════
const D = require("./db");
const q = D.q;

const level = (p) => (p <= 0 ? 0 : Math.floor((Math.sqrt(1 + (4 * p) / 3) + 1) / 2));
const need = (L) => (L <= 0 ? 0 : 3 * L * (L - 1));
const RULES = {
	msg: [1, 150], first: [5, 5], replied: [2, 30], game: [10, 100], work: [5, null], transfer: [2, 20], daily: [5, 5], task: [0, null], warn: [-50, null], kick: [-200, null],
};
for (const sql of [
	"ALTER TABLE identities ADD COLUMN xp INTEGER NOT NULL DEFAULT 0",
	"CREATE TABLE IF NOT EXISTS xp_day (ident_id INTEGER NOT NULL, day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, c INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (ident_id, day, k))",
	"CREATE TABLE IF NOT EXISTS xp_state (ident_id INTEGER PRIMARY KEY, streak INTEGER NOT NULL DEFAULT 0, last_day TEXT, last_batch INTEGER)",
	"CREATE TABLE IF NOT EXISTS xp_tasks (ident_id INTEGER NOT NULL, day TEXT NOT NULL, paid TEXT NOT NULL DEFAULT '[]', bonus INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (ident_id, day))",
]) { try { D.db.exec(sql); } catch (e) {} }

const today = (t = Date.now()) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
const state = (id) => q("SELECT * FROM xp_state WHERE ident_id=?").get(id) || { ident_id: id, streak: 0, last_day: null, last_batch: 0 };
const save = (s) => q("INSERT INTO xp_state (ident_id, streak, last_day, last_batch) VALUES (?, ?, ?, ?) ON CONFLICT(ident_id) DO UPDATE SET streak=excluded.streak, last_day=excluded.last_day, last_batch=excluded.last_batch").run(s.ident_id, s.streak || 0, s.last_day || null, s.last_batch || 0);
const mult = (st) => 1 + Math.min(0.5, Math.floor((st || 0) / 7) * 0.1);
const used = (id, k) => q("SELECT n, c FROM xp_day WHERE ident_id=? AND day=? AND k=?").get(id, today(), k) || { n: 0, c: 0 };
const xpOf = (id) => Number((q("SELECT xp FROM identities WHERE id=?").get(id) || {}).xp) || 0;

function add(identId, k, n, count = 1) {
	const rule = RULES[k] || [0, null];
	if (n === undefined) n = rule[0];
	let give = n;
	if (give > 0) {
		give = Math.round(give * mult(state(identId).streak));
		if (rule[1] != null) give = Math.max(0, Math.min(give, rule[1] - used(identId, k).n));
	}
	q("INSERT INTO xp_day (ident_id, day, k, n, c) VALUES (?, ?, ?, ?, ?) ON CONFLICT(ident_id, day, k) DO UPDATE SET n=n+excluded.n, c=c+excluded.c").run(identId, today(), k, Math.max(0, give), count);
	if (!give) return { give: 0 };
	const before = xpOf(identId), after = Math.max(0, before + give);
	q("UPDATE identities SET xp=? WHERE id=?").run(after, identId);
	return { give: after - before, before, after, up: level(after) > level(before) ? level(after) : 0 };
}

// دفعة رسائل من البوت (القوانين الأولية — فاصل 30 ثانية، المكرر، الإيموجي — بتنطبّق عند البوت؛ هون الحدود والمعقولية)
function batch(bank, ident, b) {
	return D.tx(() => {
		const s = state(ident.id), now = Date.now(), d = today();
		// معقولية: ما في اكتر من رسالتين محسوبتين بالدقيقة (فاصل 30 ثانية)
		const mins = s.last_batch ? Math.max(1, Math.ceil((now - s.last_batch) / 60e3)) : 10;
		let msg = Math.max(0, Math.min(Math.floor(Number(b.msg) || 0), mins * 2));
		let long = Math.max(0, Math.min(Math.floor(Number(b.long) || 0), msg));
		const out = { give: 0, up: 0 };
		const take = (r) => { if (r.give) { out.give += r.give; out.after = r.after; if (r.up) out.up = r.up; } };
		if (msg && s.last_day !== d) {
			s.streak = s.last_day === today(now - 864e5) ? (s.streak || 0) + 1 : 1;
			s.last_day = d;
			save(s);
			take(add(ident.id, "first"));
		}
		s.last_batch = now; save(s);
		if (msg) take(add(ident.id, "msg", msg + long, msg));
		if (long) q("INSERT INTO xp_day (ident_id, day, k, n, c) VALUES (?, ?, 'long', 0, ?) ON CONFLICT(ident_id, day, k) DO UPDATE SET c=c+excluded.c").run(ident.id, d, long);
		for (const uid of (Array.isArray(b.replied) ? b.replied : []).slice(0, msg)) {
			const o = q("SELECT id FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, ident.platform, String(uid));
			if (o && o.id !== ident.id) add(o.id, "replied");
		}
		return out;
	});
}
function info(ident) {
	const xp = xpOf(ident.id), L = level(xp), s = state(ident.id);
	const live = s.last_day === today() || s.last_day === today(Date.now() - 864e5);
	return { xp, level: L, cur: xp - need(L), next: need(L + 1) - need(L), streak: live ? s.streak : 0 };
}
// مستوى الشخص (حساب البنك): اعلى هوية عنده
const userXp = (userId) => Number((q("SELECT MAX(xp) m FROM identities WHERE user_id=?").get(userId) || {}).m) || 0;
const counts = (identId) => { const o = {}; for (const r of q("SELECT k, n, c FROM xp_day WHERE ident_id=? AND day=?").all(identId, today())) o[r.k] = { n: r.n, c: r.c }; return o; };

// ── المهمات اليومية (3 لكل شخص، ثابتة لنفس اليوم) ──
const POOL = [
	{ id: "msg30", t: "احكي 30 رسالة بالمجموعات", goal: 30, k: "msg" },
	{ id: "long5", t: "احكي 5 رسائل فيها كلام (اكتر من 40 حرف)", goal: 5, k: "long" },
	{ id: "replied3", t: "خلّي 3 ناس يردّوا على رسائلك", goal: 3, k: "replied" },
	{ id: "game2", t: "اربح بلعبتين", goal: 2, k: "game" },
	{ id: "work", t: "اشتغل وردية (.بنك عمل)", goal: 1, k: "work", bank: true },
	{ id: "transfer", t: "حوّل لحدا (.بنك تحويل)", goal: 1, k: "transfer", bank: true },
	{ id: "daily", t: "خد مكافأة .بنك يومي", goal: 1, k: "daily", bank: true },
];
const TASK = { pay: 50, bonus: 100, xp: 25, bxp: 50 };
function todays(ident) {
	let h = 0; for (const ch of ident.id + ":" + today()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
	const ids = POOL.filter((x) => !x.bank || ident.user_id), out = [];
	while (out.length < 3 && ids.length) { out.push(ids.splice(h % ids.length, 1)[0]); h = (h * 1103515245 + 12345) >>> 0; }
	return out;
}
// بيحسب التقدّم وبيدفع اللي خلص (فلوس من ميزانية الفرع + نقاط)
function tasks(bank, ident, payFn) {
	const list = todays(ident), c = counts(ident.id), d = today();
	const row = q("SELECT * FROM xp_tasks WHERE ident_id=? AND day=?").get(ident.id, d) || { paid: "[]", bonus: 0 };
	const paid = JSON.parse(row.paid || "[]");
	let money = 0, xp = 0, bonus = !!row.bonus;
	const lines = list.map((x) => {
		const have = Math.min(x.goal, (c[x.k] || {}).c || 0), ok = have >= x.goal;
		if (ok && !paid.includes(x.id)) { paid.push(x.id); money += TASK.pay; xp += TASK.xp; }
		return { t: x.t, have, goal: x.goal, ok };
	});
	if (!bonus && list.every((x) => paid.includes(x.id))) { bonus = true; money += TASK.bonus; xp += TASK.bxp; }
	q("INSERT INTO xp_tasks (ident_id, day, paid, bonus) VALUES (?, ?, ?, ?) ON CONFLICT(ident_id, day) DO UPDATE SET paid=excluded.paid, bonus=excluded.bonus").run(ident.id, d, JSON.stringify(paid), bonus ? 1 : 0);
	let got = 0; if (money && payFn) { try { got = payFn(money) || 0; } catch (e) {} }
	const r = xp ? add(ident.id, "task", xp) : { give: 0 };
	return { pay: TASK.pay, bonus_pay: TASK.bonus, xp_each: TASK.xp, bonus_xp: TASK.bxp, lines, money: got, xp: r.give, up: r.up || 0, bonus };
}
module.exports = { level, need, RULES, add, batch, info, userXp, counts, tasks, today };
