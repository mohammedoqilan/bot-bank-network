"use strict";
// الوظائف: وردية بوقت (ساعتين / 4 / 8). وظيفة وحدة بنفس الوقت عبر كل البوتات.
// الأجر بيتقرر وبيندفع من السيرفر لما يخلص الوقت، وبيوصل إشعار لنفس المحادثة اللي بلّش منها.
const crypto = require("crypto");
const D = require("./db");
const U = require("./util");
const { q } = D;

D.db.exec(`
CREATE TABLE IF NOT EXISTS shifts (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, bank_id INTEGER NOT NULL, platform TEXT NOT NULL, uid TEXT NOT NULL, thread TEXT,
  name TEXT, job TEXT NOT NULL, hours INTEGER NOT NULL, started INTEGER NOT NULL, ends INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'working', pay INTEGER, tx_id INTEGER);
CREATE INDEX IF NOT EXISTS shifts_work ON shifts(status, ends);
CREATE UNIQUE INDEX IF NOT EXISTS shifts_one ON shifts(user_id) WHERE status='working';
CREATE TABLE IF NOT EXISTS job_stats (user_id INTEGER NOT NULL, job TEXT NOT NULL, shifts INTEGER NOT NULL DEFAULT 0, hours INTEGER NOT NULL DEFAULT 0, earned INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, job));
`);

// الأجر بالساعة [من، لـ]
const JOBS = {
	"كهف":   { e: "⛏️", title: "عامل بالكهف",   place: "بالكهف",    lvl: 1,  rate: [15, 25] },
	"صيد":   { e: "🎣", title: "صياد",          place: "بالبحر",    lvl: 5,  rate: [20, 32] },
	"مزرعة": { e: "🌾", title: "مزارع",          place: "بالمزرعة",  lvl: 10, rate: [25, 40] },
	"محاسبة": { e: "🧾", title: "محاسب بالسوق",   place: "بالسوق",    lvl: 20, rate: [32, 50] },
	"صراف":  { e: "🏦", title: "موظف بالبنك",    place: "بالبنك",    lvl: 30, rate: [42, 62] },
};
const ALIAS = { "منجم": "كهف", "صياد": "صيد", "مزارع": "مزرعة", "محاسب": "محاسبة", "بنك": "صراف", "موظف": "صراف" };
const SHIFTS = { 2: { name: "قصيرة", bonus: 0 }, 4: { name: "عادية", bonus: 0 }, 8: { name: "كاملة", bonus: 0.1 } };
const HOURS = { "قصيرة": 2, "قصيره": 2, "2": 2, "عادية": 4, "عاديه": 4, "4": 4, "كاملة": 8, "كامله": 8, "8": 8 };
// رتبة الوظيفة بعدد الورديات
const RANKS = [[0, "متدرب", 0], [10, "موظف", 0.1], [30, "خبير", 0.2], [80, "معلّم", 0.3]];
const rankOf = (n) => { let r = RANKS[0]; for (const x of RANKS) if (n >= x[0]) r = x; return r; };
const nextRank = (n) => RANKS.find((x) => x[0] > n);

const jobKey = (w) => { w = String(w || "").trim(); return JOBS[w] ? w : ALIAS[w] || null; };
const active = (userId) => q("SELECT * FROM shifts WHERE user_id=? AND status='working'").get(userId);
const stats = (userId, job) => q("SELECT * FROM job_stats WHERE user_id=? AND job=?").get(userId, job) || { shifts: 0, hours: 0, earned: 0 };
function left(ms) { const t = Math.ceil(Math.max(0, ms) / 60e3), h = Math.floor(t / 60), m = t % 60; return h ? `${h} ساعة${m ? ` و${m} دقيقة` : ""}` : `${m} دقيقة`; }

