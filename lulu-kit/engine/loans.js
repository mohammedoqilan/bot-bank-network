"use strict";
// قروض بنك لولو الرسمية: قرض واحد بالمرة، حد حسب المستوى، رسوم ثابتة 10%، مهلة 7 أيام.
// الفلوس بتطلع من حساب النظام "loans" وبترجعله، والرسوم بتروح لإيرادات الفرع (حرق فلوس، مش ربح جنوني).
// إذا تأخر: كل 10 دقايق البنك بيسحب من رصيده المتاح لحاله، وغرامة تأخير 1% من الأصل باليوم (لحد 10%).
const D = require("./db");
const U = require("./util");
const { q, BankError } = D;

D.db.exec(`
CREATE TABLE IF NOT EXISTS loans (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, bank_id INTEGER NOT NULL, platform TEXT, uid TEXT, thread TEXT,
  principal INTEGER NOT NULL, fee INTEGER NOT NULL, late INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL, due INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', notified INTEGER NOT NULL DEFAULT 0, closed INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS loans_one ON loans(user_id) WHERE status='open';
`);

const CFG = { minLevel: 3, min: 200, perLevel: 300, max: 5000, feeBp: 1000, days: 7, lateBpDay: 100, lateMaxBp: 1000 };
const limitFor = (level) => (level < CFG.minLevel ? 0 : Math.min(CFG.max, CFG.perLevel * level));
const owed = (l) => l.principal + l.fee + l.late - l.paid;
const active = (userId) => q("SELECT * FROM loans WHERE user_id=? AND status='open'").get(userId);
const history = (userId) => q("SELECT COUNT(*) n, COALESCE(SUM(status='closed' AND closed<=due),0) ontime FROM loans WHERE user_id=? AND status='closed'").get(userId);

function make(C) {
	const pool = () => D.sysAccount("loans").id;
	// دفعة: الأصل أول (بيرجع للمخزون)، وبعدين الرسوم والغرامة (لإيرادات الفرع)
	function applyPay(l, acc, amount, auto) {
		const princLeft = Math.max(0, l.principal - l.paid);
		const toPool = Math.min(amount, princLeft), toRev = amount - toPool;
		const t = D.post({ type: "loan_repay", bankId: l.bank_id, lines: [{ account: acc.id, amount: -amount }, { account: pool(), amount: toPool }, { account: D.revenueAccount(l.bank_id).id, amount: toRev }], meta: { loan: l.id, auto: !!auto } });
		const paid = l.paid + amount;
		const done = paid >= l.principal + l.fee + l.late;
		q("UPDATE loans SET paid=?, status=?, closed=? WHERE id=?").run(paid, done ? "closed" : "open", done ? D.now() : null, l.id);
		return { tx: t, paid: amount, left: Math.max(0, l.principal + l.fee + l.late - paid), done };
	}
	return {
		CFG, limitFor, owed, active, history,
		take(bank, ident, user, amount, thread) {
			const lvl = C.userLevel(user), lim = limitFor(lvl);
			if (!lim) throw Object.assign(new BankError("LOAN_LEVEL"), { need: CFG.minLevel });
			if (active(user.id)) throw new BankError("LOAN_OPEN");
			if (!Number.isSafeInteger(amount) || amount < CFG.min) throw Object.assign(new BankError("LOAN_MIN"), { min: CFG.min });
			if (amount > lim) throw Object.assign(new BankError("LOAN_LIMIT"), { limit: lim });
			const acc = C.mainAccount(user.id);
			const fee = Math.round((amount * CFG.feeBp) / 1e4);
			return D.tx(() => {
				const due = D.now() + CFG.days * 864e5;
				const id = Number(q("INSERT INTO loans (user_id, bank_id, platform, uid, thread, principal, fee, created, due) VALUES (?,?,?,?,?,?,?,?,?)")
					.run(user.id, acc.bank_id, ident.platform, ident.uid, thread || null, amount, fee, D.now(), due).lastInsertRowid);
				D.post({ type: "loan", bankId: acc.bank_id, lines: [{ account: pool(), amount: -amount }, { account: acc.id, amount }], meta: { loan: id } });
				D.audit("user:" + user.id, "loan.take", { id, amount, fee });
				return q("SELECT * FROM loans WHERE id=?").get(id);
			});
		},
		repay(user, amount) {
			const l = active(user.id);
			if (!l) throw new BankError("NO_LOAN");
			const acc = C.mainAccount(user.id), avail = acc.balance - acc.hold;
			const want = amount ? Math.min(amount, owed(l)) : owed(l);
			const pay = Math.min(want, avail);
			if (pay <= 0) throw new BankError("INSUFFICIENT_FUNDS");
			return D.tx(() => applyPay(l, acc, pay, false));
		},
		// كل 10 دقايق: غرامة التأخير + سحب تلقائي من المتأخرين + إشعار مرة وحدة
		collect() {
			const late = q("SELECT * FROM loans WHERE status='open' AND due<=? LIMIT 200").all(D.now());
			for (const l0 of late) {
				try {
					D.tx(() => {
						let l = l0;
						const days = Math.floor((D.now() - l.due) / 864e5) + 1;
						const lateFee = Math.min(Math.round((l.principal * CFG.lateMaxBp) / 1e4), Math.round((l.principal * CFG.lateBpDay * days) / 1e4));
						if (lateFee > l.late) { q("UPDATE loans SET late=? WHERE id=?").run(lateFee, l.id); l = { ...l, late: lateFee }; }
						const acc = C.mainAccount(l.user_id), avail = acc.balance - acc.hold;
						let r = null;
						if (avail > 0) r = applyPay(l, acc, Math.min(avail, owed(l)), true);
						const say = (text) => q("INSERT INTO outbox (bank_id, platform, uid, thread, text, created) VALUES (?,?,?,?,?,?)").run(l.bank_id, l.platform, l.uid, l.thread, text, D.now());
						if (r && r.done) say(`🏦 البنك سحب ${U.fmt(r.paid)} لولو وخلص قرضك ✅`);
						else if (!l.notified) {
							q("UPDATE loans SET notified=1 WHERE id=?").run(l.id);
							say(`⚠️ خلصت مهلة قرضك. عليك ${U.fmt(r ? r.left : owed(l))} لولو.\nالبنك رح يسحب من رصيدك أول ما يصير معك، وفي غرامة تأخير 1% باليوم.\nللسداد: .قرض سداد`);
						}
					});
				} catch (e) { D.audit("system", "loan.collect_fail", { id: l0.id, err: e.code || e.message }); }
			}
		},
	};
}

module.exports = { make, CFG, limitFor, owed, active };
