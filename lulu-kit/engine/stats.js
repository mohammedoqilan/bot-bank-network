"use strict";
// صحة الاقتصاد: كم فلوس انطبعت وكم انحرقت وكم عند الناس. للمسؤول بس (لوحة /app/economy وأمر .بنك اقتصاد).
const D = require("./db");
const U = require("./util");
const { q } = D;
const DAY = 864e5;

function gini(arr) {
	const a = arr.filter((x) => x >= 0).sort((x, y) => x - y), n = a.length, sum = a.reduce((s, x) => s + x, 0);
	if (n < 2 || !sum) return 0;
	let c = 0; a.forEach((x, i) => { c += (i + 1) * x; });
	return Math.max(0, Math.min(1, (2 * c) / (n * sum) - (n + 1) / n));
}
function snapshot(bank, C) {
	const now = D.now(), since = now - 7 * DAY, today = now - DAY;
	const central = D.sysAccount("central"), rev = D.revenueAccount(bank.id);
	const accs = q("SELECT a.*, u.first_name, u.last_name FROM accounts a LEFT JOIN users u ON u.id=a.user_id WHERE a.type='personal' AND a.bank_id=? ORDER BY a.balance DESC").all(bank.id);
	const supply = accs.reduce((s, a) => s + a.balance, 0);
	const sum = (acc, from, sign) => Number(q(`SELECT COALESCE(SUM(amount),0) s FROM entries WHERE account_id=? AND created>=? AND amount${sign}0`).get(acc, from).s);
	const issued7 = -sum(central.id, since, "<"), returned7 = sum(central.id, since, ">"), issued1 = -sum(central.id, today, "<");
	const burned7 = sum(rev.id, since, ">"), burned1 = sum(rev.id, today, ">");
	const byType = (acc, sign, from) => q(`SELECT t.type, SUM(e.amount) s FROM entries e JOIN transactions t ON t.id=e.tx_id WHERE e.account_id=? AND e.created>=? AND e.amount${sign}0 GROUP BY t.type ORDER BY ABS(SUM(e.amount)) DESC LIMIT 8`).all(acc, from).map((r) => ({ type: r.type, amount: Math.abs(Number(r.s)) }));
	const sys = (n) => Number((q("SELECT balance FROM accounts WHERE type='system' AND sys=?").get(n) || { balance: 0 }).balance);
	const active7 = Number(q("SELECT COUNT(DISTINCT e.account_id) n FROM entries e JOIN accounts a ON a.id=e.account_id WHERE a.type='personal' AND a.bank_id=? AND e.created>=?").get(bank.id, since).n);
	const budgetUsed = D.counter(`prize:${bank.id}:${U.day()}`);
	const top = accs.slice(0, 8).map((a) => ({ name: [a.first_name, a.last_name].filter(Boolean).join(" ") || "؟", balance: a.balance, share: supply ? a.balance / supply : 0 }));
	const mint7 = Number(q("SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE type='mint' AND bank_id=? AND created>=?").get(bank.id, since).s);
	const play7 = Math.max(0, issued7 - mint7), net7 = play7 - burned7;
	let verdict = "🟢 متوازن";
	if (play7 > 0 && burned7 === 0) verdict = play7 > 20000 ? "🔴 فلوس بتنطبع وما في شي بيحرقها" : "🟡 لسا بالبداية";
	else if (!play7 && !burned7) verdict = "⚪ ما في حركة لسا";
	else if (burned7 > 0 && play7 / burned7 > 3) verdict = "🟠 الطباعة أكتر من الحرق بكتير (خطر تضخم)";
	else if (burned7 > play7 * 1.5 && play7 > 0) verdict = "🔵 الحرق أكتر من الطباعة (الفلوس عم تشحّ)";
	return {
		supply, accounts: accs.length, active7, top, gini: gini(accs.map((a) => a.balance)), avg: accs.length ? Math.round(supply / accs.length) : 0,
		issued7, play7, mint7, returned7, issued1, burned7, burned1, net7, issuedBy: byType(central.id, "<", since), burnedBy: byType(rev.id, ">", since),
		revenueTotal: rev.balance, loansOut: -sys("loans") > 0 ? -sys("loans") : 0, pots: sys("pots"), pending: sys("pending"), escrow: sys("escrow"),
		budgetUsed, budget: bank.prize_budget, verdict,
	};
}
module.exports = { snapshot, gini };