function start(bank, ident, user, level, job, hours) {
	const J = JOBS[job];
	if (level < J.lvl) throw Object.assign(new D.BankError("JOB_LEVEL"), { need: J.lvl });
	const cur = active(user.id);
	if (cur) throw Object.assign(new D.BankError("BUSY"), { shift: cur });
	const t = D.now();
	try {
		q("INSERT INTO shifts (user_id, bank_id, platform, uid, thread, name, job, hours, started, ends) VALUES (?,?,?,?,?,?,?,?,?,?)")
			.run(user.id, bank.id, ident.platform, ident.uid, ident.last_thread, ident.name || "", job, hours, t, t + hours * 3600e3);
	} catch (e) { throw Object.assign(new D.BankError("BUSY"), { shift: active(user.id) }); }
	D.audit(`user:${user.id}`, "job.start", { job, hours, bank: bank.code });
	return active(user.id);
}
function cancel(userId) {
	const r = q("UPDATE shifts SET status='cancelled', pay=0 WHERE user_id=? AND status='working'").run(userId);
	return r.changes > 0;
}

// بيدفع الورديات اللي خلصت. prize = core.prize (بنمررها لنتجنب الدوران بين الملفات)
function settle({ prize, mainAccount, bankById, bumpXp }) {
	const due = q("SELECT * FROM shifts WHERE status='working' AND ends<=? LIMIT 50").all(D.now());
	const done = [];
	for (const s of due) {
		try {
			D.tx(() => {
				if (!q("UPDATE shifts SET status='paying' WHERE id=? AND status='working'").run(s.id).changes) return;
				const J = JOBS[s.job], st = stats(s.user_id, s.job), rk = rankOf(st.shifts);
				let base = 0; for (let h = 0; h < s.hours; h++) base += crypto.randomInt(J.rate[0], J.rate[1] + 1);
				const pay = Math.round(base * (1 + rk[2] + SHIFTS[s.hours].bonus));
				const bank = bankById(s.bank_id);
				const t = prize(bank, mainAccount(s.user_id), pay, "salary", { job: s.job, hours: s.hours, shift: s.id });
				q("UPDATE shifts SET status='paid', pay=?, tx_id=? WHERE id=?").run(pay, t.id || null, s.id);
				q("INSERT INTO job_stats (user_id, job, shifts, hours, earned) VALUES (?,?,1,?,?) ON CONFLICT(user_id, job) DO UPDATE SET shifts=shifts+1, hours=hours+excluded.hours, earned=earned+excluded.earned").run(s.user_id, s.job, s.hours, pay);
				bumpXp(s.user_id, 5 * s.hours, "work");
				const n = st.shifts + 1, nr = rankOf(n), up = nr[1] !== rk[1];
				const nx = nextRank(n);
				const text = `${J.e} ${s.name ? s.name + "، " : ""}خلصت ورديتك ${J.place} (${s.hours} ساعات)\n💰 انضافلك ${U.fmt(pay)} لولو\n` +
					(up ? `🎉 ترقّيت! صرت «${nr[1]}» بالـ${s.job}، أجرك زاد.` : `🪪 رتبتك: ${nr[1]}${nx ? ` · باقي ${nx[0] - n} وردية لـ«${nx[1]}»` : ""}`);
				q("INSERT INTO outbox (bank_id, platform, uid, thread, text, created) VALUES (?,?,?,?,?,?)").run(s.bank_id, s.platform, s.uid, s.thread, text, D.now());
				done.push({ id: s.id, pay });
			});
		} catch (e) {
			// ميزانية الفرع خلصت اليوم: منأجّل ساعة ومنحاول تاني
			q("UPDATE shifts SET status='working', ends=? WHERE id=? AND status IN ('working','paying')").run(D.now() + 3600e3, s.id);
			D.audit("system", "job.settle_fail", { shift: s.id, err: e.code || e.message });
		}
	}
	return done;
}

module.exports = { JOBS, SHIFTS, HOURS, RANKS, jobKey, active, stats, rankOf, nextRank, start, cancel, settle, left };
