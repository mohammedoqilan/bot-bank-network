"use strict";
// ضريبة الثروة: كل جمعة، 1% من اللي فوق 100,000 لولو بالحساب (المتاح). بتروح لإيراد الفرع = حرق فلوس (ضد التضخم).
// بتستثني حساب صاحب البوت (فلوس تشغيل). مرة وحدة بالأسبوع لكل حساب (idem)، وبينبعت إشعار لصاحب الحساب.
const D = require("./db");
const U = require("./util");
const { q } = D;
const CFG = { threshold: 100000, rateBp: 100, dow: 5 }; // 5 = الجمعة

const baghdad = (t = D.now()) => new Date(t + 3 * 3600e3);
function weekKey(t = D.now()) { const d = baghdad(t), y = d.getUTCFullYear(), jan = Date.UTC(y, 0, 1), wk = Math.floor((d.getTime() - jan) / (7 * 864e5)); return `${y}-W${wk}`; }
const amountFor = (avail) => (avail > CFG.threshold ? Math.max(1, Math.floor(((avail - CFG.threshold) * CFG.rateBp) / 1e4)) : 0);

function make(C) {
	function run(bank, { force = false } = {}) {
		const t = D.now();
		if (!force && baghdad(t).getUTCDay() !== CFG.dow) return [];
		const wk = weekKey(t), done = [];
		const accs = q("SELECT a.* FROM accounts a WHERE a.type='personal' AND a.bank_id=? AND a.status='active' AND a.balance - a.hold > ?").all(bank.id, CFG.threshold);
		for (const a of accs) {
			try {
				if (q("SELECT 1 FROM identities WHERE user_id=? AND admin=1").get(a.user_id)) continue;
				const fresh = q("SELECT * FROM accounts WHERE id=?").get(a.id), amt = amountFor(fresh.balance - fresh.hold);
				if (!amt) continue;
				const tx = D.post({ type: "wealth_tax", bankId: bank.id, idem: `tax:${a.id}:${wk}`, lines: [{ account: a.id, amount: -amt }, { account: D.revenueAccount(bank.id).id, amount: amt }], meta: { week: wk } });
				if (tx.replay) continue;
				C.notifyUser(a.user_id, `🏛️ ضريبة الثروة الأسبوعية: ${U.fmt(amt)} لولو (1% من اللي فوق ${U.fmt(CFG.threshold)}).\nبتروح لخزنة البنك عشان الفلوس ما تتكدّس. رصيدك هلق ${U.fmt(fresh.balance - amt)}.`);
				done.push({ user: a.user_id, amount: amt });
			} catch (e) { D.audit("system", "tax_fail", { acc: a.id, err: e.code || e.message }); }
		}
		return done;
	}
	return { run, CFG, amountFor, weekKey };
}
module.exports = { make, CFG, weekKey };
